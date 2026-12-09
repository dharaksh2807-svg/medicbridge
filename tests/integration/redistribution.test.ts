import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { addDaysIsoDate } from "@/domain/forecasting";
import { facilityDate } from "@/server/services/context";
import { recommendationIdentity } from "@/server/services/redistribution";
import {
  logisticsNetworkResponseSchema,
  recommendationRecordSchema,
} from "@/contracts/phase-three-responses";
import { z } from "zod";
import { apiSuccessResponseSchema, paginatedResponseSchema } from "@/contracts/api-responses";
import { batchResponseSchema, inventoryPositionResponseSchema, ledgerEntryResponseSchema } from "@/contracts/inventory-responses";
import { purchaseOrderResponseSchema } from "@/contracts/procurement-responses";
import { transferRecordResponseSchema } from "@/contracts/transfer-responses";
import { stockoutListResponseSchema, stockoutDetailResponseSchema, expiryIntelligenceResponseSchema, emergencyIntelligenceResponseSchema } from "@/contracts/intelligence-responses";
import { fetchProcurementRecommendations } from "@/components/procurement/api-client";

const connection = process.env.TEST_DATABASE_URL;
const schema = connection
  ? new URL(connection).searchParams.get("schema")
  : null;
if (connection && !schema?.startsWith("medibridge_test_")) {
  throw new Error(
    "Redistribution integration requires the disposable test schema.",
  );
}
const db = connection
  ? new PrismaClient({
      adapter: new PrismaPg(
        { connectionString: connection, max: 3 },
        { schema: schema! },
      ),
    })
  : null;

const baseUrl = process.env.TEST_AUTH_BASE_URL;
if (
  baseUrl &&
  !["localhost", "127.0.0.1"].includes(new URL(baseUrl).hostname)
) {
  throw new Error("Redistribution HTTP integration requires localhost.");
}

async function authenticatedClient(roleOrPrefix: string) {
  const cookies = new Map<string, string>();
  const request = async (
    path: string,
    body?: object,
    form = false,
  ) => {
    const response = await fetch(new URL(path, baseUrl), {
      method: body ? "POST" : "GET",
      redirect: "manual",
      headers: {
        Cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join("; "),
        ...(body
          ? {
              "Content-Type": form
                ? "application/x-www-form-urlencoded"
                : "application/json",
              Origin: baseUrl!,
            }
          : {}),
      },
      body: body
        ? form
          ? new URLSearchParams(body as Record<string, string>)
          : JSON.stringify(body)
        : undefined,
    });
    for (const cookie of response.headers.getSetCookie()) {
      const pair = cookie.split(";", 1)[0];
      const i = pair.indexOf("=");
      cookies.set(pair.slice(0, i), pair.slice(i + 1));
    }
    return response;
  };
  const { csrfToken } = await (await request("/api/auth/csrf")).json();
  const loginRes = await request(
    "/api/auth/callback/credentials",
    {
      email: `${roleOrPrefix}@demo.medibridge.invalid`,
      password: process.env.DEMO_SEED_PASSWORD!,
      csrfToken,
      json: "true",
      callbackUrl: `${baseUrl}/dashboard`,
    },
    true,
  );
  if (loginRes.status >= 400) {
    throw new Error(`Failed login for ${roleOrPrefix}: ${loginRes.status}`);
  }
  return request;
}

const asOf = process.env.SCENARIO_AS_OF || "2026-12-06T00:00:00.000Z";
const now = new Date(asOf);
const localDate = facilityDate(now, "Asia/Kolkata");
const instant = (hours: number) => new Date(now.getTime() + hours * 3_600_000);
const date = (days: number) =>
  new Date(`${addDaysIsoDate(localDate, days)}T00:00:00.000Z`);

const testMedicines = {
  fefoRescue: randomUUID(),
  humanReview: randomUUID(),
  noPolicy: randomUUID(),
};
const testBatches = {
  recipientShort: randomUUID(),
  donorExpiringSoon: randomUUID(),
  donorLater: randomUUID(),
  humanReviewRecipient: randomUUID(),
  humanReviewDonor: randomUUID(),
  noPolicyStock: randomUUID(),
};

const facilityByCode: Record<string, string> = {};
let med02Id: string;
let recScn01Id: string;

beforeAll(async () => {
  if (!db) return;
  const [facilities, med02] = await Promise.all([
    db.facility.findMany({ where: { status: "ACTIVE" } }),
    db.medicine.findUniqueOrThrow({ where: { canonicalCode: "SYN-MED-02" } }),
  ]);
  for (const f of facilities) facilityByCode[f.code] = f.id;
  med02Id = med02.id;
  const persistedRec = await db.recommendation.findFirst({
    where: { facilityId: facilityByCode["DEMO-A"], medicineId: med02.id },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  recScn01Id = persistedRec?.id ?? recommendationIdentity(facilityByCode["DEMO-A"], med02.id);

  await db.$transaction(async (tx) => {
    await tx.medicine.createMany({
      data: Object.values(testMedicines).map((id, idx) => ({
        id,
        canonicalCode: `3H-INT-${idx}-${id.slice(0, 6)}`,
        genericName: `Phase 3H Test Medicine ${idx}`,
        displayName: `Phase 3H Test Med ${idx}`,
        strength: "50mg",
        dosageForm: "VIAL",
        unitOfMeasure: "VIAL",
        category: "TEST",
        configuredCriticality: "CRITICAL",
        storageRequirements: ["AMBIENT"],
      })),
    });

    await tx.stockPolicy.createMany({
      data: [
        // DEMO-A recipient needs fefoRescue; DEMO-D donor has expiring surplus (corridor DEMO-D -> DEMO-A in RouteCache)
        {
          facilityId: facilityByCode["DEMO-A"],
          medicineId: testMedicines.fefoRescue,
          safetyStockQuantity: 15,
          reviewPeriodDays: 7,
          forecastHorizonDays: 14,
          minRemainingShelfLifeDays: 5,
          deliverySafetyBufferMinutes: 60,
          serviceDependencyScore: 0.8,
        },
        {
          facilityId: facilityByCode["DEMO-D"],
          medicineId: testMedicines.fefoRescue,
          safetyStockQuantity: 10,
          reviewPeriodDays: 7,
          forecastHorizonDays: 14,
          minRemainingShelfLifeDays: 5,
          deliverySafetyBufferMinutes: 60,
          serviceDependencyScore: 0.5,
        },
        // Null minRemainingShelfLifeDays forces requiresHumanReview = true
        {
          facilityId: facilityByCode["DEMO-A"],
          medicineId: testMedicines.humanReview,
          safetyStockQuantity: 20,
          reviewPeriodDays: 7,
          forecastHorizonDays: 14,
          minRemainingShelfLifeDays: null,
          deliverySafetyBufferMinutes: 60,
          serviceDependencyScore: 0.8,
        },
        {
          facilityId: facilityByCode["DEMO-D"],
          medicineId: testMedicines.humanReview,
          safetyStockQuantity: 10,
          reviewPeriodDays: 7,
          forecastHorizonDays: 14,
          minRemainingShelfLifeDays: 5,
          deliverySafetyBufferMinutes: 60,
          serviceDependencyScore: 0.5,
        },
      ],
    });

    await tx.medicineBatch.createMany({
      data: [
        {
          id: testBatches.recipientShort,
          facilityId: facilityByCode["DEMO-A"],
          medicineId: testMedicines.fefoRescue,
          batchNumber: "3H-REC-SHORT",
          expiryDate: date(60),
          receivedAt: instant(-480),
          qualityStatus: "RELEASED",
          storageStatus: "AMBIENT",
          physicalQuantity: 5,
        },
        {
          id: testBatches.donorExpiringSoon,
          facilityId: facilityByCode["DEMO-D"],
          medicineId: testMedicines.fefoRescue,
          batchNumber: "3H-DON-EXP10",
          expiryDate: date(12),
          receivedAt: instant(-720),
          qualityStatus: "RELEASED",
          storageStatus: "AMBIENT",
          physicalQuantity: 30,
        },
        {
          id: testBatches.donorLater,
          facilityId: facilityByCode["DEMO-D"],
          medicineId: testMedicines.fefoRescue,
          batchNumber: "3H-DON-EXP120",
          expiryDate: date(120),
          receivedAt: instant(-240),
          qualityStatus: "RELEASED",
          storageStatus: "AMBIENT",
          physicalQuantity: 80,
        },
        {
          id: testBatches.humanReviewRecipient,
          facilityId: facilityByCode["DEMO-A"],
          medicineId: testMedicines.humanReview,
          batchNumber: "3H-HR-REC",
          expiryDate: date(60),
          receivedAt: instant(-480),
          qualityStatus: "RELEASED",
          storageStatus: "AMBIENT",
          physicalQuantity: 4,
        },
        {
          id: testBatches.humanReviewDonor,
          facilityId: facilityByCode["DEMO-D"],
          medicineId: testMedicines.humanReview,
          batchNumber: "3H-HR-DON",
          expiryDate: date(90),
          receivedAt: instant(-480),
          qualityStatus: "RELEASED",
          storageStatus: "AMBIENT",
          physicalQuantity: 100,
        },
        {
          id: testBatches.noPolicyStock,
          facilityId: facilityByCode["DEMO-A"],
          medicineId: testMedicines.noPolicy,
          batchNumber: "3H-NOPOL",
          expiryDate: date(90),
          receivedAt: instant(-480),
          qualityStatus: "RELEASED",
          storageStatus: "AMBIENT",
          physicalQuantity: 2,
        },
      ],
    });

    await tx.consumptionRecord.createMany({
      data: [
        { facilityId: facilityByCode["DEMO-A"], medicineId: testMedicines.fefoRescue, qty: 5 },
        { facilityId: facilityByCode["DEMO-D"], medicineId: testMedicines.fefoRescue, qty: 1 },
        { facilityId: facilityByCode["DEMO-A"], medicineId: testMedicines.humanReview, qty: 5 },
        { facilityId: facilityByCode["DEMO-D"], medicineId: testMedicines.humanReview, qty: 1 },
      ].flatMap(({ facilityId, medicineId, qty }) =>
        Array.from({ length: 14 }, (_, i) => ({
          facilityId,
          medicineId,
          consumedOn: date(i - 14),
          quantity: qty,
          source: "SYNTHETIC_PHASE_3H_TEST",
          confidence: 0.95,
        })),
      ),
    });
  });
});

afterAll(async () => {
  if (!db) return;
  const medIds = Object.values(testMedicines);
  await db.$transaction(async (tx) => {
    await tx.consumptionRecord.deleteMany({ where: { medicineId: { in: medIds } } });
    await tx.medicineBatch.deleteMany({ where: { medicineId: { in: medIds } } });
    await tx.stockPolicy.deleteMany({ where: { medicineId: { in: medIds } } });
    await tx.medicine.deleteMany({ where: { id: { in: medIds } } });
  });
  await db.$disconnect();
});

describe.skipIf(!db || !baseUrl)("Phase 3H database-backed logistics & redistribution HTTP integration", () => {
  it("accepts real operational and intelligence serializers through the runtime response contracts", async () => {
    const request = await authenticatedClient("platform_admin");
    const facilityId = facilityByCode["DEMO-A"];
    const responses: Array<{ path: string; schema: z.ZodType }> = [
      { path: `/api/v1/facilities/${facilityId}/inventory`, schema: paginatedResponseSchema(inventoryPositionResponseSchema) },
      { path: `/api/v1/facilities/${facilityId}/ledger`, schema: paginatedResponseSchema(ledgerEntryResponseSchema) },
      { path: `/api/v1/facilities/${facilityId}/medicines/${med02Id}/batches`, schema: apiSuccessResponseSchema(z.array(batchResponseSchema)) },
      { path: "/api/v1/transfers", schema: paginatedResponseSchema(transferRecordResponseSchema) },
      { path: "/api/v1/purchase-orders", schema: paginatedResponseSchema(purchaseOrderResponseSchema) },
      { path: "/api/v1/intelligence/stockout", schema: stockoutListResponseSchema },
      { path: `/api/v1/intelligence/stockout/${facilityId}/${med02Id}`, schema: apiSuccessResponseSchema(stockoutDetailResponseSchema) },
      { path: "/api/v1/intelligence/expiry", schema: apiSuccessResponseSchema(expiryIntelligenceResponseSchema) },
      { path: "/api/v1/intelligence/emergency", schema: apiSuccessResponseSchema(emergencyIntelligenceResponseSchema) },
    ];
    for (const { path, schema } of responses) {
      const response = await request(path);
      expect(response.status, path).toBe(200);
      const payload: unknown = await response.json();
      expect(() => schema.parse(payload), path).not.toThrow();
    }
    const procurement = await fetchProcurementRecommendations({
      scope: { userId: randomUUID(), roles: ["PLATFORM_ADMIN"], facilityIds: [], isAdmin: true, scenarioAsOf: asOf },
      facilityId,
      fetchImpl: (path) => request(String(path)),
    });
    expect(procurement.dataSource).toBe("api");
    expect(procurement.recommendations.length).toBeGreaterThan(0);
  });

  it("reconciles the flagship against arrival need, complete ETA and inclusive expiry", async () => {
    const medicine = await db!.medicine.findUniqueOrThrow({
      where: { canonicalCode: "DEMO-X" },
    });
    const request = await authenticatedClient("platform_admin");
    const response = await request(
      `/api/v1/redistribution/recommendations?facilityId=${facilityByCode["DEMO-A"]}&medicineId=${medicine.id}`,
    );
    expect(response.status).toBe(200);
    const payload = await response.json();
    const record = payload.data.recommendations[0];
    expect(record.recommendation.requiredQuantity).toBe(26);
    const donorB = record.recommendation.candidates.find(
      (c: { donorFacility: { code: string } }) =>
        c.donorFacility.code === "DEMO-B",
    );
    const donorC = record.recommendation.candidates.find(
      (c: { donorFacility: { code: string } }) =>
        c.donorFacility.code === "DEMO-C",
    );
    expect(donorB.transferableQuantity).toBe(26);
    expect(donorB.transport).toMatchObject({
      preparationMinutes: 30,
      handlingMinutes: 20,
      travelMinutes: 14,
      receivingMinutes: 20,
      totalEtaMinutes: 84,
      deadlineMarginMinutes: 5616,
    });
    expect(donorC.transport).toMatchObject({
      totalEtaMinutes: 88,
      deadlineMarginMinutes: 5612,
    });
    expect(donorB.cost).toMatchObject({
      totalCostMinor: 28100,
      costPerUnitMinor: 1081,
      currency: "INR",
    });
    expect(
      record.candidateDetails[donorB.donorFacility.id].batchDetails[0]
        .remainingShelfLifeDaysAtArrival,
    ).toBe(11);
  });

  it("serves logistics network snapshot with auth, no-store, DB profiles, metro cluster bounds, and resolved active transfers", async () => {
    expect((await fetch(`${baseUrl}/api/v1/logistics/network`)).status).toBe(401);

    const officer = await authenticatedClient("inventory_officer");
    const networkRes = await officer("/api/v1/logistics/network");
    expect(networkRes.status).toBe(200);
    expect(networkRes.headers.get("cache-control")).toBe("no-store");

    const payloadJson = await networkRes.json();
    const parsed = logisticsNetworkResponseSchema.safeParse(payloadJson.data);
    expect(parsed.success).toBe(true);
    const network = payloadJson.data;

    expect(network.dataSource).toBe("api");
    expect(network.facilities.length).toBeGreaterThanOrEqual(10);
    expect(network.transportProfiles.length).toBeGreaterThanOrEqual(4);

    const demoA = network.facilities.find((f: { facility: { code: string } }) => f.facility.code === "DEMO-A");
    const demoI = network.facilities.find((f: { facility: { code: string } }) => f.facility.code === "DEMO-I");
    expect(demoA.isMetroCluster).toBe(true);
    expect(demoA.isInUserScope).toBe(true);
    expect(demoI.isMetroCluster).toBe(false);
    expect(demoI.isInUserScope).toBe(false);

    // Every facility's surplusHighlights should be deduplicated per medicineId
    for (const node of network.facilities) {
      const medIds = node.surplusHighlights.map((h: { medicineId: string }) => h.medicineId);
      expect(new Set(medIds).size).toBe(medIds.length);
    }

    // Active transfers returned for DEMO-A officer are strictly scoped and omit fabricated road geometry
    for (const trf of network.activeTransfers) {
      expect(
        trf.transfer.donorFacilityId === facilityByCode["DEMO-A"] ||
          trf.transfer.recipientFacilityId === facilityByCode["DEMO-A"],
      ).toBe(true);
      expect(trf.waypoints).toEqual([]);
    }
  });

  it("enforces facility scope, strict schema validation, DB RouteCache resolution, and INR pricing on logistics estimate endpoints", async () => {
    expect(
      (
        await fetch(`${baseUrl}/api/v1/logistics/route-estimates`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            originFacilityId: facilityByCode["DEMO-B"],
            destinationFacilityId: facilityByCode["DEMO-A"],
          }),
        })
      ).status,
    ).toBe(401);

    const officer = await authenticatedClient("inventory_officer");

    // Neither DEMO-C nor DEMO-D is in DEMO-A officer's scope -> 403
    expect(
      (
        await officer("/api/v1/logistics/route-estimates", {
          originFacilityId: facilityByCode["DEMO-C"],
          destinationFacilityId: facilityByCode["DEMO-D"],
        })
      ).status,
    ).toBe(403);

    // DEMO-D -> DEMO-A resolves via persisted DB RouteCache with valid lower bound & empty waypoints
    const routeRes = await officer("/api/v1/logistics/route-estimates", {
      originFacilityId: facilityByCode["DEMO-D"],
      destinationFacilityId: facilityByCode["DEMO-A"],
    });
    expect(routeRes.status).toBe(200);
    const routeData = (await routeRes.json()).data;
    expect(routeData.source).toBe("CACHE");
    expect(routeData.originalSource).toBe("SIMULATED");
    expect(routeData.roadDistanceKm).toBeGreaterThanOrEqual(routeData.straightLineDistanceKm);
    expect(routeData.waypoints).toEqual([]);

    // Client-supplied cost/distance overrides are rejected by strict schema
    expect(
      (
        await officer("/api/v1/logistics/route-estimates", {
          originFacilityId: facilityByCode["DEMO-B"],
          destinationFacilityId: facilityByCode["DEMO-A"],
          roadDistanceKm: 1.0,
        })
      ).status,
    ).toBe(422);

    // Future departure simulation awaits Phase 4
    expect(
      (
        await officer("/api/v1/logistics/route-estimates", {
          originFacilityId: facilityByCode["DEMO-B"],
          destinationFacilityId: facilityByCode["DEMO-A"],
          departureAt: "2026-12-08T00:00:00.000Z",
        })
      ).status,
    ).toBe(422);

    // Transport and cost estimates strictly require scope on destinationFacilityId
    expect(
      (
        await officer("/api/v1/logistics/cost-estimates", {
          originFacilityId: facilityByCode["DEMO-A"],
          destinationFacilityId: facilityByCode["DEMO-B"],
          medicineId: med02Id,
        })
      ).status,
    ).toBe(403);

    expect(
      (
        await officer("/api/v1/logistics/transport-estimates", {
          originFacilityId: facilityByCode["DEMO-B"],
          destinationFacilityId: facilityByCode["DEMO-A"],
        })
      ).status,
    ).toBe(422);

    const costRes = await officer("/api/v1/logistics/cost-estimates", {
      originFacilityId: facilityByCode["DEMO-D"],
      destinationFacilityId: facilityByCode["DEMO-A"],
      medicineId: med02Id,
    });
    expect(costRes.status).toBe(200);
    const costData = (await costRes.json()).data;
    expect(costData.currency).toBe("INR");
    expect(costData.source).toBe("CONFIGURED_SIMULATION");
  });

  it("enforces cross-facility batch non-disclosure while computing batch-aware FEFO allocations and expiry rescue", async () => {
    const officer = await authenticatedClient("inventory_officer"); // DEMO-A only
    const logisticsRegional = await authenticatedClient("logistics.regional"); // DEMO-A & DEMO-D (not admin)
    const admin = await authenticatedClient("platform_admin");

    expect((await fetch(`${baseUrl}/api/v1/redistribution/recommendations`)).status).toBe(401);
    expect(
      (await officer(`/api/v1/redistribution/recommendations?facilityId=${facilityByCode["DEMO-B"]}`)).status,
    ).toBe(403);

    // Scoped detail for REC-SCN01-M02 works and passes contract schema
    const detailRes = await officer(`/api/v1/redistribution/recommendations/${recScn01Id}`);
    expect(detailRes.status).toBe(200);
    const detailJson = await detailRes.json();
    expect(recommendationRecordSchema.safeParse(detailJson.data).success).toBe(true);
    expect(detailJson.data.operationsAvailable).toBe(true);

    // Out-of-scope recommendation ID returns 403 (not 404 or data leakage)
    const demoBRecId = recommendationIdentity(facilityByCode["DEMO-B"], med02Id);
    expect(
      (await officer(`/api/v1/redistribution/recommendations/${demoBRecId}`)).status,
    ).toBe(403);

    // Batch-aware FEFO recommendation on testMedicines.fefoRescue (DEMO-D -> DEMO-A via DB RouteCache)
    const fefoRecId = recommendationIdentity(facilityByCode["DEMO-A"], testMedicines.fefoRescue);
    const officerFefo = (await (await officer(`/api/v1/redistribution/recommendations/${fefoRecId}`)).json()).data;
    const candFromDForOfficer = officerFefo.recommendation.candidates.find(
      (c: { donorFacility: { id: string } }) => c.donorFacility.id === facilityByCode["DEMO-D"],
    );
    expect(candFromDForOfficer.feasible).toBe(true);
    expect(candFromDForOfficer.route.source).toBe("CACHE");
    expect(candFromDForOfficer.route.originalSource).toBe("SIMULATED");
    expect(candFromDForOfficer.transferableQuantity).toBeGreaterThan(0);
    // Out-of-scope donor raw batches must be withheld for single-facility officer
    expect(candFromDForOfficer.batchAllocations).toEqual([]);
    expect(officerFefo.candidateDetails[facilityByCode["DEMO-D"]].batchDetails).toEqual([]);
    expect(officerFefo.candidateDetails[facilityByCode["DEMO-D"]].expiryRescueUnits).toBeGreaterThan(0);

    // Regional coordinator scoped to BOTH DEMO-A & DEMO-D sees FEFO-ordered expiring batch allocated first
    const regionalFefo = (await (await logisticsRegional(`/api/v1/redistribution/recommendations/${fefoRecId}`)).json()).data;
    const candFromDForRegional = regionalFefo.recommendation.candidates.find(
      (c: { donorFacility: { id: string } }) => c.donorFacility.id === facilityByCode["DEMO-D"],
    );
    expect(candFromDForRegional.batchAllocations.length).toBeGreaterThan(0);
    expect(candFromDForRegional.batchAllocations[0].batchId).toBe(testBatches.donorExpiringSoon);
    expect(regionalFefo.candidateDetails[facilityByCode["DEMO-D"]].batchDetails[0].batchNumber).toBe("3H-DON-EXP10");

    // Admin list returns full network with store disabled
    const adminListRes = await admin("/api/v1/redistribution/recommendations");
    expect(adminListRes.status).toBe(200);
    expect(adminListRes.headers.get("cache-control")).toBe("no-store");
  });

  it("enforces generate, refresh, revalidate safety checks (403/409/422), and zero mutations", async () => {
    const auditor = await authenticatedClient("auditor");
    const facilityManagerB = await authenticatedClient("facility_manager");
    const officer = await authenticatedClient("inventory_officer");
    const fefoRecId = recommendationIdentity(facilityByCode["DEMO-A"], testMedicines.fefoRescue);
    const humanReviewRecId = recommendationIdentity(facilityByCode["DEMO-A"], testMedicines.humanReview);

    const trackedMedIds = Object.values(testMedicines);
    const beforeLedger = await db!.inventoryLedgerEntry.count({ where: { medicineId: { in: trackedMedIds } } });
    const beforeTransfers = await db!.transfer.count({ where: { medicineId: { in: trackedMedIds } } });

    // Auditor cannot generate or revalidate transfer proposals; out-of-scope manager cannot refresh
    expect(
      (
        await auditor("/api/v1/redistribution/recommendations", {
          recipientFacilityId: facilityByCode["DEMO-A"],
          medicineId: testMedicines.fefoRescue,
        })
      ).status,
    ).toBe(403);
    expect(
      (await facilityManagerB(`/api/v1/redistribution/recommendations/${fefoRecId}/refresh`, {})).status,
    ).toBe(403);
    expect(
      (
        await auditor(`/api/v1/redistribution/recommendations/${fefoRecId}/revalidate`, {
          donorFacilityId: facilityByCode["DEMO-D"],
          proposedQuantity: 5,
        })
      ).status,
    ).toBe(403);

    // Scoped generate works, honors maxCandidates, rejects missing stockPolicy (422) and excess qty (422)
    const genRes = await officer("/api/v1/redistribution/recommendations", {
      recipientFacilityId: facilityByCode["DEMO-A"],
      medicineId: testMedicines.fefoRescue,
      maxCandidates: 1,
    });
    expect(genRes.status).toBe(200);
    const genData = (await genRes.json()).data;
    expect(genData.recommendation.candidates.length).toBeLessThanOrEqual(1);

    expect(
      (
        await officer("/api/v1/redistribution/recommendations", {
          recipientFacilityId: facilityByCode["DEMO-A"],
          medicineId: testMedicines.noPolicy,
        })
      ).status,
    ).toBe(422);

    expect(
      (
        await officer("/api/v1/redistribution/recommendations", {
          recipientFacilityId: facilityByCode["DEMO-A"],
          medicineId: testMedicines.fefoRescue,
          requiredQuantity: 99999,
        })
      ).status,
    ).toBe(422);

    // Refresh works cleanly without mutating DB
    const refreshRes = await officer(`/api/v1/redistribution/recommendations/${fefoRecId}/refresh`, {});
    expect(refreshRes.status).toBe(200);

    // Revalidate returns 200 for eligible FEFO transfer, 409 when exceeding transferableQuantity, 422 when requiresHumanReview
    const revalOk = await officer(`/api/v1/redistribution/recommendations/${fefoRecId}/revalidate`, {
      donorFacilityId: facilityByCode["DEMO-D"],
      proposedQuantity: 10,
    });
    expect(revalOk.status).toBe(200);
    expect((await revalOk.json()).data).toMatchObject({
      eligible: true,
      operationsAvailable: true,
    });

    const revalExceeded = await officer(`/api/v1/redistribution/recommendations/${fefoRecId}/revalidate`, {
      donorFacilityId: facilityByCode["DEMO-D"],
      proposedQuantity: 5000,
    });
    expect(revalExceeded.status).toBe(409);

    const revalHumanReview = await officer(`/api/v1/redistribution/recommendations/${humanReviewRecId}/revalidate`, {
      donorFacilityId: facilityByCode["DEMO-D"],
      proposedQuantity: 5,
    });
    expect(revalHumanReview.status).toBe(422);

    // Grounded explanation endpoint enforces scope & returns template facts cleanly
    expect(
      (
        await fetch(`${baseUrl}/api/v1/explanations`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ recommendationId: recScn01Id }),
        })
      ).status,
    ).toBe(401);

    const demoBRecId = recommendationIdentity(facilityByCode["DEMO-B"], med02Id);
    expect(
      (
        await officer("/api/v1/explanations", { recommendationId: demoBRecId })
      ).status,
    ).toBe(403);

    const explRes = await officer("/api/v1/explanations", { recommendationId: fefoRecId });
    expect(explRes.status).toBe(200);
    const explData = (await explRes.json()).data;
    expect(explData.provider).toBe("DETERMINISTIC_TEMPLATE");
    expect(typeof explData.text).toBe("string");
    expect(explData.facts.asOf).toBe(asOf);

    expect(await db!.inventoryLedgerEntry.count({ where: { medicineId: { in: trackedMedIds } } })).toBe(beforeLedger);
    expect(await db!.transfer.count({ where: { medicineId: { in: trackedMedIds } } })).toBe(beforeTransfers);
  });
});
