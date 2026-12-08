import "dotenv/config";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
const baseUrl = process.env.TEST_AUTH_BASE_URL;
if (baseUrl && !["localhost", "127.0.0.1"].includes(new URL(baseUrl).hostname))
  throw new Error("HTTP integration requires a local application.");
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
const operation = () => ({
  reason: "Synthetic HTTP integration",
  idempotencyKey: randomUUID(),
});
describe.skipIf(!baseUrl)("Phase 2A production HTTP integration", () => {
  it("serves the agreed scoped read endpoints with pagination and no caching", async () => {
    const request = await authenticatedClient("inventory_officer");
    const directory = await (
      await request("/api/v1/facilities?q=DEMO-A")
    ).json();
    const facilityId = directory.data[0].id;
    const inventoryResponse = await request(
      `/api/v1/facilities/${facilityId}/inventory?pageSize=1`,
    );
    expect(inventoryResponse.status).toBe(200);
    expect(inventoryResponse.headers.get("cache-control")).toBe("no-store");
    const inventory = await inventoryResponse.json();
    expect(inventory.data).toHaveLength(1);
    expect(inventory.pagination.total).toBeGreaterThan(0);
    const medicineId = inventory.data[0].medicineId;
    const prefix = `/api/v1/facilities/${facilityId}/medicines/${medicineId}`;
    const batchResponse = await request(`${prefix}/batches?pageSize=1`);
    const batches = await batchResponse.json();
    expect(batchResponse.status).toBe(200);
    expect(
      (await request(`/api/v1/batches/${batches.data[0].id}`)).status,
    ).toBe(200);
    for (const path of [
      `${prefix}/consumption?granularity=day`,
      `/api/v1/facilities/${facilityId}/ledger?medicineId=${medicineId}`,
      `/api/v1/medicines/${medicineId}`,
      "/api/v1/medicines?pageSize=1",
      "/api/v1/suppliers?pageSize=1",
      `/api/v1/purchase-orders?facilityId=${facilityId}`,
      `/api/v1/dashboard?facilityId=${facilityId}`,
    ])
      expect((await request(path)).status, path).toBe(200);
    expect(
      (await request(`/api/v1/facilities/${randomUUID()}/inventory`)).status,
    ).toBe(403);
    expect((await request("/api/v1/medicines?pageSize=101")).status).toBe(422);
  });
  it("uses real Auth.js permissions for receipt, consumption, adjustment and retries", async () => {
    const admin = await authenticatedClient("platform_admin");
    const auditor = await authenticatedClient("auditor");
    const facilityResponse = await admin("/api/v1/facilities", {
      code: randomUUID(),
      name: "ZZ Synthetic HTTP",
      type: "TEST",
      ...operation(),
    });
    expect(facilityResponse.status).toBe(200);
    const facility = (await facilityResponse.json()).data;
    const medicineResponse = await admin("/api/v1/medicines", {
      canonicalCode: randomUUID(),
      genericName: randomUUID(),
      displayName: "Synthetic HTTP",
      strength: "1mg",
      dosageForm: "TABLET",
      unitOfMeasure: "UNIT",
      category: "TEST",
      criticality: "NORMAL",
      ...operation(),
    });
    expect(medicineResponse.status).toBe(200);
    const medicine = (await medicineResponse.json()).data;
    const input = {
      facilityId: facility.id,
      medicineId: medicine.id,
      batchNumber: "HTTP-BATCH",
      expiryDate: "2030-01-01",
      quantity: 10,
      ...operation(),
    };
    expect((await auditor("/api/v1/inventory/receipts", input)).status).toBe(
      403,
    );
    const response = await admin("/api/v1/inventory/receipts", input);
    expect(response.status).toBe(200);
    const batch = (await response.json()).data;
    const retry = await admin("/api/v1/inventory/receipts", input);
    expect((await retry.json()).data.physicalQuantity).toBe(10);
    const consumption = await admin("/api/v1/inventory/consumption", {
      facilityId: facility.id,
      medicineId: medicine.id,
      batchAllocations: [{ batchId: batch.id, quantity: 4 }],
      consumedAt: process.env.SCENARIO_AS_OF,
      ...operation(),
    });
    expect(consumption.status).toBe(200);
    expect(
      (
        await admin("/api/v1/inventory/adjustments", {
          facilityId: facility.id,
          batchId: batch.id,
          quantityDelta: -7,
          ...operation(),
        })
      ).status,
    ).toBe(409);
    const totals = await (
      await admin(`/api/v1/dashboard?facilityId=${facility.id}`)
    ).json();
    expect(totals.data).toMatchObject({
      physicalQuantity: 6,
      usableAvailableQuantity: 6,
      recordedConsumptionQuantity: 4,
    });
  });
});
