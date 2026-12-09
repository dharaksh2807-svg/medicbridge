import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import type { Principal, RoleCode } from "@/contracts/auth";
import { fixedClock } from "@/server/clock";
import type { ServiceContext } from "@/server/services/context";
import { executiveDashboard } from "@/server/services/executive-dashboard";
import { generateDecisionExplanation } from "@/server/services/explanations";
import {
  listEmergencyIntelligence,
  listExpiryIntelligence,
  listStockoutIntelligence,
  stockoutIntelligenceDetail,
} from "@/server/services/intelligence-views";
import {
  logisticsEstimate,
  logisticsNetwork,
} from "@/server/services/logistics-network";
import {
  generateProcurementRecommendationsService,
  getProcurementRecommendationById,
  listProcurementRecommendations,
} from "@/server/services/procurement";
import {
  executeSimulation,
  getSimulationById,
  listSimulations,
} from "@/server/services/simulations";
import {
  loadActiveFacilitiesSafe,
  loadDirectoryHealthSafe,
  loadFacilityDetailSafe,
} from "@/components/facilities/server-facilities";

const connection = process.env.TEST_DATABASE_URL;
const schema = connection
  ? new URL(connection).searchParams.get("schema")
  : null;
if (connection && !schema?.startsWith("medibridge_test_")) {
  throw new Error(
    "Extended service tests require the disposable schema created by npm run test:integration.",
  );
}

const db = connection
  ? new PrismaClient({
      adapter: new PrismaPg(
        { connectionString: connection, max: 4 },
        { schema: schema! },
      ),
    })
  : null;

afterAll(async () => {
  await db?.$disconnect();
});

const AS_OF = "2026-12-06T00:00:00.000Z";

function makeCtx(actor: Principal): ServiceContext {
  return {
    db: db!,
    actor,
    clock: fixedClock(AS_OF),
    requestId: randomUUID(),
  };
}

describe.skipIf(!db)("Extended server services, RBAC boundaries, and error paths", () => {
  let adminActor: Principal;
  let scopedAuditorActor: Principal;
  let procurementActor: Principal;
  let facilities: Array<{ id: string; code: string }>;
  let sampleRecId: string | undefined;
  let sampleTransferId: string | undefined;
  let sampleMedicineId: string | undefined;
  let inScopeFacId: string;
  let outOfScopeFacId: string;

  beforeAll(async () => {
    const [facs, med, trf, users] = await Promise.all([
      db!.facility.findMany({
        where: { status: "ACTIVE" },
        orderBy: { code: "asc" },
        select: { id: true, code: true },
      }),
      db!.medicine.findFirst({ select: { id: true } }),
      db!.transfer.findFirst({ select: { id: true } }),
      db!.user.findMany({
        include: {
          userRole_user: { include: { role: true } },
          facilityMembership_user: { where: { active: true } },
        },
      }),
    ]);

    facilities = facs;
    // Other integration files add active facilities without stock policies.
    // Scope assertions need seeded facilities with authoritative health data.
    const recipient = facilities.find((facility) => facility.code === "DEMO-A");
    const outside = facilities.find((facility) => facility.code === "DEMO-J");
    if (!recipient || !outside) throw new Error("Seeded facility fixtures are missing.");
    inScopeFacId = recipient.id;
    outOfScopeFacId = outside.id;
    sampleMedicineId = med?.id;
    sampleTransferId = trf?.id;

    const toPrincipal = (
      emailPrefix: string,
      fallbackRole: RoleCode,
      fallbackFacilities: string[],
    ): Principal => {
      const user = users.find((u) => u.email.startsWith(emailPrefix));
      if (!user) {
        return {
          id: randomUUID(),
          roles: [fallbackRole],
          facilityIds: fallbackFacilities,
        };
      }
      return {
        id: user.id,
        roles: user.userRole_user.map((r) => r.role.code as RoleCode),
        facilityIds: user.facilityMembership_user.map((m) => m.facilityId),
      };
    };

    adminActor = toPrincipal("platform_admin", "PLATFORM_ADMIN", []);
    scopedAuditorActor = {
      ...toPrincipal("auditor", "AUDITOR", [inScopeFacId]),
      roles: ["AUDITOR"],
      facilityIds: [inScopeFacId],
    };
    procurementActor = {
      ...toPrincipal("procurement_officer", "PROCUREMENT_OFFICER", [
        inScopeFacId,
      ]),
      roles: ["PROCUREMENT_OFFICER"],
      facilityIds: [inScopeFacId],
    };
  });

  it("serves executiveDashboard globally and per-facility while enforcing scope and strict query validation", async () => {
    const adminCtx = makeCtx(adminActor);
    const snap = await executiveDashboard(adminCtx, {
      horizonDays: 14,
      criticality: "ALL",
    });

    expect(snap.kpis.totalFacilities).toBeGreaterThanOrEqual(10);
    expect(snap.stockoutTrend).toHaveLength(14);
    expect(snap.expiryDistribution.length).toBeGreaterThan(0);

    const critFiltered = await executiveDashboard(adminCtx, {
      facilityId: inScopeFacId,
      horizonDays: 7,
      criticality: "CRITICAL",
    });
    expect(critFiltered.kpis.totalFacilities).toBe(1);
    expect(critFiltered.stockoutTrend).toHaveLength(7);

    await expect(
      executiveDashboard(makeCtx(scopedAuditorActor), {
        facilityId: outOfScopeFacId,
        horizonDays: 14,
        criticality: "ALL",
      }),
    ).rejects.toMatchObject({ status: 403 });

    await expect(
      executiveDashboard(adminCtx, {
        horizonDays: 99,
        criticality: "ALL",
      }),
    ).rejects.toThrow();
  });

  it("computes procurement recommendations, single detail lookup, and enforces role checks on generate", async () => {
    const adminCtx = makeCtx(adminActor);
    const list = await listProcurementRecommendations(adminCtx, {});
    expect(list.currency).toBe("INR");
    expect(list.recommendations.length).toBeGreaterThan(0);

    const first = list.recommendations[0];
    sampleMedicineId = first.medicine.id;
    const single = await getProcurementRecommendationById(adminCtx, first.id);
    expect(single.id).toBe(first.id);

    await expect(
      getProcurementRecommendationById(adminCtx, randomUUID()),
    ).rejects.toMatchObject({ status: 404 });

    await expect(
      listProcurementRecommendations(makeCtx(scopedAuditorActor), {
        facilityId: outOfScopeFacId,
      }),
    ).rejects.toMatchObject({ status: 403 });

    await expect(
      generateProcurementRecommendationsService(makeCtx(scopedAuditorActor), {
        facilityId: inScopeFacId,
      }),
    ).rejects.toMatchObject({ status: 403 });

    const generated = await generateProcurementRecommendationsService(
      makeCtx(procurementActor),
      {
        facilityId: inScopeFacId,
        medicineIds: [first.medicine.id],
      },
    );
    expect(generated.currency).toBe("INR");
    expect(generated.recommendations.length).toBeGreaterThanOrEqual(0);
  });

  it("provides logisticsNetwork corridors, logisticsEstimate validation, and redistribution explanations", async () => {
    const adminCtx = makeCtx(adminActor);
    const net = await logisticsNetwork(adminCtx);
    expect(net.facilities.length).toBe(facilities.length);
    expect(net.shortages.length).toBeGreaterThan(0);

    const shortage = net.shortages[0];
    sampleRecId = shortage.recommendation.id;
    const donorId = shortage.candidates[0]?.candidate.donorFacility.id;
    const recipientId = shortage.recommendation.recipientFacilityId;
    const medicineId = shortage.medicine.id;

    if (donorId) {
      const routeOnly = await logisticsEstimate(
        adminCtx,
        {
          originFacilityId: donorId,
          destinationFacilityId: recipientId,
        },
        "route",
      );
      expect(routeOnly).toHaveProperty("straightLineDistanceKm");

      const transportOnly = await logisticsEstimate(
        adminCtx,
        {
          originFacilityId: donorId,
          destinationFacilityId: recipientId,
          medicineId,
        },
        "transport",
      );
      expect(transportOnly).toHaveProperty("totalEtaMinutes");

      const costOnly = await logisticsEstimate(
        adminCtx,
        {
          originFacilityId: donorId,
          destinationFacilityId: recipientId,
          medicineId,
        },
        "cost",
      );
      expect(costOnly).toHaveProperty("totalCostMinor");
    }

    await expect(
      logisticsEstimate(
        makeCtx(scopedAuditorActor),
        {
          originFacilityId: inScopeFacId,
          destinationFacilityId: outOfScopeFacId,
        },
        "transport",
      ),
    ).rejects.toMatchObject({ status: 403 });

    await expect(
      logisticsEstimate(
        makeCtx(scopedAuditorActor),
        {
          originFacilityId: facilities[facilities.length - 2].id,
          destinationFacilityId: outOfScopeFacId,
        },
        "route",
      ),
    ).rejects.toMatchObject({ status: 403 });

    await expect(
      logisticsEstimate(
        makeCtx(scopedAuditorActor),
        {
          originFacilityId: inScopeFacId,
          destinationFacilityId: outOfScopeFacId,
          departureAt: "2026-12-08T00:00:00.000Z",
        },
        "route",
      ),
    ).rejects.toMatchObject({ status: 422 });

    await expect(
      logisticsEstimate(
        adminCtx,
        {
          originFacilityId: outOfScopeFacId,
          destinationFacilityId: inScopeFacId,
          departureAt: "2026-12-08T00:00:00.000Z",
        },
        "route",
      ),
    ).rejects.toMatchObject({ status: 422 });

    await expect(
      logisticsEstimate(
        adminCtx,
        {
          originFacilityId: outOfScopeFacId,
          destinationFacilityId: inScopeFacId,
        },
        "cost",
      ),
    ).rejects.toMatchObject({ status: 422 });

    if (sampleRecId) {
      const recExp = await generateDecisionExplanation(adminCtx, {
        recommendationId: sampleRecId,
        mode: "DETERMINISTIC_ONLY",
      });
      expect(recExp.provider).toBe("DETERMINISTIC_TEMPLATE");
      expect(recExp.headline.length).toBeGreaterThan(0);
    }

    if (sampleTransferId) {
      const trfExp = await generateDecisionExplanation(adminCtx, {
        transferId: sampleTransferId,
        mode: "DETERMINISTIC_ONLY",
      });
      expect(trfExp.provider).toBe("DETERMINISTIC_TEMPLATE");
      expect(trfExp.summary.length).toBeGreaterThan(0);
    }

    await expect(
      generateDecisionExplanation(adminCtx, {
        recommendationId: sampleRecId,
        transferId: sampleTransferId,
      }),
    ).rejects.toThrow();
  });

  it("executes intelligence-views and non-mutating simulations with strict 403/404 enforcement", async () => {
    const adminCtx = makeCtx(adminActor);
    const [stockoutView, expiryView, emergencyView] = await Promise.all([
      listStockoutIntelligence(adminCtx, {}),
      listExpiryIntelligence(adminCtx, {}),
      listEmergencyIntelligence(adminCtx, {}),
    ]);
    expect(stockoutView.data.length).toBeGreaterThan(0);
    expect(expiryView.batches.length).toBeGreaterThan(0);
    expect(emergencyView.alerts.length).toBeGreaterThan(0);

    const firstPair = stockoutView.data[0];
    const detail = await stockoutIntelligenceDetail(
      adminCtx,
      firstPair.facility.id,
      firstPair.medicine.id,
    );
    expect(detail.facility.id).toBe(firstPair.facility.id);

    await expect(
      stockoutIntelligenceDetail(
        adminCtx,
        firstPair.facility.id,
        sampleMedicineId ? randomUUID() : randomUUID(),
      ),
    ).rejects.toMatchObject({ status: 404 });

    const beforeBatches = await db!.medicineBatch.findMany({
      orderBy: { id: "asc" },
      select: { id: true, physicalQuantity: true, reservedQuantity: true },
    });

    const sim = await executeSimulation(adminCtx, {
      name: "Extended Service Integration Surge Test",
      facilityId: inScopeFacId,
      scenarios: [{ type: "DEMAND_INCREASE", multiplier: 1.5 }],
    });
    expect(sim.name).toContain("Surge");

    const listed = await listSimulations(adminCtx);
    expect(listed.some((r) => r.id === sim.id)).toBe(true);
    const loadedSim = await getSimulationById(adminCtx, sim.id);
    expect(loadedSim.id).toBe(sim.id);

    await expect(
      getSimulationById(adminCtx, randomUUID()),
    ).rejects.toMatchObject({ status: 404 });

    await expect(
      executeSimulation(makeCtx(scopedAuditorActor), {
        name: "Unauthorized scope",
        facilityId: outOfScopeFacId,
        scenarios: [{ type: "DEMAND_INCREASE", multiplier: 1.2 }],
      }),
    ).rejects.toMatchObject({ status: 403 });

    const afterBatches = await db!.medicineBatch.findMany({
      orderBy: { id: "asc" },
      select: { id: true, physicalQuantity: true, reservedQuantity: true },
    });
    expect(afterBatches).toEqual(beforeBatches);
  });

  it("loads facility SSR helpers safely against PostgreSQL while enforcing actor scope", async () => {
    const active = await loadActiveFacilitiesSafe();
    expect(active).toBeDefined();
    expect(active!.length).toBe(facilities.length);

    const adminHealth = await loadDirectoryHealthSafe(adminActor);
    expect(adminHealth).not.toBeNull();
    expect(adminHealth!.byFacilityId[inScopeFacId]).toBeDefined();

    const scopedHealth = await loadDirectoryHealthSafe(scopedAuditorActor);
    expect(scopedHealth).not.toBeNull();
    expect(scopedHealth!.byFacilityId[inScopeFacId]).toBeDefined();
    expect(scopedHealth!.byFacilityId[outOfScopeFacId]).toBeUndefined();

    const detail = await loadFacilityDetailSafe(adminActor, "DEMO-A");
    expect(detail).not.toBeNull();
    expect(detail!.summary.facility.id).toBe(inScopeFacId);
    expect(detail!.stockSummary.length).toBeGreaterThan(0);

    const deniedDetail = await loadFacilityDetailSafe(
      scopedAuditorActor,
      outOfScopeFacId,
    );
    expect(deniedDetail).toBeNull();
  });
});
