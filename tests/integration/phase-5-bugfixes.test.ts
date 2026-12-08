import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import type { RoleCode } from "@/contracts/auth";
import { fixedClock } from "@/server/clock";
import type { ServiceContext } from "@/server/services/context";
import {
  createTransfer,
  getTransfer,
  transitionTransfer,
} from "@/server/services/transfers";
import { executeSimulation } from "@/server/services/simulations";
import { loadRedistribution } from "@/server/services/redistribution";

const baseUrl = process.env.TEST_AUTH_BASE_URL;
const connection = process.env.TEST_DATABASE_URL;
const schema = connection
  ? new URL(connection).searchParams.get("schema")
  : null;

if (connection && !schema?.startsWith("medibridge_test_")) {
  throw new Error(
    "Phase 5 bugfix integration tests require the disposable test schema.",
  );
}
if (baseUrl && !["localhost", "127.0.0.1"].includes(new URL(baseUrl).hostname)) {
  throw new Error(
    "Phase 5 bugfix HTTP integration tests require a local application.",
  );
}

const db = connection
  ? new PrismaClient({
      adapter: new PrismaPg(
        { connectionString: connection, max: 8 },
        { schema: schema! },
      ),
    })
  : null;

afterAll(async () => {
  if (db) {
    await db.facility.updateMany({
      where: { code: { startsWith: "P5-" } },
      data: { status: "INACTIVE" },
    });
    await db.$disconnect();
  }
});

const AS_OF = process.env.SCENARIO_AS_OF || "2026-12-06T00:00:00.000Z";
const key = () => randomUUID();
const op = () => ({
  idempotencyKey: key(),
  reason: "Phase 5 bugfix regression verification",
});

async function authenticatedClient(username: string) {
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
      const i = pair.indexOf("=");
      cookies.set(pair.slice(0, i), pair.slice(i + 1));
    }
    return response;
  };
  const { csrfToken } = await (await request("/api/auth/csrf")).json();
  const loginRes = await request(
    "/api/auth/callback/credentials",
    {
      email: `${username}@demo.medibridge.invalid`,
      password: process.env.DEMO_SEED_PASSWORD!,
      csrfToken,
      json: "true",
      callbackUrl: `${baseUrl}/dashboard`,
    },
    true,
  );
  if (loginRes.status >= 400) {
    throw new Error(`Failed login for ${username}: ${loginRes.status}`);
  }
  return request;
}

async function createIsolatedFixture(options?: {
  storageRequirements?: string[];
  donorStorageCapabilities?: string[];
  recipientStorageCapabilities?: string[];
  batchStorageStatus?: string;
  batchExpiryDate?: string;
  donorQuantity?: number;
  recipientAdu?: number;
  minRemainingShelfLifeDays?: number;
}) {
  const storageRequirements = options?.storageRequirements ?? ["AMBIENT"];
  const donorStorageCapabilities =
    options?.donorStorageCapabilities ?? storageRequirements;
  const recipientStorageCapabilities =
    options?.recipientStorageCapabilities ?? storageRequirements;
  const batchStorageStatus =
    options?.batchStorageStatus ??
    (storageRequirements.includes("COLD_CHAIN") ? "COLD_CHAIN" : "AMBIENT");
  const batchExpiryDate = options?.batchExpiryDate ?? "2027-06-01";
  const donorQuantity = options?.donorQuantity ?? 80;
  const recipientAdu = options?.recipientAdu ?? 1;
  const minRemainingShelfLifeDays = options?.minRemainingShelfLifeDays ?? 3;

  const data = await db!.$transaction(
    async (tx) => {
      const users = await Promise.all(
        ["requester", "approver", "auditor"].map((name) =>
          tx.user.create({
            data: {
              name: `Phase5 ${name}`,
              email: `${name}-${key()}@test.invalid`,
              passwordHash: "not-a-login",
            },
          }),
        ),
      );
      const [donor, recipient] = await Promise.all(
        [
          {
            name: "donor",
            lat: 19.0,
            caps: donorStorageCapabilities,
          },
          {
            name: "recipient",
            lat: 19.02,
            caps: recipientStorageCapabilities,
          },
        ].map((f) =>
          tx.facility.create({
            data: {
              code: `P5-${f.name}-${key().slice(0, 6)}`,
              name: `Synthetic Phase5 ${f.name}`,
              type: "HOSPITAL",
              timezone: "Asia/Kolkata",
              latitude: f.lat,
              longitude: 73.0,
              storageCapabilities: f.caps,
            },
          }),
        ),
      );
      const medicine = await tx.medicine.create({
        data: {
          canonicalCode: `P5-MED-${key().slice(0, 8)}`,
          genericName: `Synthetic Phase5 Generic ${key().slice(0, 6)}`,
          displayName: "Synthetic Phase5 Medicine",
          strength: "10mg",
          dosageForm: "VIAL",
          unitOfMeasure: "VIAL",
          category: "TEST",
          configuredCriticality: "CRITICAL",
          storageRequirements,
        },
      });
      for (const [fac, safetyStock] of [
        [donor, 10],
        [recipient, 120],
      ] as const) {
        await tx.stockPolicy.create({
          data: {
            facilityId: fac.id,
            medicineId: medicine.id,
            safetyStockQuantity: safetyStock,
            reviewPeriodDays: 7,
            forecastHorizonDays: 30,
            donorReviewPeriodDays: 7,
            minRemainingShelfLifeDays,
            deliverySafetyBufferMinutes: 0,
            serviceDependencyScore: 0.8,
          },
        });
        await tx.consumptionRecord.createMany({
          data: Array.from({ length: 30 }, (_, day) => ({
            facilityId: fac.id,
            medicineId: medicine.id,
            consumedOn: new Date(Date.parse(AS_OF) - (day + 1) * 86400000),
            quantity: fac.id === recipient.id ? recipientAdu : 1,
            source: "SYNTHETIC_TEST",
            createdAt: new Date(AS_OF),
          })),
        });
      }
      await tx.routeCache.create({
        data: {
          originFacilityId: donor.id,
          destinationFacilityId: recipient.id,
          provider: "SIMULATED",
          distanceMeters: 6000,
          durationSeconds: 600,
          retrievedAt: new Date(AS_OF),
          expiresAt: new Date("2027-06-01T00:00:00.000Z"),
        },
      });
      const batch = await tx.medicineBatch.create({
        data: {
          facilityId: donor.id,
          medicineId: medicine.id,
          batchNumber: `P5-BATCH-${key().slice(0, 6)}`,
          expiryDate: new Date(`${batchExpiryDate}T00:00:00.000Z`),
          receivedAt: new Date(Date.parse(AS_OF) - 2 * 86400000),
          qualityStatus: "RELEASED",
          storageStatus: batchStorageStatus,
          physicalQuantity: donorQuantity,
          reservedQuantity: 0,
          quarantinedQuantity: 0,
          expiredQuantity: 0,
        },
      });
      await tx.inventoryLedgerEntry.create({
        data: {
          eventType: "RECEIPT",
          physicalDelta: donorQuantity,
          reservedDelta: 0,
          quarantinedDelta: 0,
          expiredDelta: 0,
          referenceType: "PHASE5_TEST",
          referenceId: medicine.id,
          reason: "Synthetic fixture receipt",
          idempotencyKey: `fixture-receipt-${key()}`,
          facilityId: donor.id,
          medicineId: medicine.id,
          batchId: batch.id,
          actorUserId: users[0].id,
          createdAt: new Date(AS_OF),
        },
      });
      return {
        donor,
        recipient,
        medicine,
        batch,
        requester: users[0],
        approver: users[1],
        auditor: users[2],
      };
    },
    { timeout: 30000, maxWait: 10000 },
  );

  const context = (
    roles: RoleCode[],
    actorId: string,
    facilityIds: string[],
    at = AS_OF,
  ): ServiceContext => ({
    db: db!,
    actor: { id: actorId, roles, facilityIds },
    clock: fixedClock(at),
    requestId: key(),
  });

  return {
    ...data,
    context,
    requesterCtx: context(["INVENTORY_OFFICER"], data.requester.id, [
      data.donor.id,
      data.recipient.id,
    ]),
    managerCtx: context(["FACILITY_MANAGER"], data.approver.id, [
      data.donor.id,
      data.recipient.id,
    ]),
    receiverCtx: context(["INVENTORY_OFFICER"], data.requester.id, [
      data.recipient.id,
    ]),
  };
}

describe.skipIf(!db)("Phase 5 DB-backed bugfix regression suite", () => {
  it("Defect 1: enforces requiredBy, arrival deadline, batch expiry, min remaining shelf life, and recipient ADU cap on extend-reservation", async () => {
    // Batch expires 2026-12-14, recipient ADU = 2/day, minRemainingShelfLifeDays = 3.
    // Travel + handling = 190m (~3h10m). Allocate 12 units:
    // - At 2026-12-09T00:00Z arrival (~08:40 IST on 2026-12-09): remaining inclusive = 14 - 9 + 1 = 6 days -> maxUnits = floor(6*2) = 12 (VALID)
    // - At 2026-12-10T00:00Z arrival (~08:40 IST on 2026-12-10): remaining inclusive = 14 - 10 + 1 = 5 days -> maxUnits = floor(5*2) = 10 < 12 (REJECTED)
    const f = await createIsolatedFixture({
      batchExpiryDate: "2026-12-14",
      donorQuantity: 60,
      recipientAdu: 2,
      minRemainingShelfLifeDays: 3,
    });
    const requiredBy = "2026-12-12T00:00:00.000Z";
    const created = await createTransfer(f.requesterCtx, {
      donorFacilityId: f.donor.id,
      recipientFacilityId: f.recipient.id,
      medicineId: f.medicine.id,
      proposedQuantity: 12,
      requiredBy,
      ...op(),
    });
    await transitionTransfer(f.requesterCtx, created.id, "submit", op());
    const reserved = await transitionTransfer(
      f.managerCtx,
      created.id,
      "approve",
      {
        approvedQuantity: 12,
        ...op(),
      },
    );
    const managerAtExpiry = f.context(
      ["FACILITY_MANAGER"],
      f.approver.id,
      [f.donor.id],
      reserved.reservationExpiresAt!,
    );

    // 1. Cannot exceed requiredBy
    await expect(
      transitionTransfer(managerAtExpiry, reserved.id, "extend-reservation", {
        ...op(),
        reservationExpiresAt: "2026-12-12T01:00:00.000Z",
      }),
    ).rejects.toMatchObject({
      status: 422,
      code: "DELIVERY_DEADLINE_MISSED",
    });

    // 2. Cannot extend close enough to requiredBy that projected arrival exceeds requiredBy
    await expect(
      transitionTransfer(managerAtExpiry, reserved.id, "extend-reservation", {
        ...op(),
        reservationExpiresAt: "2026-12-11T23:30:00.000Z",
      }),
    ).rejects.toMatchObject({
      status: 422,
      code: "DELIVERY_DEADLINE_MISSED",
    });

    // 3. Cannot violate recipient ADU shelf-life consumption limit (remaining 5d * 2 ADU = 10 < 12)
    await expect(
      transitionTransfer(managerAtExpiry, reserved.id, "extend-reservation", {
        ...op(),
        reservationExpiresAt: "2026-12-10T00:00:00.000Z",
      }),
    ).rejects.toMatchObject({
      status: 422,
      code: "BATCH_INELIGIBLE",
    });

    // Confirm failed attempts left DB transfer state & events intact
    const unchanged = await getTransfer(f.managerCtx, reserved.id);
    expect(unchanged.reservationExpiresAt).toBe(reserved.reservationExpiresAt);
    expect(unchanged.events).toHaveLength(reserved.events.length);

    // 4. Valid extension within ADU, shelf-life & deadline bounds succeeds
    const valid = await transitionTransfer(
      managerAtExpiry,
      reserved.id,
      "extend-reservation",
      {
        ...op(),
        reservationExpiresAt: "2026-12-09T00:00:00.000Z",
      },
    );
    expect(valid.status).toBe("RESERVED");
    expect(valid.reservationExpiresAt).toBe("2026-12-09T00:00:00.000Z");

    // 5. Batch expiry & minRemainingShelfLifeDays checks (high requiredBy, small allocation within ADU)
    const f2 = await createIsolatedFixture({
      batchExpiryDate: "2026-12-14",
      donorQuantity: 60,
      recipientAdu: 10,
      minRemainingShelfLifeDays: 5,
    });
    const t2 = await createTransfer(f2.requesterCtx, {
      donorFacilityId: f2.donor.id,
      recipientFacilityId: f2.recipient.id,
      medicineId: f2.medicine.id,
      proposedQuantity: 5,
      requiredBy: "2026-12-20T00:00:00.000Z",
      ...op(),
    });
    await transitionTransfer(f2.requesterCtx, t2.id, "submit", op());
    const r2 = await transitionTransfer(f2.managerCtx, t2.id, "approve", {
      approvedQuantity: 5,
      ...op(),
    });
    const mgr2 = f2.context(
      ["FACILITY_MANAGER"],
      f2.approver.id,
      [f2.donor.id],
      r2.reservationExpiresAt!,
    );

    // Exceeds reserved batch expiry (2026-12-14)
    await expect(
      transitionTransfer(mgr2, r2.id, "extend-reservation", {
        ...op(),
        reservationExpiresAt: "2026-12-15T00:00:00.000Z",
      }),
    ).rejects.toMatchObject({
      status: 422,
      code: "BATCH_INELIGIBLE",
    });

    // Within batch expiry, but remaining shelf life at 2026-12-11 is 4d < minRemainingShelfLifeDays (5d)
    await expect(
      transitionTransfer(mgr2, r2.id, "extend-reservation", {
        ...op(),
        reservationExpiresAt: "2026-12-11T00:00:00.000Z",
      }),
    ).rejects.toMatchObject({
      status: 422,
      code: "BATCH_INELIGIBLE",
    });
  });

  it("Defect 2: blocks AUDITOR from persisting SimulationRun while allowing multi-role [AUDITOR, FACILITY_MANAGER]", async () => {
    const f = await createIsolatedFixture();
    const beforeCount = await db!.simulationRun.count();

    await expect(
      executeSimulation(
        f.context(["AUDITOR"], f.auditor.id, [f.recipient.id]),
        {
          name: "Unauthorized Auditor Simulation",
          facilityId: f.recipient.id,
          scenarios: [{ type: "DEMAND_INCREASE", multiplier: 1.5 }],
        },
      ),
    ).rejects.toMatchObject({
      status: 403,
      code: "FORBIDDEN",
    });
    expect(await db!.simulationRun.count()).toBe(beforeCount);

    const multiRoleResult = await executeSimulation(
      f.context(["AUDITOR", "FACILITY_MANAGER"], f.approver.id, [
        f.recipient.id,
      ]),
      {
        name: "Authorized Multi-Role Simulation",
        facilityId: f.recipient.id,
        scenarios: [{ type: "DEMAND_INCREASE", multiplier: 1.5 }],
      },
    );
    expect(multiRoleResult.id).toBeTruthy();
    expect(multiRoleResult.metadata.mutatesProductionInventory).toBe(false);
    expect(await db!.simulationRun.count()).toBe(beforeCount + 1);
  });

  it("Defect 3: sets operationsAvailable true for authorized eligible seeded scenarios and false for AUDITOR", async () => {
    const [demoA, synMed02, officerUser, auditorUser] = await Promise.all([
      db!.facility.findUniqueOrThrow({ where: { code: "DEMO-A" } }),
      db!.medicine.findUniqueOrThrow({ where: { canonicalCode: "SYN-MED-02" } }),
      db!.user.findUniqueOrThrow({
        where: { email: "inventory_officer@demo.medibridge.invalid" },
      }),
      db!.user.findUniqueOrThrow({
        where: { email: "auditor@demo.medibridge.invalid" },
      }),
    ]);

    const officerList = await loadRedistribution(
      {
        db: db!,
        actor: {
          id: officerUser.id,
          roles: ["INVENTORY_OFFICER"],
          facilityIds: [demoA.id],
        },
        clock: fixedClock(AS_OF),
        requestId: key(),
      },
      { facilityId: demoA.id, medicineId: synMed02.id },
    );
    expect(officerList.recommendations.length).toBeGreaterThan(0);
    expect(officerList.endpointStatusNote).not.toMatch(/await Phase 4/i);
    expect(officerList.recommendations[0].operationsAvailable).toBe(true);

    const auditorList = await loadRedistribution(
      {
        db: db!,
        actor: {
          id: auditorUser.id,
          roles: ["AUDITOR"],
          facilityIds: [demoA.id],
        },
        clock: fixedClock(AS_OF),
        requestId: key(),
      },
      { facilityId: demoA.id, medicineId: synMed02.id },
    );
    expect(auditorList.recommendations.length).toBeGreaterThan(0);
    expect(auditorList.recommendations[0].operationsAvailable).toBe(false);
  });

  it("Defect 4: accepts canonical AMBIENT and COLD_CHAIN storageStatus across full lifecycle while rejecting unsafe storage mismatches", async () => {
    // 1. Canonical COLD_CHAIN lifecycle (matching seeded MedicineBatch.storageStatus = "COLD_CHAIN")
    const coldFixture = await createIsolatedFixture({
      storageRequirements: ["COLD_CHAIN"],
      batchStorageStatus: "COLD_CHAIN",
    });
    const coldCreated = await createTransfer(coldFixture.requesterCtx, {
      donorFacilityId: coldFixture.donor.id,
      recipientFacilityId: coldFixture.recipient.id,
      medicineId: coldFixture.medicine.id,
      proposedQuantity: 15,
      ...op(),
    });
    await transitionTransfer(
      coldFixture.requesterCtx,
      coldCreated.id,
      "submit",
      op(),
    );
    const coldReserved = await transitionTransfer(
      coldFixture.managerCtx,
      coldCreated.id,
      "approve",
      { approvedQuantity: 15, ...op() },
    );
    const coldDispatched = await transitionTransfer(
      coldFixture.managerCtx,
      coldReserved.id,
      "dispatch",
      op(),
    );
    expect(coldDispatched.status).toBe("DISPATCHED");
    await transitionTransfer(
      coldFixture.managerCtx,
      coldReserved.id,
      "in-transit",
      op(),
    );
    const coldCompleted = await transitionTransfer(
      coldFixture.receiverCtx,
      coldReserved.id,
      "receive",
      {
        ...op(),
        receiptReference: key(),
        verified: true,
        batchReceipts: [
          {
            transferLineBatchId: coldDispatched.lines[0].id,
            goodQuantity: 15,
            damagedQuantity: 0,
          },
        ],
      },
    );
    expect(coldCompleted.status).toBe("COMPLETED");

    // Verify ledger delta reconciliation on cold-chain transfer batches
    const coldDonorBatch = await db!.medicineBatch.findUniqueOrThrow({
      where: { id: coldFixture.batch.id },
    });
    expect(coldDonorBatch.physicalQuantity).toBe(65);
    expect(coldDonorBatch.reservedQuantity).toBe(0);
    const coldRecipientBatch = await db!.medicineBatch.findFirstOrThrow({
      where: {
        facilityId: coldFixture.recipient.id,
        medicineId: coldFixture.medicine.id,
      },
    });
    expect(coldRecipientBatch.physicalQuantity).toBe(15);

    // 2. Canonical AMBIENT lifecycle (matching seeded MedicineBatch.storageStatus = "AMBIENT")
    const ambientFixture = await createIsolatedFixture({
      storageRequirements: ["AMBIENT"],
      batchStorageStatus: "AMBIENT",
    });
    const ambCreated = await createTransfer(ambientFixture.requesterCtx, {
      donorFacilityId: ambientFixture.donor.id,
      recipientFacilityId: ambientFixture.recipient.id,
      medicineId: ambientFixture.medicine.id,
      proposedQuantity: 10,
      ...op(),
    });
    await transitionTransfer(
      ambientFixture.requesterCtx,
      ambCreated.id,
      "submit",
      op(),
    );
    const ambReserved = await transitionTransfer(
      ambientFixture.managerCtx,
      ambCreated.id,
      "approve",
      { approvedQuantity: 10, ...op() },
    );
    const ambDispatched = await transitionTransfer(
      ambientFixture.managerCtx,
      ambReserved.id,
      "dispatch",
      op(),
    );
    await transitionTransfer(
      ambientFixture.managerCtx,
      ambReserved.id,
      "in-transit",
      op(),
    );
    const ambCompleted = await transitionTransfer(
      ambientFixture.receiverCtx,
      ambReserved.id,
      "receive",
      {
        ...op(),
        receiptReference: key(),
        verified: true,
        batchReceipts: [
          {
            transferLineBatchId: ambDispatched.lines[0].id,
            goodQuantity: 10,
            damagedQuantity: 0,
          },
        ],
      },
    );
    expect(ambCompleted.status).toBe("COMPLETED");

    // 3. Safety guard: AMBIENT batch cannot be proposed for a COLD_CHAIN medicine (409 INSUFFICIENT_STOCK)
    const unsafeCreate = await createIsolatedFixture({
      storageRequirements: ["COLD_CHAIN"],
      batchStorageStatus: "AMBIENT",
    });
    await expect(
      createTransfer(unsafeCreate.requesterCtx, {
        donorFacilityId: unsafeCreate.donor.id,
        recipientFacilityId: unsafeCreate.recipient.id,
        medicineId: unsafeCreate.medicine.id,
        proposedQuantity: 10,
        ...op(),
      }),
    ).rejects.toMatchObject({ status: 409, code: "INSUFFICIENT_STOCK" });

    // 4. Safety guard: excursion / ambient degradation after reservation fails dispatch with 422 BATCH_INELIGIBLE
    for (const badStatus of ["AMBIENT", "EXCURSION", "NON_COMPLIANT"]) {
      const unsafeDispatch = await createIsolatedFixture({
        storageRequirements: ["COLD_CHAIN"],
        batchStorageStatus: "COLD_CHAIN",
      });
      const t = await createTransfer(unsafeDispatch.requesterCtx, {
        donorFacilityId: unsafeDispatch.donor.id,
        recipientFacilityId: unsafeDispatch.recipient.id,
        medicineId: unsafeDispatch.medicine.id,
        proposedQuantity: 10,
        ...op(),
      });
      await transitionTransfer(unsafeDispatch.requesterCtx, t.id, "submit", op());
      await transitionTransfer(unsafeDispatch.managerCtx, t.id, "approve", {
        approvedQuantity: 10,
        ...op(),
      });
      await db!.medicineBatch.update({
        where: { id: unsafeDispatch.batch.id },
        data: { storageStatus: badStatus },
      });
      await expect(
        transitionTransfer(unsafeDispatch.managerCtx, t.id, "dispatch", op()),
      ).rejects.toMatchObject({ status: 422, code: "BATCH_INELIGIBLE" });
    }
  });
});

describe.skipIf(!db || !baseUrl)(
  "Phase 5 HTTP & SSR bugfix regression suite",
  () => {
    let demoAId = "";
    let demoDId = "";

    beforeAll(async () => {
      if (!db) return;
      const [demoA, demoD] = await Promise.all([
        db.facility.findUniqueOrThrow({ where: { code: "DEMO-A" } }),
        db.facility.findUniqueOrThrow({ where: { code: "DEMO-D" } }),
      ]);
      demoAId = demoA.id;
      demoDId = demoD.id;
    });

    it("Defect 2 HTTP/SSR: AUDITOR receives 403 on POST /api/v1/simulations and disabled controls on /simulator", async () => {
      const auditor = await authenticatedClient("auditor");
      const admin = await authenticatedClient("platform_admin");

      const beforeCount = await db!.simulationRun.count();
      const postRes = await auditor("/api/v1/simulations", {
        name: "HTTP Auditor Simulation Block Check",
        scenarios: [{ type: "DEMAND_INCREASE", multiplier: 1.5 }],
      });
      expect(postRes.status).toBe(403);
      expect(await db!.simulationRun.count()).toBe(beforeCount);

      const auditorPage = await auditor("/simulator");
      expect(auditorPage.status).toBe(200);
      const auditorHtml = await auditorPage.text();
      expect(auditorHtml).toContain("Read-Only Access");
      expect(auditorHtml).toContain('disabled=""');
      expect(auditorHtml).not.toContain(">Run Simulation<");

      const adminPage = await admin("/simulator");
      expect(adminPage.status).toBe(200);
      const adminHtml = await adminPage.text();
      expect(adminHtml).toContain("Run Simulation");
      expect(adminHtml).not.toContain("Read-Only Access");
    });

    it("Defect 3 HTTP: redistribution recommendations expose active Phase 4 operations for eligible roles", async () => {
      const officer = await authenticatedClient("inventory_officer");
      const auditor = await authenticatedClient("auditor");

      const listRes = await officer("/api/v1/redistribution/recommendations");
      expect(listRes.status).toBe(200);
      const listData = (await listRes.json()).data;
      expect(listData.endpointStatusNote).not.toMatch(/await Phase 4/i);
      const activeRec = listData.recommendations.find(
        (r: { operationsAvailable: boolean }) => r.operationsAvailable,
      );
      expect(activeRec).toBeTruthy();

      const feasibleCandidate = activeRec.recommendation.candidates.find(
        (c: { feasible: boolean; transferableQuantity: number }) =>
          c.feasible && c.transferableQuantity > 0,
      );
      expect(feasibleCandidate).toBeTruthy();

      const revalRes = await officer(
        `/api/v1/redistribution/recommendations/${activeRec.recommendation.id}/revalidate`,
        {
          donorFacilityId: feasibleCandidate.donorFacility.id,
          proposedQuantity: feasibleCandidate.transferableQuantity,
        },
      );
      expect(revalRes.status).toBe(200);
      const revalData = (await revalRes.json()).data;
      expect(revalData.operationsAvailable).toBe(true);

      const auditorRes = await auditor(
        "/api/v1/redistribution/recommendations",
      );
      expect(auditorRes.status).toBe(200);
      const auditorData = (await auditorRes.json()).data;
      expect(
        auditorData.recommendations.every(
          (r: { operationsAvailable: boolean }) => !r.operationsAvailable,
        ),
      ).toBe(true);
    });

    it("Defect 4 HTTP: completes seeded RESERVED transfer TRF-RESERVED-01 (AMBIENT batch) end-to-end", async () => {
      const seededTransfer = await db!.transfer.findUniqueOrThrow({
        where: { code: "TRF-RESERVED-01" },
        include: { transferLineBatch_transfer: true },
      });
      expect(seededTransfer.status).toBe("RESERVED");

      const logisticsRegional = await authenticatedClient("logistics.regional");
      const opsDe = await authenticatedClient("ops.de");

      const dispatched = await logisticsRegional(
        `/api/v1/transfers/${seededTransfer.id}/dispatch`,
        op(),
      );
      expect(dispatched.status).toBe(200);
      expect((await dispatched.json()).data.status).toBe("DISPATCHED");

      const inTransit = await logisticsRegional(
        `/api/v1/transfers/${seededTransfer.id}/in-transit`,
        op(),
      );
      expect(inTransit.status).toBe(200);
      expect((await inTransit.json()).data.status).toBe("IN_TRANSIT");

      const received = await opsDe(
        `/api/v1/transfers/${seededTransfer.id}/receive`,
        {
          ...op(),
          receiptReference: key(),
          verified: true,
          batchReceipts: [
            {
              transferLineBatchId:
                seededTransfer.transferLineBatch_transfer[0].id,
              goodQuantity: seededTransfer.approvedQuantity!,
              damagedQuantity: 0,
            },
          ],
        },
      );
      expect(received.status).toBe(200);
      expect((await received.json()).data.status).toBe("COMPLETED");
    });

    it("Defect 5 HTTP/SSR: /facilities and /facilities/[id] render authoritative metrics in scope and strict scope restriction out of scope", async () => {
      const officer = await authenticatedClient("inventory_officer");

      const dirRes = await officer("/facilities");
      expect(dirRes.status).toBe(200);
      const dirHtml = await dirRes.text();
      expect(dirHtml).toContain("DEMO-A");
      expect(dirHtml).toContain("Scope Restricted");
      expect(dirHtml).not.toContain("742 units");
      expect(dirHtml).not.toContain("214 units");
      expect(dirHtml).not.toContain("196 units");
      expect(dirHtml).not.toContain("34%");
      expect(dirHtml).not.toContain("Mock Preview");

      // Out-of-scope DEMO-D must not match surplus health filter via leaked mock metrics
      const surplusFilterRes = await officer("/facilities?health=SURPLUS");
      expect(surplusFilterRes.status).toBe(200);
      const surplusHtml = await surplusFilterRes.text();
      expect(surplusHtml).not.toContain(`/facilities/${demoDId}`);

      // Out-of-scope detail page omits operational mock values and shows explicit scope restriction
      const outScopeDetailRes = await officer(`/facilities/${demoDId}`);
      expect(outScopeDetailRes.status).toBe(200);
      const outScopeHtml = await outScopeDetailRes.text();
      expect(outScopeHtml).toContain("Scope Restricted");
      expect(outScopeHtml).not.toContain("742 units");
      expect(outScopeHtml).not.toContain("95%");
      expect(outScopeHtml).not.toContain("Mock Preview");

      // In-scope detail page shows authoritative metrics without mock preview strings
      const inScopeDetailRes = await officer(`/facilities/${demoAId}`);
      expect(inScopeDetailRes.status).toBe(200);
      const inScopeHtml = await inScopeDetailRes.text();
      expect(inScopeHtml).toContain("DEMO-A");
      expect(inScopeHtml).not.toContain("Scope Restricted");
      expect(inScopeHtml).not.toContain("34%");
      expect(inScopeHtml).not.toContain("Mock Preview");
    });
  },
);
