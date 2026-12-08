import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
const baseUrl = process.env.TEST_AUTH_BASE_URL;
const connection = process.env.TEST_DATABASE_URL;
const schema = connection
  ? new URL(connection).searchParams.get("schema")
  : null;
if (connection && !schema?.startsWith("medibridge_test_"))
  throw new Error("Transfer HTTP tests require a disposable schema.");
if (baseUrl && !["localhost", "127.0.0.1"].includes(new URL(baseUrl).hostname))
  throw new Error("Transfer HTTP tests require a local app.");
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
const op = () => ({
  idempotencyKey: randomUUID(),
  reason: "Synthetic HTTP transfer verification",
});
async function client(role: string) {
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
  await request(
    "/api/auth/callback/credentials",
    {
      email: `${role}@demo.medibridge.invalid`,
      password: process.env.DEMO_SEED_PASSWORD!,
      csrfToken,
      json: "true",
      callbackUrl: `${baseUrl}/dashboard`,
    },
    true,
  );
  return request;
}
describe.skipIf(!baseUrl || !db)(
  "Phase 4A real Auth.js HTTP transfer endpoints",
  () => {
    it("requires authentication on every read and mutation route", async () => {
      const id = randomUUID();
      for (const suffix of ["", `/${id}`])
        expect(
          (await fetch(`${baseUrl}/api/v1/transfers${suffix}`)).status,
        ).toBe(401);
      for (const suffix of [
        "",
        ...[
          "submit",
          "approve",
          "reject",
          "dispatch",
          "in-transit",
          "extend-reservation",
          "receive",
          "cancel",
          "close-exception",
        ].map((a) => `/${id}/${a}`),
      ])
        expect(
          (
            await fetch(`${baseUrl}/api/v1/transfers${suffix}`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(op()),
            })
          ).status,
        ).toBe(401);
    });
    it("runs scoped proposal, approval, reservation, dispatch, transit and verified partial/full receipt through production routes", async () => {
      const [admin, manager, officer, logistics, auditor] = await Promise.all(
        [
          "platform_admin",
          "facility_manager",
          "inventory_officer",
          "logistics_coordinator",
          "auditor",
        ].map(client),
      );
      const donor = await db!.facility.findUniqueOrThrow({
        where: { code: "DEMO-B" },
      });
      const recipient = await db!.facility.findUniqueOrThrow({
        where: { code: "DEMO-A" },
      });
      const medicineResponse = await admin("/api/v1/medicines", {
        ...op(),
        canonicalCode: randomUUID(),
        genericName: randomUUID(),
        displayName: "Synthetic transfer HTTP",
        strength: "1mg",
        dosageForm: "TABLET",
        unitOfMeasure: "UNIT",
        category: "TEST",
        criticality: "NORMAL",
        storageRequirements: ["AMBIENT"],
      });
      expect(medicineResponse.status).toBe(200);
      const medicineId = (await medicineResponse.json()).data.id;
      const asOf = process.env.SCENARIO_AS_OF!;
      await db!.$transaction(
        async (tx) => {
          for (const [facility, safetyStockQuantity] of [
            [donor, 10],
            [recipient, 100],
          ] as const) {
            await tx.stockPolicy.create({
              data: {
                facilityId: facility.id,
                medicineId,
                safetyStockQuantity,
                minRemainingShelfLifeDays: 1,
                reviewPeriodDays: 7,
                forecastHorizonDays: 30,
                donorReviewPeriodDays: 7,
                deliverySafetyBufferMinutes: 0,
                serviceDependencyScore: 0.5,
              },
            });
            await tx.consumptionRecord.createMany({
              data: Array.from({ length: 90 }, (_, day) => ({
                facilityId: facility.id,
                medicineId,
                consumedOn: new Date(Date.parse(asOf) - (day + 1) * 86400000),
                quantity: 1,
                source: "SYNTHETIC_TEST",
              })),
            });
          }
        },
        { timeout: 30000 },
      );
      expect(
        (
          await admin("/api/v1/inventory/receipts", {
            ...op(),
            facilityId: donor.id,
            medicineId,
            batchNumber: "HTTP-TRANSFER",
            expiryDate: "2027-12-01",
            quantity: 150,
          })
        ).status,
      ).toBe(200);
      const proposal = {
        ...op(),
        donorFacilityId: donor.id,
        recipientFacilityId: recipient.id,
        medicineId,
        proposedQuantity: 20,
      };
      expect((await auditor("/api/v1/transfers", proposal)).status).toBe(403);
      expect(
        (
          await officer("/api/v1/transfers", {
            ...proposal,
            reservedQuantity: 20,
          })
        ).status,
      ).toBe(422);
      const created = await officer("/api/v1/transfers", proposal);
      expect(created.status).toBe(200);
      expect(created.headers.get("cache-control")).toBe("no-store");
      let t = (await created.json()).data;
      expect(t.status).toBe("PROPOSED");
      const path = `/api/v1/transfers/${t.id}`;
      expect(
        (await manager("/api/v1/transfers?facilityId=" + recipient.id)).status,
      ).toBe(403);
      expect(
        (await officer("/api/v1/transfers?status=RESERVED&pageSize=101"))
          .status,
      ).toBe(422);
      expect((await officer(path + "/submit", op())).status).toBe(200);
      expect(
        (await officer(path + "/approve", { ...op(), approvedQuantity: 20 }))
          .status,
      ).toBe(403);
      expect(
        (await logistics(path + "/approve", { ...op(), approvedQuantity: 20 }))
          .status,
      ).toBe(403);
      const approved = await manager(path + "/approve", {
        ...op(),
        approvedQuantity: 20,
      });
      expect(approved.status).toBe(200);
      t = (await approved.json()).data;
      expect(t.status).toBe("RESERVED");
      expect((await officer(path + "/dispatch", op())).status).toBe(403);
      expect(
        (await logistics(path + "/dispatch", { ...op(), batchAllocations: [] }))
          .status,
      ).toBe(422);
      expect(
        (
          await manager(path + "/extend-reservation", {
            ...op(),
            reservationExpiresAt: "2026-12-09T00:00:00Z",
          })
        ).status,
      ).toBe(200);
      const dispatch = op();
      expect((await logistics(path + "/dispatch", dispatch)).status).toBe(200);
      expect((await logistics(path + "/dispatch", dispatch)).status).toBe(200);
      expect((await logistics(path + "/dispatch", op())).status).toBe(422);
      expect((await logistics(path + "/in-transit", op())).status).toBe(200);
      expect((await admin(path + "/cancel", op())).status).toBe(422);
      t = (await (await officer(path)).json()).data;
      expect(t.lines[0].donorBatchId).toBeNull();
      const receive = {
        ...op(),
        receiptReference: "DELIVERY-HTTP-1",
        verified: true,
        batchReceipts: [
          {
            transferLineBatchId: t.lines[0].id,
            goodQuantity: 5,
            damagedQuantity: 2,
          },
        ],
      };
      expect((await manager(path + "/receive", receive)).status).toBe(403);
      expect(
        (await officer(path + "/receive", { ...receive, verified: false }))
          .status,
      ).toBe(422);
      const partial = await officer(path + "/receive", receive);
      expect(partial.status).toBe(200);
      expect((await partial.json()).data.status).toBe("PARTIALLY_RECEIVED");
      expect((await officer(path + "/receive", receive)).status).toBe(200);
      const duplicate = await officer(path + "/receive", {
        ...receive,
        ...op(),
      });
      expect(duplicate.status).toBe(409);
      expect((await duplicate.json()).error.code).toBe("DUPLICATE_RECEIPT");
      const completed = await officer(path + "/receive", {
        ...receive,
        ...op(),
        receiptReference: "DELIVERY-HTTP-2",
        batchReceipts: [
          {
            transferLineBatchId: t.lines[0].id,
            goodQuantity: 13,
            damagedQuantity: 0,
          },
        ],
      });
      expect(completed.status).toBe(200);
      expect((await completed.json()).data).toMatchObject({
        status: "COMPLETED",
        receivedQuantity: 20,
        inTransitQuantity: 0,
      });
      const batch = await db!.medicineBatch.findUniqueOrThrow({
        where: {
          facilityId_medicineId_batchNumber: {
            facilityId: recipient.id,
            medicineId,
            batchNumber: "HTTP-TRANSFER",
          },
        },
      });
      expect(batch).toMatchObject({
        physicalQuantity: 20,
        quarantinedQuantity: 2,
      });
      const newProposal = async () => {
        const response = await officer("/api/v1/transfers", {
          ...proposal,
          ...op(),
        });
        expect(response.status).toBe(200);
        return (await response.json()).data.id as string;
      };
      const cancelledId = await newProposal();
      expect(
        (await officer(`/api/v1/transfers/${cancelledId}/cancel`, op())).status,
      ).toBe(200);
      const rejectedId = await newProposal();
      await officer(`/api/v1/transfers/${rejectedId}/submit`, op());
      expect(
        (await manager(`/api/v1/transfers/${rejectedId}/reject`, op())).status,
      ).toBe(200);
      const exceptionId = await newProposal();
      await officer(`/api/v1/transfers/${exceptionId}/submit`, op());
      await manager(`/api/v1/transfers/${exceptionId}/approve`, {
        ...op(),
        approvedQuantity: 20,
      });
      await logistics(`/api/v1/transfers/${exceptionId}/dispatch`, op());
      const exceptionDetail = (
        await (await officer(`/api/v1/transfers/${exceptionId}`)).json()
      ).data;
      const exceptionResponse = await logistics(
        `/api/v1/transfers/${exceptionId}/close-exception`,
        {
          ...op(),
          discrepancies: [
            { transferLineBatchId: exceptionDetail.lines[0].id, quantity: 20 },
          ],
        },
      );
      expect(exceptionResponse.status).toBe(200);
      expect((await exceptionResponse.json()).data.status).toBe("EXCEPTION");
    }, 240000);
  },
);
