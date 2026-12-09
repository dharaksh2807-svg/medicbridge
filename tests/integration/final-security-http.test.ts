import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { recommendationIdentity } from "@/server/services/redistribution";

const baseUrl = process.env.TEST_AUTH_BASE_URL;
const connection = process.env.TEST_DATABASE_URL;
const schema = connection
  ? new URL(connection).searchParams.get("schema")
  : null;
if (connection && !schema?.startsWith("medibridge_test_"))
  throw new Error(
    "Security HTTP tests require a disposable integration schema.",
  );
if (baseUrl && !["localhost", "127.0.0.1"].includes(new URL(baseUrl).hostname))
  throw new Error("Security HTTP tests require a local server.");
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
function client() {
  const cookies = new Map<string, string>();
  return async (path: string, body?: object, form = false) => {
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
}
type Client = ReturnType<typeof client>;
async function login(provider: string, credentials: object = {}) {
  const request = client();
  const { csrfToken } = await (await request("/api/auth/csrf")).json();
  const response = await request(
    `/api/auth/callback/${provider}`,
    {
      csrfToken,
      callbackUrl: `${baseUrl}/evaluator`,
      json: "true",
      ...credentials,
    },
    true,
  );
  return { request, result: await response.json() };
}
async function ordinary(role: string) {
  const { request, result } = await login("credentials", {
    email: `${role}@demo.medibridge.invalid`,
    password: process.env.DEMO_SEED_PASSWORD!,
  });
  expect(result.url).not.toContain("error=");
  return request;
}
async function data(request: Client, path: string, body?: object) {
  const response = await request(path, body);
  const json = await response.json();
  expect(response.status, JSON.stringify(json)).toBe(200);
  return json.data;
}
const operation = () => ({
  reason: "Isolated final security HTTP regression",
  idempotencyKey: randomUUID(),
});
async function operationalCounts() {
  return {
    ledger: await db!.inventoryLedgerEntry.count(),
    explanations: await db!.decisionExplanation.count(),
    audit: await db!.auditEvent.count(),
    simulations: await db!.simulationRun.count(),
    inventory: await db!.medicineBatch.aggregate({
      _sum: {
        physicalQuantity: true,
        reservedQuantity: true,
        quarantinedQuantity: true,
        expiredQuantity: true,
      },
    }),
  };
}

describe.skipIf(!baseUrl || !db)(
  "final evaluator HTTP access and accounting",
  () => {
    it("enters only the fixed evaluator identity and cannot authenticate privileged accounts with its credential", async () => {
      const home = await client()("/");
      const html = await home.text();
      expect(html).toContain("Enter read-only synthetic demo");
      expect(html).toContain("Five capabilities to inspect");
      expect(html).not.toContain(process.env.EVALUATOR_PASSWORD!);
      expect((await client()("/api/v1/facilities")).status).toBe(401);
      const { request, result } = await login("evaluator", {
        email: "platform_admin@demo.medibridge.invalid",
        password: process.env.DEMO_SEED_PASSWORD!,
        userId: "forged",
        roles: "PLATFORM_ADMIN",
      });
      expect(result.url).not.toContain("error=");
      const session = await (await request("/api/auth/session")).json();
      expect(session.user).toMatchObject({
        id: process.env.EVALUATOR_USER_ID,
        email: "evaluator@demo.medibridge.invalid",
      });
      for (const role of [
        "platform_admin",
        "facility_manager",
        "inventory_officer",
        "logistics_coordinator",
        "procurement_officer",
      ]) {
        const rejected = await login("credentials", {
          email: `${role}@demo.medibridge.invalid`,
          password: process.env.EVALUATOR_PASSWORD!,
        });
        expect(rejected.result.url).toContain("CredentialsSignin");
        expect(
          (await (await rejected.request("/api/auth/session")).json()).user,
        ).toBeUndefined();
      }
      const normal = await ordinary("inventory_officer");
      expect((await normal("/api/v1/facilities")).status).toBe(200);
    });

    it("inspects all five capabilities and the stateless simulator while denying out-of-scope raw reads and every operational write category", async () => {
      const { request } = await login("evaluator");
      const before = await operationalCounts();
      for (const path of [
        "/evaluator",
        "/dashboard",
        "/intelligence/stockouts",
        "/intelligence/expiry",
        "/redistribution",
        "/procurement",
        "/logistics/map",
        "/evaluator/simulator",
      ])
        expect((await request(path)).status, path).toBe(200);
      const simulator = await (await request("/evaluator/simulator")).text();
      expect(simulator).toContain("STATELESS SYNTHETIC SIMULATION");
      const facilities = await data(request, "/api/v1/facilities?pageSize=100");
      const allowed =
        facilities.find((f: { code: string }) => f.code === "DEMO-A") ??
        (await db!.facility.findUniqueOrThrow({ where: { code: "DEMO-A" } }));
      const restricted =
        facilities.find(
          (f: { code: string }) =>
            f.code.startsWith("DEMO-") &&
            !["DEMO-A", "DEMO-B", "DEMO-C"].includes(f.code),
        ) ??
        (await db!.facility.findUniqueOrThrow({ where: { code: "DEMO-D" } }));
      expect(restricted).toBeTruthy();
      for (const facility of facilities.filter((f: { code: string }) =>
        ["DEMO-A", "DEMO-B", "DEMO-C"].includes(f.code),
      ))
        expect(
          (await request(`/api/v1/facilities/${facility.id}/inventory`)).status,
        ).toBe(200);
      for (const suffix of ["inventory", "ledger"])
        expect(
          (await request(`/api/v1/facilities/${restricted.id}/${suffix}`))
            .status,
        ).toBe(403);
      expect(
        (await request(`/api/v1/purchase-orders?facilityId=${restricted.id}`))
          .status,
      ).toBe(403);
      const restrictedBatch = await db!.medicineBatch.findFirstOrThrow({
        where: { facilityId: restricted.id },
      });
      expect(
        (await request(`/api/v1/batches/${restrictedBatch.id}`)).status,
      ).toBe(403);
      for (const path of [
        "/api/v1/inventory/receipts",
        "/api/v1/inventory/consumption",
        "/api/v1/inventory/adjustments",
        `/api/v1/batches/${restrictedBatch.id}/quarantine`,
        `/api/v1/batches/${restrictedBatch.id}/release-quarantine`,
        "/api/v1/transfers",
        `/api/v1/transfers/${randomUUID()}/approve`,
        "/api/v1/purchase-orders",
        "/api/v1/procurement/recommendations/generate",
        "/api/v1/intelligence/recalculate",
        "/api/v1/simulations",
        "/api/v1/facilities",
        "/api/v1/medicines",
        "/api/v1/suppliers",
      ])
        expect(
          (await request(path, { ...operation(), roles: ["PLATFORM_ADMIN"] }))
            .status,
          path,
        ).toBe(403);
      const medicine = await db!.medicine.findUniqueOrThrow({
        where: { canonicalCode: "DEMO-X" },
      });
      const explanation = await data(request, "/api/v1/explanations", {
        recommendationId: recommendationIdentity(allowed.id, medicine.id),
      });
      expect(explanation.provider).toBe("DETERMINISTIC_TEMPLATE");
      expect(explanation.facts.ephemeralPreview).toBe(true);
      expect(explanation.text).toContain("Read-only deterministic preview.");
      expect(explanation.uncertaintyDisclosures.join(" ")).toContain(
        "evaluator deterministic preview",
      );
      expect(await operationalCounts()).toEqual(before);
    });

    it("enforces explanation rate limits with a no-store 429 and creates no explanation rows", async () => {
      const request = await ordinary("procurement_officer");
      const before = await db!.decisionExplanation.count();
      let limited: Response | undefined;
      for (let i = 0; i < 21; i++) {
        const response = await request("/api/v1/explanations", {});
        if (response.status === 429) {
          limited = response;
          break;
        }
        expect(response.status).toBe(422);
      }
      expect(limited?.headers.get("retry-after")).toBe("60");
      expect(limited?.headers.get("cache-control")).toBe("no-store");
      expect(await db!.decisionExplanation.count()).toBe(before);
    });

    it("revokes an active evaluator session after disablement or an elevated role assignment", async () => {
      const { request } = await login("evaluator");
      const id = process.env.EVALUATOR_USER_ID!;
      const role = await db!.role.findUniqueOrThrow({
        where: { code: "INVENTORY_OFFICER" },
      });
      try {
        await db!.user.update({ where: { id }, data: { active: false } });
        expect((await request("/api/v1/facilities")).status).toBe(401);
        expect((await login("evaluator")).result.url).toContain(
          "CredentialsSignin",
        );
        await db!.user.update({ where: { id }, data: { active: true } });
        await db!.userRole.create({ data: { userId: id, roleId: role.id } });
        expect((await request("/api/v1/facilities")).status).toBe(401);
        expect((await login("evaluator")).result.url).toContain(
          "CredentialsSignin",
        );
      } finally {
        await db!.userRole.deleteMany({
          where: { userId: id, roleId: role.id },
        });
        await db!.user.update({ where: { id }, data: { active: true } });
      }
    });

    it("runs purchase creation, submission, independent approval and idempotent inventory receipt with cross-scope denial", async () => {
      const procurement = await ordinary("procurement_officer");
      const inventory = await ordinary("inventory_officer");
      const manager = await ordinary("facility_manager");
      const admin = await ordinary("platform_admin");
      const facility = await db!.facility.findUniqueOrThrow({
        where: { code: "DEMO-A" },
      });
      const medicine = await data(admin, "/api/v1/medicines", {
        canonicalCode: `SEC-PO-${randomUUID().slice(0, 8)}`,
        genericName: `Security PO Medicine ${randomUUID().slice(0, 8)}`,
        displayName: "Security Isolated PO Medicine",
        strength: "500mg",
        dosageForm: "TABLET",
        unitOfMeasure: "TABLET",
        category: "ANTIBIOTIC",
        criticality: "NORMAL",
        ...operation(),
      });
      const supplier = await db!.supplier.findFirstOrThrow({
        where: { status: "ACTIVE" },
      });
      const offer = await db!.supplierMedicine.create({
        data: {
          supplierId: supplier.id,
          medicineId: medicine.id,
          unitCostMinor: 1200,
          currency: "INR",
          packSize: 10,
          minimumOrderQuantity: 10,
          leadTimeDays: 5,
        },
      });
      const quantity =
        Math.ceil(
          Math.max(offer.minimumOrderQuantity, offer.packSize) / offer.packSize,
        ) * offer.packSize;
      const order = await data(procurement, "/api/v1/purchase-orders", {
        facilityId: facility.id,
        supplierId: offer.supplierId,
        currency: "INR",
        lines: [
          {
            medicineId: medicine.id,
            quantity,
            unitCostMinor: offer.unitCostMinor,
          },
        ],
        ...operation(),
      });
      expect(order.status).toBe("DRAFT");
      expect(
        (await manager(`/api/v1/purchase-orders/${order.id}`)).status,
      ).toBe(403);
      expect(
        (
          await inventory(`/api/v1/purchase-orders/${order.id}/receive`, {
            lines: [
              {
                lineId: order.lines[0].id,
                quantity,
                batchNumber: "PREMATURE",
                expiryDate: "2030-01-01",
              },
            ],
            ...operation(),
          })
        ).status,
      ).toBe(422);
      expect(
        (
          await data(
            procurement,
            `/api/v1/purchase-orders/${order.id}/submit`,
            operation(),
          )
        ).status,
      ).toBe("SUBMITTED");
      expect(
        (
          await procurement(
            `/api/v1/purchase-orders/${order.id}/approve`,
            operation(),
          )
        ).status,
      ).toBe(403);
      expect(
        (
          await data(
            admin,
            `/api/v1/purchase-orders/${order.id}/approve`,
            operation(),
          )
        ).status,
      ).toBe("APPROVED");
      const receipt = {
        lines: [
          {
            lineId: order.lines[0].id,
            quantity,
            batchNumber: `SECURITY-PO-${randomUUID()}`,
            expiryDate: "2030-01-01",
          },
        ],
        ...operation(),
      };
      expect(
        (
          await data(
            inventory,
            `/api/v1/purchase-orders/${order.id}/receive`,
            receipt,
          )
        ).status,
      ).toBe("RECEIVED");
      expect(
        (
          await data(
            inventory,
            `/api/v1/purchase-orders/${order.id}/receive`,
            receipt,
          )
        ).status,
      ).toBe("RECEIVED");
      const batch = await db!.medicineBatch.findFirstOrThrow({
        where: {
          facilityId: facility.id,
          batchNumber: receipt.lines[0].batchNumber,
        },
      });
      expect(batch.physicalQuantity).toBe(quantity);
      expect(
        await db!.inventoryLedgerEntry.count({
          where: { batchId: batch.id, eventType: "RECEIPT" },
        }),
      ).toBe(1);
      expect(
        (
          await inventory(`/api/v1/purchase-orders/${order.id}/receive`, {
            ...receipt,
            ...operation(),
          })
        ).status,
      ).toBe(422);
    });

    it("quarantines, releases and adjusts stock with exact ledger deltas and idempotent retries", async () => {
      const admin = await ordinary("platform_admin");
      const inventory = await ordinary("inventory_officer");
      const facility = await db!.facility.findUniqueOrThrow({
        where: { code: "DEMO-A" },
      });
      const medicine = await data(admin, "/api/v1/medicines", {
        canonicalCode: `SEC-INV-${randomUUID().slice(0, 8)}`,
        genericName: `Security Inventory Medicine ${randomUUID().slice(0, 8)}`,
        displayName: "Security Isolated Inventory Medicine",
        strength: "250mg",
        dosageForm: "CAPSULE",
        unitOfMeasure: "CAPSULE",
        category: "ANTIBIOTIC",
        criticality: "NORMAL",
        ...operation(),
      });
      const batch = await data(inventory, "/api/v1/inventory/receipts", {
        facilityId: facility.id,
        medicineId: medicine.id,
        batchNumber: `SECURITY-INV-${randomUUID()}`,
        expiryDate: "2030-01-01",
        quantity: 20,
        ...operation(),
      });
      const quarantine = { quantity: 6, ...operation() };
      expect(
        (
          await data(
            inventory,
            `/api/v1/batches/${batch.id}/quarantine`,
            quarantine,
          )
        ).quarantinedQuantity,
      ).toBe(6);
      expect(
        (
          await data(
            inventory,
            `/api/v1/batches/${batch.id}/quarantine`,
            quarantine,
          )
        ).quarantinedQuantity,
      ).toBe(6);
      expect(
        (
          await data(
            inventory,
            `/api/v1/batches/${batch.id}/release-quarantine`,
            { quantity: 4, ...operation() },
          )
        ).quarantinedQuantity,
      ).toBe(2);
      const adjustment = {
        facilityId: facility.id,
        batchId: batch.id,
        quantityDelta: -3,
        ...operation(),
      };
      expect(
        (await data(inventory, "/api/v1/inventory/adjustments", adjustment))
          .physicalQuantity,
      ).toBe(17);
      expect(
        (await data(inventory, "/api/v1/inventory/adjustments", adjustment))
          .physicalQuantity,
      ).toBe(17);
      const releaseTooMuch = await inventory(
        `/api/v1/batches/${batch.id}/release-quarantine`,
        { quantity: 3, ...operation() },
      );
      expect(releaseTooMuch.status).toBe(409);
      const ledger = await db!.inventoryLedgerEntry.findMany({
        where: { batchId: batch.id },
      });
      expect(ledger.length).toBe(4);
      expect(ledger.reduce((sum, e) => sum + e.physicalDelta, 0)).toBe(17);
      expect(ledger.reduce((sum, e) => sum + e.quarantinedDelta, 0)).toBe(2);
    });
    it("reads a saved simulation only for its creator or admin and preserves inventory accounting", async () => {
      const inventory = await ordinary("inventory_officer");
      const manager = await ordinary("facility_manager");
      const auditor = await ordinary("auditor");
      const facility = await db!.facility.findUniqueOrThrow({
        where: { code: "DEMO-A" },
      });
      const before = await operationalCounts();
      const run = await data(inventory, "/api/v1/simulations", {
        name: "Isolated HTTP demand surge",
        facilityId: facility.id,
        scenarios: [
          {
            type: "DEMAND_INCREASE",
            multiplier: 2,
            facilityIds: [facility.id],
          },
        ],
      });
      expect(run.metadata).toMatchObject({
        isSimulated: true,
        mutatesProductionInventory: false,
      });
      const detail = await data(inventory, `/api/v1/simulations/${run.id}`);
      expect(
        detail.inputSnapshot.baselineSnapshot.facilities.map(
          (f: { id: string }) => f.id,
        ),
      ).toEqual([facility.id]);
      expect(detail.outputSnapshot).toBeTruthy();
      expect((await manager(`/api/v1/simulations/${run.id}`)).status).toBe(403);
      expect((await auditor(`/api/v1/simulations/${run.id}`)).status).toBe(403);
      const after = await operationalCounts();
      expect(after.inventory).toEqual(before.inventory);
      expect(after.ledger).toBe(before.ledger);
      expect(after.simulations).toBe(before.simulations + 1);
    });
    it("returns permitted donor comparisons but denies raw donor operations and authorizes donor-only transfer explanations", async () => {
      const auditor = await ordinary("auditor");
      const recipient = await db!.facility.findUniqueOrThrow({
        where: { code: "DEMO-A" },
      });
      const donor = await db!.facility.findUniqueOrThrow({
        where: { code: "DEMO-B" },
      });
      const medicine = await db!.medicine.findUniqueOrThrow({
        where: { canonicalCode: "DEMO-X" },
      });
      const result = await data(
        auditor,
        `/api/v1/redistribution/recommendations?facilityId=${recipient.id}&medicineId=${medicine.id}`,
      );
      const record = result.recommendations[0];
      const candidate = record.recommendation.candidates.find(
        (c: { donorFacility: { id: string } }) =>
          c.donorFacility.id === donor.id,
      );
      expect(candidate.transferableQuantity).toBeGreaterThan(0);
      expect(candidate.batchAllocations).toEqual([]);
      expect(record.candidateDetails[donor.id].batchDetails).toEqual([]);
      expect(
        record.candidateDetails[donor.id].donorSafetyStockQuantity,
      ).toBeGreaterThan(0);
      expect(
        (await auditor(`/api/v1/facilities/${donor.id}/ledger`)).status,
      ).toBe(403);
      const donorBatch = await db!.medicineBatch.findFirstOrThrow({
        where: { facilityId: donor.id, medicineId: medicine.id },
      });
      expect((await auditor(`/api/v1/batches/${donorBatch.id}`)).status).toBe(
        403,
      );
      const user = await db!.user.findUniqueOrThrow({
        where: { email: "auditor@demo.medibridge.invalid" },
      });
      const isolatedMedicine = await db!.medicine.create({
        data: {
          canonicalCode: `SEC-EXPL-${randomUUID().slice(0, 8)}`,
          genericName: `Security Explanation Medicine ${randomUUID().slice(0, 8)}`,
          displayName: "Security Isolated Explanation Medicine",
          strength: "100mg",
          dosageForm: "TABLET",
          unitOfMeasure: "TABLET",
          category: "TEST",
          configuredCriticality: "NORMAL",
          storageRequirements: ["AMBIENT"],
        },
      });
      const transfer = await db!.transfer.create({
        data: {
          code: `SECURITY-EXPL-${randomUUID()}`,
          donorFacilityId: recipient.id,
          recipientFacilityId: donor.id,
          medicineId: isolatedMedicine.id,
          proposedQuantity: 1,
          requestedById: user.id,
          priority: "LOW",
          status: "PROPOSED",
        },
      });
      const explanation = await data(auditor, "/api/v1/explanations", {
        transferId: transfer.id,
        mode: "DETERMINISTIC_ONLY",
      });
      expect(explanation.provider).toBe("DETERMINISTIC_TEMPLATE");
      expect(explanation.uncertaintyDisclosures.join(" ")).toContain(
        "donor-only scope",
      );
    });
  },
);
