import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { fixedClock } from "@/server/clock";
import { facilityDate, type ServiceContext } from "@/server/services/context";
import {
  getIntelligenceCalculation,
  getIntelligenceSnapshot,
} from "@/server/services/intelligence";
import { stockoutIntelligenceDetail } from "@/server/services/intelligence-views";
import {
  addDaysIsoDate,
  runForecastAndStockoutEngine,
} from "@/domain/forecasting";
import { evaluateEmergencyPriority } from "@/domain/emergency";

const connection = process.env.TEST_DATABASE_URL;
const schema = connection
  ? new URL(connection).searchParams.get("schema")
  : null;
if (connection && !schema?.startsWith("medibridge_test_"))
  throw new Error(
    "Intelligence integration requires the disposable test schema.",
  );
const db = connection
  ? new PrismaClient({
      adapter: new PrismaPg(
        { connectionString: connection, max: 3 },
        { schema: schema! },
      ),
    })
  : null;
const baseUrl = process.env.TEST_AUTH_BASE_URL;
if (baseUrl && !["localhost", "127.0.0.1"].includes(new URL(baseUrl).hostname))
  throw new Error("Intelligence HTTP tests require localhost.");
const asOf = process.env.SCENARIO_AS_OF || "2026-12-06T00:00:00.000Z";
const now = new Date(asOf);
const localDate = facilityDate(now, "Asia/Kolkata");
const instant = (hours: number) => new Date(now.getTime() + hours * 3_600_000);
const date = (days: number) =>
  new Date(`${addDaysIsoDate(localDate, days)}T00:00:00.000Z`);
const medicines = {
  expiry: randomUUID(),
  noHistory: randomUUID(),
  inbound: randomUUID(),
  today: randomUUID(),
  noPolicy: randomUUID(),
};
const batches = {
  expiring: randomUUID(),
  quarantined: randomUUID(),
  expired: randomUUID(),
  pending: randomUUID(),
  inbound: randomUUID(),
  donor: randomUUID(),
  today: randomUUID(),
  noHistory: randomUUID(),
  noPolicy: randomUUID(),
};
let facilityId: string;
let foreignFacilityId: string;
let actorId: string;
let ctx: ServiceContext;
const poIds = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
const transferIds = [randomUUID(), randomUUID()];

beforeAll(async () => {
  if (!db) return;
  const [facilities, actor, supplier] = await Promise.all([
    db.facility.findMany({ where: { code: { in: ["DEMO-A", "DEMO-B"] } } }),
    db.user.findUniqueOrThrow({
      where: { email: "platform_admin@demo.medibridge.invalid" },
    }),
    db.supplier.findFirstOrThrow(),
  ]);
  facilityId = facilities.find((f) => f.code === "DEMO-A")!.id;
  foreignFacilityId = facilities.find((f) => f.code === "DEMO-B")!.id;
  actorId = actor.id;
  ctx = {
    db,
    actor: {
      id: actorId,
      roles: ["INVENTORY_OFFICER"],
      facilityIds: [facilityId],
    },
    clock: fixedClock(asOf),
    requestId: randomUUID(),
  };
  await db.$transaction(
    async (tx) => {
      await tx.medicine.createMany({
        data: Object.values(medicines).map((id) => ({
          id,
          canonicalCode: id,
          genericName: `Synthetic intelligence regression ${id}`,
          displayName: "Phase 2L synthetic medicine",
          strength: "10mg",
          dosageForm: "TABLET",
          unitOfMeasure: "UNIT",
          category: "TEST",
          configuredCriticality: "HIGH",
          storageRequirements: ["AMBIENT"],
        })),
      });
      await tx.stockPolicy.createMany({
        data: [
          medicines.expiry,
          medicines.noHistory,
          medicines.inbound,
          medicines.today,
        ].map((medicineId) => ({
          facilityId,
          medicineId,
          safetyStockQuantity: 10,
          reviewPeriodDays: 7,
          forecastHorizonDays: 14,
          minRemainingShelfLifeDays: 1,
          deliverySafetyBufferMinutes: 60,
          serviceDependencyScore: 0.6,
          criticalityOverride:
            medicineId === medicines.expiry ? "CRITICAL" : null,
        })),
      });
      const batch = (
        id: string,
        medicineId: string,
        physicalQuantity: number,
        expiryOffset = 90,
      ) => ({
        id,
        facilityId,
        medicineId,
        batchNumber: id,
        expiryDate: date(expiryOffset),
        receivedAt: instant(-720),
        qualityStatus: "RELEASED",
        storageStatus: "AMBIENT",
        physicalQuantity,
      });
      await tx.medicineBatch.createMany({
        data: [
          {
            ...batch(batches.expiring, medicines.expiry, 80, 3),
            reservedQuantity: 10,
            quarantinedQuantity: 20,
          },
          {
            ...batch(batches.quarantined, medicines.expiry, 50),
            quarantinedQuantity: 50,
          },
          batch(batches.expired, medicines.expiry, 40, -1),
          {
            ...batch(batches.pending, medicines.expiry, 60),
            qualityStatus: "PENDING_QC",
          },
          batch(batches.inbound, medicines.inbound, 10),
          {
            ...batch(batches.donor, medicines.inbound, 70),
            facilityId: foreignFacilityId,
            reservedQuantity: 12,
          },
          batch(batches.today, medicines.today, 10, 0),
          batch(batches.noHistory, medicines.noHistory, 100),
          batch(batches.noPolicy, medicines.noPolicy, 15),
        ],
      });
      await tx.consumptionRecord.createMany({
        data: [medicines.expiry, medicines.inbound, medicines.today].flatMap(
          (medicineId) =>
            Array.from({ length: 14 }, (_, i) => ({
              facilityId,
              medicineId,
              consumedOn: date(i - 14),
              quantity: medicineId === medicines.inbound ? 5 : 2,
              source: "SYNTHETIC_PHASE_2L_REGRESSION",
              confidence: 0.9,
            })),
        ),
      });
      await tx.purchaseOrder.createMany({
        data: poIds.map((id, i) => ({
          id,
          facilityId,
          supplierId: supplier.id,
          createdById: actorId,
          status: i === 2 ? "DRAFT" : "ORDERED",
          expectedDeliveryAt:
            i === 0 ? instant(18) : i === 1 ? instant(-48) : null,
          currency: "INR",
          subtotalMinor: 1000,
        })),
      });
      await tx.purchaseOrderLine.createMany({
        data: poIds.map((purchaseOrderId, i) => ({
          purchaseOrderId,
          medicineId: medicines.inbound,
          quantityOrdered: [25, 80, 999, 4][i],
          quantityReceived: i === 0 ? 5 : 0,
          unitCostMinor: 1,
          packSizeSnapshot: 1,
        })),
      });
      await tx.transfer.createMany({
        data: transferIds.map((id, i) => ({
          id,
          code: id,
          donorFacilityId: foreignFacilityId,
          recipientFacilityId: facilityId,
          medicineId: medicines.inbound,
          requestedById: actorId,
          proposedQuantity: i ? 12 : 30,
          approvedQuantity: i ? 12 : 30,
          dispatchedQuantity: i ? null : 30,
          receivedQuantity: i ? 0 : 12,
          status: i ? "RESERVED" : "PARTIALLY_RECEIVED",
          priority: "HIGH",
          estimatedArrivalAt: instant(i ? 30 : 28),
        })),
      });
      await tx.transferLineBatch.createMany({
        data: transferIds.map((transferId, i) => ({
          transferId,
          donorBatchId: batches.donor,
          batchNumberSnapshot: batches.donor,
          batchExpirySnapshot: date(3),
          allocatedQuantity: i ? 12 : 30,
          dispatchedQuantity: i ? 0 : 30,
          receivedGoodQuantity: i ? 0 : 10,
          receivedDamagedQuantity: i ? 0 : 2,
          discrepancyQuantity: i ? 0 : 3,
        })),
      });
    },
    { timeout: 30000 },
  );
});
afterAll(async () => {
  if (!db) return;
  try {
    // These raw fixture rows have no operational ledger or audit history.
    // Remove only this suite's UUIDs before the existing seed integrity tests run.
    await db.$transaction(async (tx) => {
      await tx.transferLineBatch.deleteMany({
        where: { transferId: { in: transferIds } },
      });
      await tx.transfer.deleteMany({ where: { id: { in: transferIds } } });
      await tx.purchaseOrderLine.deleteMany({
        where: { purchaseOrderId: { in: poIds } },
      });
      await tx.purchaseOrder.deleteMany({ where: { id: { in: poIds } } });
      const medicineId = { in: Object.values(medicines) };
      await tx.consumptionRecord.deleteMany({ where: { medicineId } });
      await tx.medicineBatch.deleteMany({ where: { medicineId } });
      await tx.stockPolicy.deleteMany({ where: { medicineId } });
      await tx.medicine.deleteMany({ where: { id: medicineId } });
    });
  } finally {
    await db.$disconnect();
  }
});

describe.skipIf(!db)("Phase 2L PostgreSQL intelligence pipeline", () => {
  it("loads actual buckets and expires 44 units on Day 4 to predict stockout", async () => {
    const c = await getIntelligenceCalculation(
      ctx,
      facilityId,
      medicines.expiry,
      7,
    );
    expect(c.inventory).toMatchObject({
      physicalQuantity: 230,
      reservedQuantity: 10,
      quarantinedQuantity: 70,
      usableAvailableQuantity: 50,
    });
    expect(c.forecastInput.batches).toHaveLength(4);
    expect(c.forecastInput.facilityTimezone).toBe("Asia/Kolkata");
    expect(c.policy.criticalityOverride).toBe("CRITICAL");
    expect(c.emergencyInput.criticalityConfig).toMatchObject({
      criticality: "CRITICAL",
      isFacilityOverride: true,
    });
    expect(
      c.forecastInput.batches!.find((b) => b.batchId === batches.expiring),
    ).toMatchObject({
      usableQuantity: 50,
      expiryDate: addDaysIsoDate(localDate, 3),
    });
    expect(c.forecast.forecast.projectedStockoutAt).toBe(
      instant(96).toISOString(),
    );
    expect(c.forecast.dailyProjection.dailyProjections[3].expiredQuantity).toBe(
      44,
    );
    expect(c.forecast).toEqual(runForecastAndStockoutEngine(c.forecastInput));
    expect(c.forecast.forecast.reasonCodes).not.toContain(
      "BATCH_EXPIRY_DATA_NOT_SUPPLIED",
    );
    expect(c.expiry.expiredBatches[0].batchId).toBe(batches.expired);
    expect(c.expiry.fefoOrderedEligibleBatches.map((b) => b.batchId)).toEqual([
      batches.expiring,
    ]);
  });

  it("marks missing history as insufficient without fabricating usage or dates", async () => {
    const detail = await stockoutIntelligenceDetail(
      ctx,
      facilityId,
      medicines.noHistory,
    );
    expect(detail.conditionStatus).toBe("INSUFFICIENT_DATA");
    expect(detail.averageDailyUsageDisplay).toBeNull();
    expect(detail.forecast.projectedStockoutAt).toBeNull();
    expect(detail.forecast.daysOfSupply).toBeNull();
    expect(
      detail.forecastSeries.every((p) => p.activeForecastDemand === null),
    ).toBe(true);
    expect(
      detail.historicalConsumption.every(
        (p) => p.quantity === null && !p.observed,
      ),
    ).toBe(true);
    expect(detail.calculation.expiry.summary.forecastDataQuality).toBe(
      "INSUFFICIENT",
    );
  });

  it("derives remaining inbound once and excludes overdue and undated supply from receipts", async () => {
    const c = await getIntelligenceCalculation(
      ctx,
      facilityId,
      medicines.inbound,
    );
    expect(c.inventory.usableAvailableQuantity).toBe(10);
    expect(c.inventory.inTransitInboundQuantity).toBe(15);
    expect(
      c.confirmedInbound.reduce((sum, i) => sum + i.quantityRemaining, 0),
    ).toBe(131);
    expect(c.unconfirmedInbound[0].quantity).toBe(999);
    expect(
      c.forecast.dailyProjection.dailyProjections[0].confirmedIncomingQuantity,
    ).toBe(20);
    expect(
      c.forecast.dailyProjection.dailyProjections[1].confirmedIncomingQuantity,
    ).toBe(27);
    expect(
      c.forecast.dailyProjection.overdueUnreceivedReferenceIds,
    ).toHaveLength(1);
    expect(
      c.emergencyInput.predictedStockoutIncludesConfirmedReplenishment,
    ).toBe(true);
    expect(c.emergency).toEqual(evaluateEmergencyPriority(c.emergencyInput));
    expect(c.emergency.stockoutUrgency.effectiveStockoutHours).toBe(
      c.emergency.stockoutUrgency.rawStockoutHours,
    );
    expect(
      c.emergency.stockoutUrgency.replenishmentCoverage
        .overdueUnreceivedQuantity,
    ).toBe(80);
    expect(c.uncertaintyFlags).toContain("CONFIRMED_INBOUND_ETA_MISSING");
    expect(c.uncertaintyFlags).toContain("INBOUND_BATCH_EXPIRY_UNKNOWN");
  });

  it("enforces service scope and returns explicit unavailable configuration", async () => {
    await expect(
      getIntelligenceCalculation(ctx, foreignFacilityId, medicines.inbound),
    ).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });
    const empty = await getIntelligenceSnapshot({
      ...ctx,
      actor: { ...ctx.actor, facilityIds: [] },
    });
    expect(empty.calculations).toEqual([]);
    const unconfigured = await getIntelligenceSnapshot(ctx, {
      facilityId,
      medicineId: medicines.noPolicy,
    });
    expect(unconfigured.calculations).toEqual([]);
    expect(unconfigured.unavailable).toEqual([
      {
        facilityId,
        medicineId: medicines.noPolicy,
        reasonCodes: ["STOCK_POLICY_MISSING"],
      },
    ]);
    await expect(
      getIntelligenceCalculation(ctx, facilityId, medicines.noPolicy),
    ).rejects.toMatchObject({ status: 422, code: "INTELLIGENCE_UNAVAILABLE" });
  });

  it("uses the persisted facility timezone on both sides of expiry-day midnight", async () => {
    const before = await getIntelligenceCalculation(
      { ...ctx, clock: fixedClock(`${localDate}T18:29:59.000Z`) },
      facilityId,
      medicines.today,
    );
    const after = await getIntelligenceCalculation(
      { ...ctx, clock: fixedClock(`${localDate}T18:30:00.000Z`) },
      facilityId,
      medicines.today,
    );
    expect(before.inventory.usableAvailableQuantity).toBe(10);
    expect(
      before.expiry.fefoOrderedEligibleBatches[0].projectedConsumedQuantity,
    ).toBe(2);
    expect(after.inventory.usableAvailableQuantity).toBe(0);
    expect(after.expiry.expiredBatches[0].batchId).toBe(batches.today);
  });
});

async function authenticatedClient(role: string) {
  const cookies = new Map<string, string>();
  const request = async (path: string, body?: object, form = false) => {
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
      const index = pair.indexOf("=");
      cookies.set(pair.slice(0, index), pair.slice(index + 1));
    }
    return response;
  };
  const { csrfToken } = await (await request("/api/auth/csrf")).json();
  await request(
    "/api/auth/callback/credentials",
    {
      email: `${role}@demo.medibridge.invalid`,
      password: process.env.DEMO_SEED_PASSWORD!,
      csrfToken,
      json: "true",
    },
    true,
  );
  return request;
}

describe.skipIf(!db || !baseUrl)(
  "Phase 2L production intelligence HTTP",
  () => {
    it("serves the same batch-aware engine result through the authenticated detail API", async () => {
      const request = await authenticatedClient("inventory_officer");
      const response = await request(
        `/api/v1/intelligence/stockout/${facilityId}/${medicines.expiry}?horizonDays=7`,
      );
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store");
      const { data } = await response.json();
      expect(data.isMockFixture).toBe(false);
      expect(data.effectiveCriticality).toBe("CRITICAL");
      expect(data.projectedDaysUntilStockout).toBe(4);
      expect(data.calculation.forecast).toEqual(
        JSON.parse(
          JSON.stringify(
            runForecastAndStockoutEngine(data.calculation.forecastInput),
          ),
        ),
      );
      expect(data.forecast.projectedStockoutAt).toBe(instant(96).toISOString());
      expect(
        data.calculation.forecast.dailyProjection.dailyProjections[3]
          .expiredQuantity,
      ).toBe(44);
      expect(data.projectedInventorySeries[3].projectedUsableStock).toBe(-2);
    });

    it("connects scoped stockout, expiry and emergency lists to matching authoritative results", async () => {
      const request = await authenticatedClient("inventory_officer");
      const c = await getIntelligenceCalculation(
        ctx,
        facilityId,
        medicines.expiry,
      );
      const query = `facilityId=${facilityId}&medicineId=${medicines.expiry}`;
      const stockout = await request(`/api/v1/intelligence/stockout?${query}`);
      expect(stockout.status).toBe(200);
      const list = await stockout.json();
      expect(list.data).toHaveLength(1);
      expect(list.data[0].forecast).toEqual(c.forecast.forecast);
      const expiry = await request(`/api/v1/intelligence/expiry?${query}`);
      expect(expiry.status).toBe(200);
      const expiryData = (await expiry.json()).data;
      expect(expiryData.dataSource).toBe("api");
      expect(
        expiryData.batches.find(
          (b: { batchId: string }) => b.batchId === batches.quarantined,
        ).expiryWindow,
      ).toBe("BEYOND_60D");
      expect(
        expiryData.batches.find(
          (b: { batchId: string }) => b.batchId === batches.expiring,
        ).potentiallyUnusedQuantity,
      ).toBe(c.expiry.fefoOrderedEligibleBatches[0].potentiallyUnusedQuantity);
      const emergency = await request(
        `/api/v1/intelligence/emergency?${query}`,
      );
      expect(emergency.status).toBe(200);
      const alert = (await emergency.json()).data.alerts[0];
      expect(alert.urgencyTier).toBe(
        c.emergency.eligibilityAndSafety.urgencyTier,
      );
      expect(alert.urgencyScore).toBe(c.emergency.priorityScore.totalScore);
      expect(alert.urgencyClassificationSource).toBe("DETERMINISTIC_ESTIMATE");
      expect(alert.recipientNeedAtArrival).toBeNull();
    });

    it("rejects unauthenticated and out-of-scope requests and validates queries", async () => {
      for (const path of ["stockout", "expiry", "emergency"])
        expect(
          (await fetch(`${baseUrl}/api/v1/intelligence/${path}`)).status,
        ).toBe(401);
      const request = await authenticatedClient("inventory_officer");
      for (const path of ["stockout", "expiry", "emergency"])
        expect(
          (
            await request(
              `/api/v1/intelligence/${path}?facilityId=${foreignFacilityId}`,
            )
          ).status,
        ).toBe(403);
      expect(
        (
          await request(
            `/api/v1/intelligence/stockout/${foreignFacilityId}/${medicines.inbound}`,
          )
        ).status,
      ).toBe(403);
      expect(
        (await request("/api/v1/intelligence/stockout?horizonDays=0")).status,
      ).toBe(422);
      expect(
        (
          await request(
            "/api/v1/intelligence/expiry?withinDays=7&withinDays=30",
          )
        ).status,
      ).toBe(422);
      expect(
        (
          await request(
            `/api/v1/intelligence/stockout/${facilityId}/${medicines.noPolicy}`,
          )
        ).status,
      ).toBe(422);
      expect(
        (
          await request("/api/v1/intelligence/recalculate", {
            facilityIds: [facilityId],
          })
        ).status,
      ).toBe(403);
    });

    it("allows scoped manager recalculation without writing operational inventory or history", async () => {
      const request = await authenticatedClient("manager.af");
      const before = await db!.inventoryLedgerEntry.count();
      const result = await request("/api/v1/intelligence/recalculate", {
        facilityIds: [facilityId],
        medicineIds: [medicines.expiry],
      });
      expect(result.status).toBe(200);
      expect((await result.json()).data).toMatchObject({
        jobStatus: "COMPLETED",
        calculatedAt: asOf,
        calculatedCount: 1,
      });
      expect(await db!.inventoryLedgerEntry.count()).toBe(before);
      expect(
        (
          await request("/api/v1/intelligence/recalculate", {
            facilityIds: [foreignFacilityId],
          })
        ).status,
      ).toBe(403);
    });
  },
);
