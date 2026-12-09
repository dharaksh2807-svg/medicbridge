import "dotenv/config";
import { randomUUID } from "node:crypto";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { fixedClock } from "@/server/clock";
import { generateDecisionExplanation } from "@/server/services/explanations";
import { getIntelligenceSnapshot } from "@/server/services/intelligence";
import { mutation, type ServiceContext } from "@/server/services/context";
import { recommendationIdentity } from "@/server/services/redistribution";
import {
  computeFactBundleHash,
  renderDeterministicExplanation,
} from "@/domain/explanations";
import { GeminiExplanationProvider } from "@/server/providers/gemini-explanation-provider";

const connection = process.env.TEST_DATABASE_URL;
const schema = connection
  ? new URL(connection).searchParams.get("schema")
  : null;
if (connection && !schema?.startsWith("medibridge_test_"))
  throw new Error("Recovery tests require an isolated test schema.");
const db = connection
  ? new PrismaClient({
      adapter: new PrismaPg(
        { connectionString: connection },
        { schema: schema ?? undefined },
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

describe.skipIf(!db)(
  "explanation recovery, authorization and atomic failure paths",
  () => {
    let ctx: ServiceContext;
    let facilityId: string;
    let medicineId: string;
    let recommendationId: string;
    beforeAll(async () => {
      if (!db) return;
      const [facility, medicine, user] = await Promise.all([
        db.facility.findUniqueOrThrow({ where: { code: "DEMO-A" } }),
        db.medicine.findUniqueOrThrow({ where: { canonicalCode: "DEMO-X" } }),
        db.user.findUniqueOrThrow({
          where: { email: "inventory_officer@demo.medibridge.invalid" },
        }),
      ]);
      facilityId = facility.id;
      medicineId = medicine.id;
      recommendationId = recommendationIdentity(facilityId, medicineId);
      ctx = {
        db,
        actor: {
          id: user.id,
          roles: ["INVENTORY_OFFICER"],
          facilityIds: [facilityId],
        },
        clock: fixedClock("2026-12-06T00:00:00.000Z"),
        requestId: randomUUID(),
      };
    });

    function provider() {
      const model = `recovery-${randomUUID()}`;
      vi.stubEnv("MEDIBRIDGE_AI_EXPLANATIONS_ENABLED", "true");
      vi.stubEnv("GEMINI_API_KEY", "synthetic-recovery-key");
      vi.stubEnv("GEMINI_EXPLANATION_MODEL", model);
      return vi
        .spyOn(GeminiExplanationProvider.prototype, "generate")
        .mockImplementation(async (bundle, asOf) => ({
          ...renderDeterministicExplanation(bundle, { asOf }),
          provider: "GEMINI_API",
          modelId: model,
        }));
    }

    it("retains failure history and recovers after cooldown while reusing successful explanations", async () => {
      const spy = provider().mockRejectedValueOnce(
        new Error("provider timeout"),
      );
      const failed = await generateDecisionExplanation(ctx, {
        recommendationId,
      });
      expect(failed.fallbackUsed).toBe(true);
      const cooled = await generateDecisionExplanation(ctx, {
        recommendationId,
      });
      expect(cooled.cached).toBe(true);
      expect(spy).toHaveBeenCalledTimes(1);
      await ctx.db.decisionExplanation.update({
        where: { id: failed.id },
        data: { createdAt: new Date(Date.now() - 31000) },
      });
      const recovered = await generateDecisionExplanation(ctx, {
        recommendationId,
      });
      expect(recovered.cached).toBe(false);
      expect(recovered.provider).toBe("GEMINI_API");
      expect(recovered.fallbackUsed).toBe(false);
      expect(spy).toHaveBeenCalledTimes(2);
      expect(
        await ctx.db.decisionExplanation.count({
          where: { id: { in: [failed.id, recovered.id] } },
        }),
      ).toBe(2);
      const cached = await generateDecisionExplanation(ctx, {
        recommendationId,
      });
      expect(cached.id).toBe(recovered.id);
      expect(cached.cached).toBe(true);
      expect(spy).toHaveBeenCalledTimes(2);
    });

    it("regenerates corrupted stored output and checks scope before cached data can be returned", async () => {
      const spy = provider();
      const first = await generateDecisionExplanation(ctx, {
        recommendationId,
      });
      const facts = JSON.parse(JSON.stringify(first.facts));
      await ctx.db.decisionExplanation.update({
        where: { id: first.id },
        data: {
          facts: {
            ...facts,
            output: { summary: "incomplete historic payload" },
          },
        },
      });
      const recovered = await generateDecisionExplanation(ctx, {
        recommendationId,
      });
      expect(recovered.cached).toBe(false);
      expect(recovered.provider).toBe("GEMINI_API");
      expect(spy).toHaveBeenCalledTimes(2);
      const other = await ctx.db.facility.findUniqueOrThrow({
        where: { code: "DEMO-B" },
      });
      await expect(
        generateDecisionExplanation(
          { ...ctx, actor: { ...ctx.actor, facilityIds: [other.id] } },
          { recommendationId },
        ),
      ).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });
      expect(spy).toHaveBeenCalledTimes(2);
    });

    it("rolls back a safety-fallback explanation when its audit event cannot be persisted", async () => {
      const spy = provider().mockImplementation(async (bundle, asOf) => ({
        ...renderDeterministicExplanation(bundle, { asOf }),
        provider: "GEMINI_API",
        modelId: process.env.GEMINI_EXPLANATION_MODEL ?? "",
        citedFactKeys: ["untrusted.invented.path"],
      }));
      const deniedCtx = {
        ...ctx,
        actor: {
          id: randomUUID(),
          roles: ["PLATFORM_ADMIN"] as const,
          facilityIds: [],
        },
      };
      await expect(
        generateDecisionExplanation(
          {
            ...deniedCtx,
            actor: { ...deniedCtx.actor, roles: ["PLATFORM_ADMIN"] },
          },
          { recommendationId },
        ),
      ).rejects.toMatchObject({ code: "P2003" });
      const bundle = spy.mock.calls[0][0];
      const hash = computeFactBundleHash(
        bundle,
        `${process.env.GEMINI_EXPLANATION_MODEL}:PLATFORM_ADMIN`,
      );
      expect(
        await ctx.db.decisionExplanation.count({
          where: { facts: { path: ["factBundleHash"], equals: hash } },
        }),
      ).toBe(0);
    });

    it("returns NOT_FOUND for an explicit missing intelligence target", async () => {
      await expect(
        getIntelligenceSnapshot(
          { ...ctx, actor: { ...ctx.actor, roles: ["PLATFORM_ADMIN"] } },
          { facilityId: randomUUID(), medicineId },
        ),
      ).rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
    });

    it("rolls back the idempotency key and audit event when the final transactional read fails", async () => {
      const key = randomUUID();
      await expect(
        mutation(
          ctx,
          "RECOVERY_TEST",
          "ReleaseRegression",
          { idempotencyKey: key },
          undefined,
          async (tx, id) => {
            await tx.auditEvent.create({
              data: {
                action: "RECOVERY_TEST",
                entityType: "ReleaseRegression",
                entityId: id,
                reason: key,
                requestId: ctx.requestId,
                actorUserId: ctx.actor.id,
                facilityId,
              },
            });
          },
          async () => {
            throw new Error("FINAL_READ_FAILED");
          },
        ),
      ).rejects.toThrow("FINAL_READ_FAILED");
      expect(
        await ctx.db.idempotencyRecord.findUnique({ where: { key } }),
      ).toBeNull();
      expect(await ctx.db.auditEvent.count({ where: { reason: key } })).toBe(0);
    });
  },
);
