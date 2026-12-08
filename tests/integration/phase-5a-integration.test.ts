import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import {
  approveTransfer,
  dispatchTransfer,
  receiveTransfer,
  submitTransfer,
} from "@/components/transfers/api-client";

const baseUrl = process.env.TEST_AUTH_BASE_URL;
const dbUrl = process.env.TEST_DATABASE_URL;
const db = dbUrl
  ? new PrismaClient({
      adapter: new PrismaPg(
        { connectionString: dbUrl },
        { schema: new URL(dbUrl).searchParams.get("schema") || undefined },
      ),
    })
  : undefined;
afterAll(async () => {
  await db?.$disconnect();
});
if (baseUrl && !["localhost", "127.0.0.1"].includes(new URL(baseUrl).hostname))
  throw new Error("HTTP integration requires a local application.");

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
  await request(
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
  return request;
}

describe.skipIf(!baseUrl)(
  "Phase 5A complete system integration HTTP suite",
  () => {
    it("wires Phase 4D procurement recommendations to live DB + enforces RBAC and scope", async () => {
      const unauth = await fetch(
        new URL("/api/v1/procurement/recommendations", baseUrl),
        { redirect: "manual" },
      );
      expect(unauth.status).toBe(401);

      const admin = await authenticatedClient("platform_admin");
      const listRes = await admin("/api/v1/procurement/recommendations");
      expect(listRes.status).toBe(200);
      const listBody = await listRes.json();
      expect(listBody.data.currency).toBe("INR");
      expect(Array.isArray(listBody.data.recommendations)).toBe(true);
      expect(listBody.data.recommendations.length).toBeGreaterThan(0);

      const first = listBody.data.recommendations[0];
      const detailRes = await admin(
        `/api/v1/procurement/recommendations/${first.id}`,
      );
      expect(detailRes.status).toBe(200);
      const detailBody = await detailRes.json();
      expect(detailBody.data.id).toBe(first.id);

      const genRes = await admin(
        "/api/v1/procurement/recommendations/generate",
        {
          facilityId: first.facility.id,
        },
      );
      expect(genRes.status).toBe(200);
      const genBody = await genRes.json();
      expect(genBody.data.recommendations.length).toBeGreaterThan(0);

      // Auditor cannot trigger generation (403)
      const auditor = await authenticatedClient("auditor");
      const auditorGen = await auditor(
        "/api/v1/procurement/recommendations/generate",
        { facilityId: first.facility.id },
      );
      expect(auditorGen.status).toBe(403);
    });

    it("enforces Phase 4E explanation security: rejects client facts, preserves 3H contract, isolates cache by scope", async () => {
      const admin = await authenticatedClient("platform_admin");
      const recsBody = await (
        await admin("/api/v1/redistribution/recommendations")
      ).json();
      const recList = Array.isArray(recsBody.data)
        ? recsBody.data
        : Array.isArray(recsBody.data?.recommendations)
          ? recsBody.data.recommendations
          : Array.isArray(recsBody.data?.items)
            ? recsBody.data.items
            : [];
      const rec = recList[0];
      expect(rec?.recommendation?.id).toBeTruthy();

      // 1. Client-supplied factBundle MUST be rejected (422) — prevents DB contamination
      const forgedRes = await admin("/api/v1/explanations", {
        recommendationId: rec.recommendation.id,
        factBundle: { forged: true },
      });
      expect(forgedRes.status).toBe(422);

      // 2. Phase 3H compatible `{ recommendationId }` request succeeds with server-constructed facts
      const exp1Res = await admin("/api/v1/explanations", {
        recommendationId: rec.recommendation.id,
      });
      expect(exp1Res.status).toBe(200);
      const exp1 = await exp1Res.json();
      expect(exp1.data.provider).toBeTruthy();
      expect(exp1.data.text).toBeTruthy();
      expect(exp1.data.headline).toBeTruthy();
      expect(exp1.data.explanationId).toBeTruthy();
      expect(exp1.data.facts?.asOf).toBeTruthy();

      // 3. Repeat call for same admin returns cached explanation
      const exp2Res = await admin("/api/v1/explanations", {
        recommendationId: rec.recommendation.id,
      });
      expect(exp2Res.status).toBe(200);
      const exp2 = await exp2Res.json();
      expect(exp2.data.cached).toBe(true);
      expect(exp2.data.explanationId).toBe(exp1.data.explanationId);

      // 4. Out-of-scope user gets 403 FORBIDDEN on explanation for unassigned facility
      const officer = await authenticatedClient("inventory_officer");
      const facilitiesBody = await (
        await admin("/api/v1/facilities?page=1&pageSize=20")
      ).json();
      const demoA = facilitiesBody.data.find(
        (f: { code: string }) => f.code === "DEMO-A",
      );
      const otherRec = recList.find(
        (r: { recommendation: { recipientFacilityId: string } }) =>
          r.recommendation.recipientFacilityId !== demoA?.id,
      );
      if (otherRec) {
        const forbiddenRes = await officer("/api/v1/explanations", {
          recommendationId: otherRec.recommendation.id,
        });
        expect(forbiddenRes.status).toBe(403);
      }
    });

    it("executes Phase 4F simulation against authorized DB snapshot without mutating operational inventory", async () => {
      const admin = await authenticatedClient("platform_admin");
      const dashBefore = await (await admin("/api/v1/dashboard")).json();
      const executive = await admin(
        "/api/v1/dashboard/executive?horizonDays=14&criticality=ALL",
      );
      expect(executive.status).toBe(200);
      const executiveBody = (await executive.json()).data;
      expect(executiveBody.kpis.totalFacilities).toBe(
        dashBefore.data.facilityCount,
      );
      expect(executiveBody.kpis.trackedBatches).toBe(
        dashBefore.data.batchCount,
      );
      expect(executiveBody.stockoutTrend).toHaveLength(14);
      const officer = await authenticatedClient("inventory_officer");
      const scopedExecutive = await officer(
        "/api/v1/dashboard/executive?horizonDays=7&criticality=ALL",
      );
      expect(scopedExecutive.status).toBe(200);
      const scopedBody = (await scopedExecutive.json()).data;
      expect(
        scopedBody.facilityHealth.every(
          (row: { facility: { code: string } }) =>
            row.facility.code === "DEMO-A",
        ),
      ).toBe(true);
      const otherFacility = executiveBody.facilityHealth.find(
        (row: { facility: { code: string } }) => row.facility.code === "DEMO-B",
      ).facility.id;
      expect(
        (
          await officer(
            `/api/v1/dashboard/executive?horizonDays=7&criticality=ALL&facilityId=${otherFacility}`,
          )
        ).status,
      ).toBe(403);

      const simRes = await admin("/api/v1/simulations", {
        name: "Phase 5A Demand Surge Isolation Check",
        scenarios: [{ type: "DEMAND_INCREASE", multiplier: 1.75 }],
      });
      expect(simRes.status).toBe(200);
      const simBody = await simRes.json();
      expect(simBody.data.id).toBeTruthy();
      expect(simBody.data.metadata.isSimulated).toBe(true);
      expect(simBody.data.metadata.mutatesProductionInventory).toBe(false);

      // Verify operational dashboard totals are strictly unchanged after simulation
      const dashAfter = await (await admin("/api/v1/dashboard")).json();
      expect(dashAfter.data.physicalQuantity).toBe(
        dashBefore.data.physicalQuantity,
      );
      expect(dashAfter.data.usableAvailableQuantity).toBe(
        dashBefore.data.usableAvailableQuantity,
      );
      expect(dashAfter.data.reservedQuantity).toBe(
        dashBefore.data.reservedQuantity,
      );

      // Verify GET /api/v1/simulations and /simulator + /intelligence/stockouts pages work
      const listRes = await admin("/api/v1/simulations");
      expect(listRes.status).toBe(200);
      const listBody = await listRes.json();
      expect(
        listBody.data.some((r: { id: string }) => r.id === simBody.data.id),
      ).toBe(true);

      for (const page of ["/simulator", "/intelligence/stockouts"]) {
        const pageRes = await admin(page);
        expect(pageRes.status).toBe(200);
      }
    });

    it("connects Phase 4B transfer UI client functions end-to-end against 4A live transfer lifecycle", async () => {
      const officer = await authenticatedClient("inventory_officer");
      const admin = await authenticatedClient("platform_admin");

      const facsBody = await (
        await admin("/api/v1/facilities?q=DEMO-&pageSize=25")
      ).json();
      const demoA = facsBody.data.find(
        (f: { code: string }) => f.code === "DEMO-A",
      );
      const demoB = facsBody.data.find(
        (f: { code: string }) => f.code === "DEMO-B",
      );
      expect(demoA?.id).toBeTruthy();
      expect(demoB?.id).toBeTruthy();

      // Create an isolated ambient medicine + receive stock at DEMO-A via live Phase 2A APIs
      const medRes = await admin("/api/v1/medicines", {
        canonicalCode: `P5A-${randomUUID().slice(0, 8).toUpperCase()}`,
        genericName: `Phase5ATest-${randomUUID().slice(0, 8)}`,
        displayName: "Phase 5A Integration Test Tablet",
        strength: "500mg",
        dosageForm: "TABLET",
        unitOfMeasure: "TABLET",
        category: "ANALGESIC",
        criticality: "NORMAL",
        storageRequirements: ["AMBIENT"],
        reason: "Phase 5A 4B-to-4A end-to-end transfer test",
        idempotencyKey: `p5a-med-${randomUUID().slice(0, 12)}`,
      });
      expect(medRes.status).toBe(200);
      const med = (await medRes.json()).data;
      if (db) {
        await db.stockPolicy.createMany({
          data: [
            {
              facilityId: demoA.id,
              medicineId: med.id,
              safetyStockQuantity: 10,
              minRemainingShelfLifeDays: 1,
              reviewPeriodDays: 7,
              forecastHorizonDays: 30,
              donorReviewPeriodDays: 7,
              deliverySafetyBufferMinutes: 0,
              serviceDependencyScore: 0.5,
            },
            {
              facilityId: demoB.id,
              medicineId: med.id,
              safetyStockQuantity: 100,
              minRemainingShelfLifeDays: 1,
              reviewPeriodDays: 7,
              forecastHorizonDays: 30,
              donorReviewPeriodDays: 7,
              deliverySafetyBufferMinutes: 0,
              serviceDependencyScore: 0.5,
            },
          ],
        });
      }

      const rcptRes = await officer("/api/v1/inventory/receipts", {
        facilityId: demoA.id,
        medicineId: med.id,
        batchNumber: `P5A-B-${randomUUID().slice(0, 6).toUpperCase()}`,
        expiryDate: "2027-12-31",
        quantity: 50,
        reason: "Phase 5A initial donor stock",
        idempotencyKey: `p5a-rcpt-${randomUUID().slice(0, 12)}`,
      });
      expect(rcptRes.status).toBe(200);

      // 1. Propose as inventory_officer (scoped to DEMO-A), approve as platform_admin (different actor)
      const propRes = await officer("/api/v1/transfers", {
        donorFacilityId: demoA.id,
        recipientFacilityId: demoB.id,
        medicineId: med.id,
        proposedQuantity: 10,
        reason: "Phase 5A 4B-to-4A end-to-end integration test",
        idempotencyKey: `p5a-prop-${randomUUID().slice(0, 12)}`,
      });
      expect(propRes.status).toBe(200);
      const proposed = (await propRes.json()).data;
      expect(proposed.status).toBe("PROPOSED");

      const asFetch = (
        client: Awaited<ReturnType<typeof authenticatedClient>>,
      ): typeof fetch => {
        return (input, init) => {
          const url = typeof input === "string" ? input : input.toString();
          const body =
            typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
          return client(url, body);
        };
      };

      // 2. Submit via Phase 4B api-client
      const submitted = await submitTransfer({
        id: proposed.id,
        idempotencyKey: `p5a-sub-${randomUUID().slice(0, 12)}`,
        fetchImpl: asFetch(officer),
      });
      expect(submitted.transfer.status).toBe("PENDING_APPROVAL");

      // 3. Approve (atomic approval + FEFO reservation -> RESERVED) via Phase 4B api-client
      const approved = await approveTransfer({
        id: proposed.id,
        approvedQuantity: 10,
        note: "Phase 5A UI-to-4A atomic approve & reserve",
        idempotencyKey: `p5a-app-${randomUUID().slice(0, 12)}`,
        fetchImpl: asFetch(admin),
      });
      expect(approved.transfer.status).toBe("RESERVED");
      expect(approved.lineBatches.length).toBeGreaterThan(0);

      // 4. Dispatch via Phase 4B api-client (aligned to 4A strict schema)
      const dispatched = await dispatchTransfer({
        id: proposed.id,
        batchAllocations: approved.lineBatches.map((l) => ({
          batchId: l.donorBatchId ?? randomUUID(),
          quantity: l.allocatedQuantity,
        })),
        note: "Phase 5A UI-to-4A dispatch check",
        idempotencyKey: `p5a-disp-${randomUUID().slice(0, 12)}`,
        fetchImpl: asFetch(admin),
      });
      expect(dispatched.transfer.status).toBe("DISPATCHED");

      // 5. Receive via Phase 4B api-client (with receiptReference & verified: true -> COMPLETED)
      const received = await receiveTransfer({
        id: proposed.id,
        receiptReference: `P5A-RCPT-${randomUUID().slice(0, 8)}`,
        verified: true,
        batchReceipts: dispatched.lineBatches.map((l) => ({
          transferLineBatchId: l.id,
          goodQuantity: l.dispatchedQuantity,
          damagedQuantity: 0,
        })),
        reason: "Phase 5A UI-to-4A full receipt check",
        idempotencyKey: `p5a-recv-${randomUUID().slice(0, 12)}`,
        fetchImpl: asFetch(admin),
      });
      expect(received.transfer.status).toBe("COMPLETED");
    });
  },
);
