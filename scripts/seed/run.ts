import "dotenv/config";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";
import { hashPassword } from "../../src/server/auth/password";
import { seedConfiguration } from "../seed-guard";
import { buildSyntheticDataset } from "./dataset";
import {
  ADDITIVE_SEED_VERSION,
  FOUNDATION_SEED_VERSION,
  SEED_VERSION,
  isoDate,
} from "./ids";

export const SEED_CREATE_CHUNK_SIZE = 2000;

async function createManyChunked<T>(
  rows: readonly T[],
  insert: (batch: T[]) => Promise<unknown>,
): Promise<void> {
  for (let offset = 0; offset < rows.length; offset += SEED_CREATE_CHUNK_SIZE) {
    await insert(rows.slice(offset, offset + SEED_CREATE_CHUNK_SIZE));
  }
}

export type SeedRunResult = {
  status: "APPLIED" | "APPLIED_ADDITIVE" | "ALREADY_APPLIED";
  counts: Record<string, number>;
};

function remapId(map: Map<string, string>, id: string): string {
  return map.get(id) ?? id;
}

function remapNullableId(
  map: Map<string, string>,
  id: string | null,
): string | null {
  return id === null ? null : (map.get(id) ?? id);
}

export async function seedSyntheticDataset(
  db: PrismaClient,
  options: { scenarioAsOf: string; password: string },
): Promise<SeedRunResult> {
  const passwordHash = await hashPassword(options.password);
  const dataset = buildSyntheticDataset({
    scenarioAsOf: options.scenarioAsOf,
    passwordHash,
  });
  const asOf = new Date(dataset.scenarioAsOf);
  const requestHash = `${SEED_VERSION}:${dataset.scenarioAsOf}`;
  const additiveRequestHash = `${ADDITIVE_SEED_VERSION}:${dataset.scenarioAsOf}`;
  const foundationRequestHash = `foundation-v1:${dataset.scenarioAsOf}`;

  return db.$transaction(
    async (tx): Promise<SeedRunResult> => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(18284601)`;

      const previous = await tx.idempotencyRecord.findUnique({
        where: { key: SEED_VERSION },
      });
      if (previous) {
        if (
          previous.action !== "DEMO_SEED" ||
          previous.requestHash !== requestHash
        ) {
          throw new Error(
            "Seed marker conflicts with requested configuration; existing data preserved.",
          );
        }
        return {
          status: "ALREADY_APPLIED",
          counts: {
            facilities: await tx.facility.count(),
            medicines: await tx.medicine.count(),
            batches: await tx.medicineBatch.count(),
            consumptionRecords: await tx.consumptionRecord.count(),
          },
        };
      }

      const previousAdditive = await tx.idempotencyRecord.findUnique({
        where: { key: ADDITIVE_SEED_VERSION },
      });
      if (previousAdditive) {
        if (
          previousAdditive.action !== "DEMO_SEED_ADDITIVE" ||
          previousAdditive.requestHash !== additiveRequestHash
        ) {
          throw new Error(
            "Additive seed marker conflicts with requested configuration; existing data preserved.",
          );
        }
        return {
          status: "ALREADY_APPLIED",
          counts: {
            facilities: await tx.facility.count(),
            medicines: await tx.medicine.count(),
            batches: await tx.medicineBatch.count(),
            consumptionRecords: await tx.consumptionRecord.count(),
          },
        };
      }

      const foundationMarker = await tx.idempotencyRecord.findUnique({
        where: { key: FOUNDATION_SEED_VERSION },
      });

      if (!foundationMarker) {
        if (
          (await tx.user.count()) > 0 ||
          (await tx.facility.count()) > 0 ||
          (await tx.medicine.count()) > 0
        ) {
          throw new Error(
            "Seed requires an empty database; existing data was preserved.",
          );
        }

        const actor = dataset.users[0];
        await tx.role.createMany({ data: dataset.roles });
        await tx.facility.createMany({ data: dataset.facilities });
        await tx.user.createMany({ data: dataset.users });
        await tx.userRole.createMany({ data: dataset.userRoles });
        await tx.facilityMembership.createMany({
          data: dataset.facilityMemberships,
        });

        await tx.idempotencyRecord.create({
          data: {
            key: SEED_VERSION,
            action: "DEMO_SEED",
            entityType: "User",
            entityId: actor.id,
            requestHash,
            createdAt: asOf,
          },
        });

        await tx.medicine.createMany({ data: dataset.medicines });
        await tx.supplier.createMany({ data: dataset.suppliers });
        await tx.supplierMedicine.createMany({ data: dataset.supplierMedicines });
        await tx.transportPricingProfile.createMany({
          data: dataset.transportPricingProfiles,
        });
        await tx.routeCache.createMany({ data: dataset.routeCache });
        await tx.stockPolicy.createMany({ data: dataset.stockPolicies });
        await tx.medicineBatch.createMany({ data: dataset.medicineBatches });
        // Bound per-query parameters under PostgreSQL/Prisma limits while preserving a single atomic transaction.
        await createManyChunked(dataset.consumptionRecords, (data) =>
          tx.consumptionRecord.createMany({ data }),
        );
        await tx.purchaseOrder.createMany({ data: dataset.purchaseOrders });
        await tx.purchaseOrderLine.createMany({
          data: dataset.purchaseOrderLines,
        });
        await tx.recommendation.createMany({ data: dataset.recommendations });
        await tx.recommendationCandidate.createMany({
          data: dataset.recommendationCandidates,
        });
        await tx.transfer.createMany({ data: dataset.transfers });
        await tx.transferLineBatch.createMany({
          data: dataset.transferLineBatches,
        });
        await tx.transferEvent.createMany({ data: dataset.transferEvents });
        await createManyChunked(dataset.inventoryLedgerEntries, (data) =>
          tx.inventoryLedgerEntry.createMany({ data }),
        );
        await tx.simulationRun.createMany({ data: dataset.simulationRuns });
        await tx.decisionExplanation.createMany({
          data: dataset.decisionExplanations,
        });
        await tx.auditEvent.createMany({ data: dataset.auditEvents });

        return {
          status: "APPLIED",
          counts: {
            facilities: dataset.facilities.length,
            medicines: dataset.medicines.length,
            batches: dataset.medicineBatches.length,
            consumptionRecords: dataset.consumptionRecords.length,
            ledgerEntries: dataset.inventoryLedgerEntries.length,
            purchaseOrders: dataset.purchaseOrders.length,
            transfers: dataset.transfers.length,
          },
        };
      }

      if (
        foundationMarker.action !== "DEMO_SEED" ||
        foundationMarker.requestHash !== foundationRequestHash
      ) {
        throw new Error(
          "Foundation seed marker conflicts with requested configuration; existing data preserved.",
        );
      }

      // Non-destructive additive transition from Phase 1A foundation seed:
      // preserves all existing users, facilities, batches, and append-only ledger rows.
      const [
        existingRoles,
        existingFacilities,
        existingUsers,
        existingUserRoles,
        existingMemberships,
        existingMedicines,
        existingSuppliers,
        existingSupplierMedicines,
        existingProfiles,
        existingPolicies,
        existingBatches,
        existingConsumption,
      ] = await Promise.all([
        tx.role.findMany({ select: { id: true, code: true } }),
        tx.facility.findMany({ select: { id: true, code: true } }),
        tx.user.findMany({ select: { id: true, email: true } }),
        tx.userRole.findMany({ select: { userId: true, roleId: true } }),
        tx.facilityMembership.findMany({
          select: { userId: true, facilityId: true },
        }),
        tx.medicine.findMany({ select: { id: true, canonicalCode: true } }),
        tx.supplier.findMany({ select: { id: true, code: true } }),
        tx.supplierMedicine.findMany({
          select: { supplierId: true, medicineId: true },
        }),
        tx.transportPricingProfile.findMany({ select: { id: true, name: true } }),
        tx.stockPolicy.findMany({
          select: { facilityId: true, medicineId: true },
        }),
        tx.medicineBatch.findMany({
          select: {
            id: true,
            facilityId: true,
            medicineId: true,
            batchNumber: true,
          },
        }),
        tx.consumptionRecord.findMany({
          select: { facilityId: true, medicineId: true, consumedOn: true },
        }),
      ]);

      const roleByCode = new Map(existingRoles.map((r) => [r.code, r.id]));
      const roleIdMap = new Map<string, string>();
      const newRoles = dataset.roles.filter((r) => {
        const existingId = roleByCode.get(r.code);
        if (existingId) {
          roleIdMap.set(r.id, existingId);
          return false;
        }
        return true;
      });

      const facilityByCode = new Map(
        existingFacilities.map((f) => [f.code, f.id]),
      );
      const facilityIdMap = new Map<string, string>();
      const newFacilities = dataset.facilities.filter((f) => {
        const existingId = facilityByCode.get(f.code);
        if (existingId) {
          facilityIdMap.set(f.id, existingId);
          return false;
        }
        return true;
      });

      const userByEmail = new Map(existingUsers.map((u) => [u.email, u.id]));
      const userIdMap = new Map<string, string>();
      const newUsers = dataset.users.filter((u) => {
        const existingId = userByEmail.get(u.email);
        if (existingId) {
          userIdMap.set(u.id, existingId);
          return false;
        }
        return true;
      });

      const existingUserRoleKeys = new Set(
        existingUserRoles.map((ur) => `${ur.userId}:${ur.roleId}`),
      );
      const newUserRoles = dataset.userRoles
        .map((ur) => ({
          ...ur,
          userId: remapId(userIdMap, ur.userId),
          roleId: remapId(roleIdMap, ur.roleId),
        }))
        .filter((ur) => !existingUserRoleKeys.has(`${ur.userId}:${ur.roleId}`));

      const existingMembershipKeys = new Set(
        existingMemberships.map((m) => `${m.userId}:${m.facilityId}`),
      );
      const newFacilityMemberships = dataset.facilityMemberships
        .map((m) => ({
          ...m,
          userId: remapId(userIdMap, m.userId),
          facilityId: remapId(facilityIdMap, m.facilityId),
        }))
        .filter(
          (m) => !existingMembershipKeys.has(`${m.userId}:${m.facilityId}`),
        );

      const medicineByCode = new Map(
        existingMedicines.map((m) => [m.canonicalCode, m.id]),
      );
      const medicineIdMap = new Map<string, string>();
      const newMedicines = dataset.medicines.filter((m) => {
        const existingId = medicineByCode.get(m.canonicalCode);
        if (existingId) {
          medicineIdMap.set(m.id, existingId);
          return false;
        }
        return true;
      });

      const supplierByCode = new Map(
        existingSuppliers.map((s) => [s.code, s.id]),
      );
      const supplierIdMap = new Map<string, string>();
      const newSuppliers = dataset.suppliers.filter((s) => {
        const existingId = supplierByCode.get(s.code);
        if (existingId) {
          supplierIdMap.set(s.id, existingId);
          return false;
        }
        return true;
      });

      const existingSupplierMedKeys = new Set(
        existingSupplierMedicines.map(
          (sm) => `${sm.supplierId}:${sm.medicineId}`,
        ),
      );
      const newSupplierMedicines = dataset.supplierMedicines
        .map((sm) => ({
          ...sm,
          supplierId: remapId(supplierIdMap, sm.supplierId),
          medicineId: remapId(medicineIdMap, sm.medicineId),
        }))
        .filter(
          (sm) =>
            !existingSupplierMedKeys.has(`${sm.supplierId}:${sm.medicineId}`),
        );

      const existingProfileNames = new Set(existingProfiles.map((p) => p.name));
      const newProfiles = dataset.transportPricingProfiles.filter(
        (p) => !existingProfileNames.has(p.name),
      );

      const newRouteCache = dataset.routeCache.map((r) => ({
        ...r,
        originFacilityId: remapId(facilityIdMap, r.originFacilityId),
        destinationFacilityId: remapId(facilityIdMap, r.destinationFacilityId),
      }));

      const existingPolicyKeys = new Set(
        existingPolicies.map((p) => `${p.facilityId}:${p.medicineId}`),
      );
      const newPolicies = dataset.stockPolicies
        .map((p) => ({
          ...p,
          facilityId: remapId(facilityIdMap, p.facilityId),
          medicineId: remapId(medicineIdMap, p.medicineId),
        }))
        .filter(
          (p) => !existingPolicyKeys.has(`${p.facilityId}:${p.medicineId}`),
        );

      const existingBatchMap = new Map(
        existingBatches.map((b) => [
          `${b.facilityId}:${b.medicineId}:${b.batchNumber}`,
          b.id,
        ]),
      );
      const batchIdMap = new Map<string, string>();
      const newBatches = dataset.medicineBatches
        .map((b) => ({
          ...b,
          facilityId: remapId(facilityIdMap, b.facilityId),
          medicineId: remapId(medicineIdMap, b.medicineId),
        }))
        .filter((b) => {
          const existingId = existingBatchMap.get(
            `${b.facilityId}:${b.medicineId}:${b.batchNumber}`,
          );
          if (existingId) {
            batchIdMap.set(b.id, existingId);
            return false;
          }
          return true;
        });

      const newBatchIds = new Set(newBatches.map((b) => b.id));
      const newLedgerEntries = dataset.inventoryLedgerEntries
        .map((e) => ({
          ...e,
          facilityId: remapId(facilityIdMap, e.facilityId),
          medicineId: remapId(medicineIdMap, e.medicineId),
          batchId: remapId(batchIdMap, e.batchId),
          actorUserId: remapId(userIdMap, e.actorUserId),
        }))
        .filter((e) => newBatchIds.has(e.batchId));

      const existingConsumptionKeys = new Set(
        existingConsumption.map(
          (c) => `${c.facilityId}:${c.medicineId}:${isoDate(c.consumedOn)}`,
        ),
      );
      const newConsumptionRecords = dataset.consumptionRecords
        .map((c) => ({
          ...c,
          facilityId: remapId(facilityIdMap, c.facilityId),
          medicineId: remapId(medicineIdMap, c.medicineId),
        }))
        .filter(
          (c) =>
            !existingConsumptionKeys.has(
              `${c.facilityId}:${c.medicineId}:${isoDate(c.consumedOn)}`,
            ),
        );

      const newPurchaseOrders = dataset.purchaseOrders.map((po) => ({
        ...po,
        facilityId: remapId(facilityIdMap, po.facilityId),
        supplierId: remapId(supplierIdMap, po.supplierId),
        createdById: remapId(userIdMap, po.createdById),
        approvedById: remapNullableId(userIdMap, po.approvedById),
      }));

      const newPurchaseOrderLines = dataset.purchaseOrderLines.map((line) => ({
        ...line,
        medicineId: remapId(medicineIdMap, line.medicineId),
      }));

      const newRecommendations = dataset.recommendations.map((rec) => ({
        ...rec,
        facilityId: remapId(facilityIdMap, rec.facilityId),
        medicineId: remapId(medicineIdMap, rec.medicineId),
      }));

      const newRecommendationCandidates = dataset.recommendationCandidates.map(
        (cand) => ({
          ...cand,
          donorFacilityId: remapId(facilityIdMap, cand.donorFacilityId),
        }),
      );

      const newTransfers = dataset.transfers.map((trf) => ({
        ...trf,
        donorFacilityId: remapId(facilityIdMap, trf.donorFacilityId),
        recipientFacilityId: remapId(facilityIdMap, trf.recipientFacilityId),
        medicineId: remapId(medicineIdMap, trf.medicineId),
        requestedById: remapId(userIdMap, trf.requestedById),
        approvedById: remapNullableId(userIdMap, trf.approvedById),
        dispatchedById: remapNullableId(userIdMap, trf.dispatchedById),
        receivedById: remapNullableId(userIdMap, trf.receivedById),
      }));

      const newTransferLineBatches = dataset.transferLineBatches.map((tlb) => ({
        ...tlb,
        donorBatchId: remapId(batchIdMap, tlb.donorBatchId),
        recipientBatchId: remapNullableId(batchIdMap, tlb.recipientBatchId),
      }));

      const newTransferEvents = dataset.transferEvents.map((ev) => ({
        ...ev,
        actorUserId: remapId(userIdMap, ev.actorUserId),
      }));

      const newSimulationRuns = dataset.simulationRuns.map((sim) => ({
        ...sim,
        createdById: remapId(userIdMap, sim.createdById),
      }));

      const newAuditEvents = dataset.auditEvents.map((ev) => ({
        ...ev,
        actorUserId: remapNullableId(userIdMap, ev.actorUserId),
        facilityId: remapNullableId(facilityIdMap, ev.facilityId),
      }));

      if (newRoles.length) await tx.role.createMany({ data: newRoles });
      if (newFacilities.length)
        await tx.facility.createMany({ data: newFacilities });
      if (newUsers.length) await tx.user.createMany({ data: newUsers });
      if (newUserRoles.length)
        await tx.userRole.createMany({ data: newUserRoles });
      if (newFacilityMemberships.length)
        await tx.facilityMembership.createMany({
          data: newFacilityMemberships,
        });
      if (newMedicines.length)
        await tx.medicine.createMany({ data: newMedicines });
      if (newSuppliers.length)
        await tx.supplier.createMany({ data: newSuppliers });
      if (newSupplierMedicines.length)
        await tx.supplierMedicine.createMany({ data: newSupplierMedicines });
      if (newProfiles.length)
        await tx.transportPricingProfile.createMany({ data: newProfiles });
      if (newRouteCache.length)
        await tx.routeCache.createMany({ data: newRouteCache });
      if (newPolicies.length)
        await tx.stockPolicy.createMany({ data: newPolicies });
      if (newBatches.length)
        await tx.medicineBatch.createMany({ data: newBatches });
      await createManyChunked(newConsumptionRecords, (data) =>
        tx.consumptionRecord.createMany({ data }),
      );
      if (newPurchaseOrders.length)
        await tx.purchaseOrder.createMany({ data: newPurchaseOrders });
      if (newPurchaseOrderLines.length)
        await tx.purchaseOrderLine.createMany({ data: newPurchaseOrderLines });
      if (newRecommendations.length)
        await tx.recommendation.createMany({ data: newRecommendations });
      if (newRecommendationCandidates.length)
        await tx.recommendationCandidate.createMany({
          data: newRecommendationCandidates,
        });
      if (newTransfers.length)
        await tx.transfer.createMany({ data: newTransfers });
      if (newTransferLineBatches.length)
        await tx.transferLineBatch.createMany({
          data: newTransferLineBatches,
        });
      if (newTransferEvents.length)
        await tx.transferEvent.createMany({ data: newTransferEvents });
      await createManyChunked(newLedgerEntries, (data) =>
        tx.inventoryLedgerEntry.createMany({ data }),
      );
      if (newSimulationRuns.length)
        await tx.simulationRun.createMany({ data: newSimulationRuns });
      if (dataset.decisionExplanations.length)
        await tx.decisionExplanation.createMany({
          data: dataset.decisionExplanations,
        });
      if (newAuditEvents.length)
        await tx.auditEvent.createMany({ data: newAuditEvents });

      const actor = dataset.users[0];
      await tx.idempotencyRecord.create({
        data: {
          key: ADDITIVE_SEED_VERSION,
          action: "DEMO_SEED_ADDITIVE",
          entityType: "User",
          entityId: remapId(userIdMap, actor.id),
          requestHash: additiveRequestHash,
          createdAt: asOf,
        },
      });

      return {
        status: "APPLIED_ADDITIVE",
        counts: {
          facilities: await tx.facility.count(),
          medicines: await tx.medicine.count(),
          batches: await tx.medicineBatch.count(),
          consumptionRecords: await tx.consumptionRecord.count(),
          ledgerEntries: await tx.inventoryLedgerEntry.count(),
          purchaseOrders: await tx.purchaseOrder.count(),
          transfers: await tx.transfer.count(),
        },
      };
    },
    { timeout: 60000, maxWait: 10000 },
  );
}

async function main() {
  const config = seedConfiguration(process.env);
  const db = new PrismaClient({
    adapter: new PrismaPg({
      connectionString: config.DATABASE_URL,
      connectionTimeoutMillis: 10000,
    }),
    log: [],
  });
  try {
    const result = await seedSyntheticDataset(db, {
      scenarioAsOf: config.SCENARIO_AS_OF,
      password: config.DEMO_SEED_PASSWORD,
    });
    if (result.status === "ALREADY_APPLIED") {
      console.log("Synthetic seed already applied; existing data preserved.");
    } else {
      console.log(
        `Synthetic seed completed (${result.status}: ${result.counts.facilities} facilities, ${result.counts.medicines} medicines, ${result.counts.batches} batches, ${result.counts.consumptionRecords} consumption records). Passwords and connection details are never printed.`,
      );
    }
  } finally {
    await db.$disconnect();
  }
}

const isEntrypoint =
  typeof process !== "undefined" &&
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isEntrypoint) {
  main().catch(() => {
    console.error(
      "Synthetic seed failed. Check documented seed prerequisites and database availability. No credentials were logged.",
    );
    process.exitCode = 1;
  });
}
