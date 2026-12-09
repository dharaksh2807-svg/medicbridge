import "dotenv/config";
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { fixedClock } from "@/server/clock";
import type { ServiceContext } from "@/server/services/context";
import type { ExplanationFactBundle } from "@/contracts/explanations";
import { generateDecisionExplanation } from "@/server/services/explanations";
import {
  loadRedistribution,
  recommendationIdentity,
} from "@/server/services/redistribution";
import { GeminiExplanationProvider } from "@/server/providers/gemini-explanation-provider";
import { renderDeterministicExplanation } from "@/domain/explanations";
import { provisionEvaluator } from "../../scripts/evaluator-provision";
const connection = process.env.TEST_DATABASE_URL;
const schema = connection
  ? new URL(connection).searchParams.get("schema")
  : null;
if (connection && !schema?.startsWith("medibridge_test_"))
  throw new Error("Security service tests require a disposable test schema.");
const db = connection
  ? new PrismaClient({
      adapter: new PrismaPg(
        { connectionString: connection },
        { schema: schema! },
      ),
    })
  : null;
afterAll(async () => {
  await db?.$disconnect();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
function context(
  id: string,
  facilityIds: string[],
  isEvaluator = false,
): ServiceContext {
  return {
    db: db!,
    actor: { id, roles: ["AUDITOR"], facilityIds, isEvaluator },
    clock: fixedClock("2026-12-06T00:00:00.000Z"),
    requestId: randomUUID(),
  };
}
function gemini() {
  vi.stubEnv("MEDIBRIDGE_AI_EXPLANATIONS_ENABLED", "true");
  vi.stubEnv("GEMINI_API_KEY", "synthetic-security-test-key");
  vi.stubEnv("GEMINI_EXPLANATION_MODEL", `security-${randomUUID()}`);
  return vi.spyOn(GeminiExplanationProvider.prototype, "generate");
}

describe.skipIf(!db)("final security service boundaries", () => {
  it("returns evaluator previews with Gemini enabled without provider calls or explanation/audit writes", async () => {
    const facility = await db!.facility.findUniqueOrThrow({
      where: { code: "DEMO-A" },
    });
    const medicine = await db!.medicine.findUniqueOrThrow({
      where: { canonicalCode: "DEMO-X" },
    });
    const provider = gemini().mockRejectedValue(
      new Error("Public evaluator must never invoke Gemini"),
    );
    const before = {
      explanations: await db!.decisionExplanation.count(),
      audit: await db!.auditEvent.count(),
    };
    const ctx = context(process.env.EVALUATOR_USER_ID!, [facility.id], true);
    const output = await generateDecisionExplanation(ctx, {
      recommendationId: recommendationIdentity(facility.id, medicine.id),
    });
    expect(output.provider).toBe("DETERMINISTIC_TEMPLATE");
    expect(output.facts.ephemeralPreview).toBe(true);
    expect(provider).not.toHaveBeenCalled();
    expect(await db!.decisionExplanation.count()).toBe(before.explanations);
    expect(await db!.auditEvent.count()).toBe(before.audit);
  });

  it("keeps normal authorized Gemini generation and lets the same evaluator scope read only its verified cached result", async () => {
    const facility = await db!.facility.findUniqueOrThrow({
      where: { code: "DEMO-A" },
    });
    const medicine = await db!.medicine.findUniqueOrThrow({
      where: { canonicalCode: "DEMO-X" },
    });
    const user = await db!.user.findUniqueOrThrow({
      where: { email: "auditor@demo.medibridge.invalid" },
    });
    const provider = gemini().mockImplementation(async (bundle, asOf) => ({
      ...renderDeterministicExplanation(bundle, { asOf }),
      provider: "GEMINI_API",
      modelId: process.env.GEMINI_EXPLANATION_MODEL!,
    }));
    const input = {
      recommendationId: recommendationIdentity(facility.id, medicine.id),
    };
    const generated = await generateDecisionExplanation(
      context(user.id, [facility.id]),
      input,
    );
    expect(generated.provider).toBe("GEMINI_API");
    expect(generated.cached).toBe(false);
    const count = await db!.decisionExplanation.count();
    const cached = await generateDecisionExplanation(
      context(process.env.EVALUATOR_USER_ID!, [facility.id], true),
      input,
    );
    expect(cached).toMatchObject({
      id: generated.id,
      cached: true,
      provider: "GEMINI_API",
    });
    expect(provider).toHaveBeenCalledTimes(1);
    expect(await db!.decisionExplanation.count()).toBe(count);
    // A broader scope has a different hash and must receive its own deterministic preview.
    const donor = await db!.facility.findUniqueOrThrow({
      where: { code: "DEMO-B" },
    });
    const otherScope = await generateDecisionExplanation(
      context(process.env.EVALUATOR_USER_ID!, [facility.id, donor.id], true),
      input,
    );
    expect(otherScope.cached).toBe(false);
    expect(otherScope.provider).toBe("DETERMINISTIC_TEMPLATE");
    expect(provider).toHaveBeenCalledTimes(1);
  });

  it("allows donor-only transfer explanations while omitting recipient operational facts", async () => {
    const transfer = await db!.transfer.findFirstOrThrow({});
    const user = await db!.user.findUniqueOrThrow({
      where: { email: "auditor@demo.medibridge.invalid" },
    });
    let captured: ExplanationFactBundle | undefined;
    const provider = gemini().mockImplementation(async (bundle, asOf) => {
      captured = bundle;
      return {
        ...renderDeterministicExplanation(bundle, { asOf }),
        provider: "GEMINI_API",
        modelId: process.env.GEMINI_EXPLANATION_MODEL!,
      };
    });
    const output = await generateDecisionExplanation(
      context(user.id, [transfer.donorFacilityId]),
      { transferId: transfer.id },
    );
    expect(output).toBeTruthy();
    expect(captured?.transferQuantity.recommendedTransferQuantity).toBe(
      transfer.approvedQuantity ?? transfer.proposedQuantity,
    );
    expect(provider).toHaveBeenCalledTimes(1);
    expect(captured?.expiryInformation.shelfLifePolicyMissing).toBeNull();
    expect(output.uncertaintyDisclosures.join(" ")).not.toContain(
      "Minimum remaining shelf-life policy is missing",
    );
    expect(captured?.stockoutPrediction).toMatchObject({
      usableAvailableQuantity: null,
      confirmedInboundQuantity: null,
      openProposedQuantity: null,
      averageDailyUsage: null,
      safetyStockQuantity: null,
      isCurrentlyStockedOut: null,
      willStockoutWithinHorizon: null,
      horizonDays: null,
    });
    expect(
      captured?.uncertaintyAndProvenance.mandatoryDisclosures.join(" "),
    ).toContain("donor-only scope");
    await expect(
      generateDecisionExplanation(context(user.id, [randomUUID()]), {
        transferId: transfer.id,
      }),
    ).rejects.toMatchObject({ status: 403 });
    expect(provider).toHaveBeenCalledTimes(1);
  });

  it("retains permitted aggregate donor comparisons while denying raw donor batch identity and ledger access", async () => {
    const recipient = await db!.facility.findUniqueOrThrow({
      where: { code: "DEMO-A" },
    });
    const donor = await db!.facility.findUniqueOrThrow({
      where: { code: "DEMO-B" },
    });
    const medicine = await db!.medicine.findUniqueOrThrow({
      where: { canonicalCode: "DEMO-X" },
    });
    const user = await db!.user.findUniqueOrThrow({
      where: { email: "auditor@demo.medibridge.invalid" },
    });
    const ctx = context(user.id, [recipient.id]);
    const list = await loadRedistribution(ctx, {
      facilityId: recipient.id,
      medicineId: medicine.id,
    });
    const record = list.recommendations[0];
    const candidate = record.recommendation.candidates.find(
      (c) => c.donorFacility.id === donor.id,
    )!;
    expect(candidate.transferableQuantity).toBeGreaterThan(0);
    expect(candidate.batchAllocations).toEqual([]);
    expect(record.candidateDetails[donor.id].batchDetails).toEqual([]);
    expect(
      record.candidateDetails[donor.id].donorSafetyStockQuantity,
    ).toBeGreaterThan(0);
    const scoped = await loadRedistribution(
      context(user.id, [recipient.id, donor.id]),
      { facilityId: recipient.id, medicineId: medicine.id },
    );
    expect(
      scoped.recommendations[0].candidateDetails[donor.id].batchDetails.length,
    ).toBeGreaterThan(0);
  });

  it("provisions idempotently and refuses credential reuse or collision with an existing privileged identity", async () => {
    expect(await provisionEvaluator(db!, process.env)).toMatchObject({
      created: false,
      userId: process.env.EVALUATOR_USER_ID,
    });
    const count = await db!.user.count();
    await expect(
      provisionEvaluator(db!, {
        ...process.env,
        EVALUATOR_PASSWORD: process.env.DEMO_SEED_PASSWORD,
        DEMO_SEED_PASSWORD: undefined,
      }),
    ).rejects.toThrow(/shared/);
    const admin = await db!.user.findUniqueOrThrow({
      where: { email: "platform_admin@demo.medibridge.invalid" },
    });
    await expect(
      provisionEvaluator(db!, {
        ...process.env,
        EVALUATOR_USER_ID: admin.id,
        EVALUATOR_PASSWORD: randomBytes(32).toString("hex"),
      }),
    ).rejects.toThrow(/identity differs/);
    expect(await db!.user.count()).toBe(count);
    expect(
      (
        await db!.userRole.findMany({
          where: { userId: admin.id },
          include: { role: true },
        })
      ).map((r) => r.role.code),
    ).toContain("PLATFORM_ADMIN");
  });
});
