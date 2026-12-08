import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import type { ExplanationFactBundle } from "@/contracts/explanations";
import { renderDeterministicExplanation } from "@/domain/explanations";
import { fixedClock } from "@/server/clock";
import { GeminiExplanationProvider } from "@/server/providers/gemini-explanation-provider";
import { generateDecisionExplanation } from "@/server/services/explanations";
import { recommendationIdentity } from "@/server/services/redistribution";

const connection = process.env.TEST_DATABASE_URL;
const schema = connection ? new URL(connection).searchParams.get("schema") : null;
if (connection && !schema?.startsWith("medibridge_test_")) {
  throw new Error("Explanation facts require a disposable test schema.");
}
const db = connection
  ? new PrismaClient({
      adapter: new PrismaPg({ connectionString: connection }, { schema: schema! }),
    })
  : null;
afterAll(async () => { await db?.$disconnect(); });

describe.skipIf(!db)("authoritative explanation facts", () => {
  it("keeps other donors' route and demand warnings out of the selected donor narrative", async () => {
    const facility = await db!.facility.findUniqueOrThrow({ where: { code: "DEMO-A" } });
    const medicine = await db!.medicine.findUniqueOrThrow({ where: { canonicalCode: "DEMO-X" } });
    const actor = await db!.user.findUniqueOrThrow({ where: { email: "inventory_officer@demo.medibridge.invalid" } });
    let captured: ExplanationFactBundle | undefined;
    vi.stubEnv("MEDIBRIDGE_AI_EXPLANATIONS_ENABLED", "true");
    vi.stubEnv("GEMINI_API_KEY", "synthetic-provider-regression");
    vi.stubEnv("GEMINI_EXPLANATION_MODEL", "synthetic-facts-regression");
    const provider = vi.spyOn(GeminiExplanationProvider.prototype, "generate")
      .mockImplementation(async (bundle, asOf) => {
        captured = bundle;
        return {
          ...renderDeterministicExplanation(bundle, { asOf }),
          provider: "GEMINI_API",
          modelId: "synthetic-facts-regression",
        };
      });
    try {
      await generateDecisionExplanation({
        db: db!,
        actor: { id: actor.id, roles: ["INVENTORY_OFFICER"], facilityIds: [facility.id] },
        clock: fixedClock("2026-12-06T00:00:00.000Z"),
        requestId: randomUUID(),
      }, { recommendationId: recommendationIdentity(facility.id, medicine.id) });
      expect(captured?.donorFacility?.code).toBe("DEMO-B");
      expect(captured?.donorSafetyInformation?.donorDemandDataLimited).toBe(false);
      expect(captured?.distance?.roadDistanceKm).toBe(4.5);
      expect(captured?.shortageCause.reasonCodes).not.toContain("DONOR_DEMAND_DATA_LIMITED");
      expect(captured?.shortageCause.reasonCodes).not.toContain("TRANSPORT_ROUTE_UNAVAILABLE");
    } finally {
      provider.mockRestore();
      vi.unstubAllEnvs();
    }
  });
});
