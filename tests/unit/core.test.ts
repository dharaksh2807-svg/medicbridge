import { describe, expect, it, vi, beforeEach } from "vitest";
import { randomUUID } from "node:crypto";
import {
  consumptionSchema,
  adjustmentSchema,
  facilityCreateSchema,
  purchaseOrderCreateSchema,
  consumptionQuerySchema,
} from "@/contracts/core";
import { receiptSchema } from "@/contracts/inventory";
import { paginationSchema } from "@/contracts/common";
import { facilityDate } from "@/server/services/context";
import { ApiFailure } from "@/server/api/errors";
const mocks = vi.hoisted(() => ({ principal: vi.fn(), db: vi.fn() }));
vi.mock("@/server/auth/session", () => ({ requirePrincipal: mocks.principal }));
vi.mock("@/server/db/client", () => ({ getDb: mocks.db }));
import { POST } from "@/app/api/v1/inventory/receipts/route";
const id = randomUUID();
const base = {
  facilityId: id,
  medicineId: randomUUID(),
  batchNumber: "SYNTHETIC",
  expiryDate: "2027-01-01",
  quantity: 10,
  reason: "Synthetic",
  idempotencyKey: randomUUID(),
};
describe("core request contracts", () => {
  it("rejects pagination offsets beyond the PostgreSQL Int range", () => {
    expect(
      paginationSchema.safeParse({ page: "21474837", pageSize: "100" }).success,
    ).toBe(false);
    expect(paginationSchema.parse({ page: "2", pageSize: "10" })).toEqual({
      page: 2,
      pageSize: 10,
    });
  });
  it("rejects frontend bucket totals, unknown identity and actor fields", () => {
    for (const extra of [
      { physicalQuantity: 999 },
      { actorUserId: id },
      { roles: ["PLATFORM_ADMIN"] },
    ])
      expect(receiptSchema.safeParse({ ...base, ...extra }).success).toBe(
        false,
      );
  });
  it("rejects duplicate consumption allocations and integer overflow", () => {
    const input = {
      facilityId: id,
      medicineId: id,
      consumedAt: "2026-12-06T00:00:00Z",
      reason: "Synthetic",
      idempotencyKey: randomUUID(),
    };
    expect(
      consumptionSchema.safeParse({
        ...input,
        batchAllocations: [
          { batchId: id, quantity: 1 },
          { batchId: id, quantity: 2 },
        ],
      }).success,
    ).toBe(false);
    expect(
      consumptionSchema.safeParse({
        ...input,
        batchAllocations: [
          { batchId: id, quantity: 2147483647 },
          { batchId: randomUUID(), quantity: 1 },
        ],
      }).success,
    ).toBe(false);
  });
  it("validates nonzero integer adjustments", () => {
    for (const quantityDelta of [0, 0.5, -2147483648, Infinity])
      expect(
        adjustmentSchema.safeParse({
          facilityId: id,
          batchId: id,
          quantityDelta,
          reason: "Synthetic",
          idempotencyKey: randomUUID(),
        }).success,
      ).toBe(false);
  });
  it("rejects invalid coordinates, timezone, calendar dates and date ranges", () => {
    const facility = {
      code: "TEST",
      name: "Synthetic",
      type: "TEST",
      reason: "Synthetic",
      idempotencyKey: randomUUID(),
    };
    for (const bad of [
      { latitude: 91 },
      { longitude: -181 },
      { timezone: "Invalid/Zone" },
    ])
      expect(
        facilityCreateSchema.safeParse({ ...facility, ...bad }).success,
      ).toBe(false);
    expect(
      receiptSchema.safeParse({ ...base, expiryDate: "2027-02-30" }).success,
    ).toBe(false);
    expect(
      consumptionQuerySchema.safeParse({ from: "2027-01-02", to: "2027-01-01" })
        .success,
    ).toBe(false);
  });
  it("rejects purchase subtotal overflow without floating-point money", () => {
    expect(
      purchaseOrderCreateSchema.safeParse({
        facilityId: id,
        supplierId: id,
        currency: "INR",
        lines: [
          { medicineId: id, quantity: 2147483647, unitCostMinor: 2147483647 },
        ],
        reason: "Synthetic",
        idempotencyKey: randomUUID(),
      }).success,
    ).toBe(false);
  });
  it("computes facility-local date across UTC boundaries", () => {
    const now = new Date("2026-12-06T18:45:00Z");
    expect(facilityDate(now, "Asia/Kolkata")).toBe("2026-12-07");
    expect(facilityDate(now, "America/Los_Angeles")).toBe("2026-12-06");
  });
});
describe("mutation HTTP boundary", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.principal.mockResolvedValue({
      id,
      roles: ["INVENTORY_OFFICER"],
      facilityIds: [id],
    });
  });
  const request = (body: string, headers: Record<string, string> = {}) =>
    new Request("http://localhost/api/v1/inventory/receipts", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body,
    });
  const context = { params: Promise.resolve({}) };
  it("authenticates before database access", async () => {
    mocks.principal.mockRejectedValue(
      new ApiFailure(401, "UNAUTHENTICATED", "Sign in required"),
    );
    expect((await POST(request(JSON.stringify(base)), context)).status).toBe(
      401,
    );
    expect(mocks.db).not.toHaveBeenCalled();
  });
  it("rejects cross-site cookie mutations", async () => {
    expect(
      (
        await POST(
          request(JSON.stringify(base), {
            origin: "https://attacker.invalid",
            "sec-fetch-site": "cross-site",
          }),
          context,
        )
      ).status,
    ).toBe(403);
    expect(mocks.db).not.toHaveBeenCalled();
  });
  it("rejects malformed JSON and non-JSON submissions", async () => {
    expect((await POST(request("{"), context)).status).toBe(422);
    expect(
      (
        await POST(
          request("quantity=1", { "content-type": "text/plain" }),
          context,
        )
      ).status,
    ).toBe(415);
  });
  it("rejects client-authoritative stock fields and returns a safe request ID", async () => {
    const response = await POST(
      request(JSON.stringify({ ...base, physicalQuantity: 1000 })),
      context,
    );
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({
      error: { code: "VALIDATION_ERROR", requestId: expect.any(String) },
    });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
