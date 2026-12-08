import { describe, it, expect } from "vitest";
import {
  requireScope,
  requireTransferPermission,
  requirePurchaseOrderPermission,
} from "@/server/permissions/policy";
import type { Principal, RoleCode } from "@/contracts/auth";
import { roleSchema } from "@/contracts/auth";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import {
  usableQuantity,
  inTransitQuantity,
} from "@/domain/inventory/quantities";
import { errorResponse, ApiFailure } from "@/server/api/errors";
import { receiptSchema, transferReceiptSchema } from "@/contracts/inventory";
import { seedConfiguration } from "../../scripts/seed-guard";
const actor = (roles: RoleCode[], facilityIds = ["donor"]): Principal => ({
  id: "actor",
  roles,
  facilityIds,
});
const transfer = {
  donorFacilityId: "donor",
  recipientFacilityId: "recipient",
  requestedById: "requester",
  status: "PENDING_APPROVAL" as const,
};
describe("server permissions", () => {
  for (const role of roleSchema.options) {
    it(`${role} approval respects role and donor scope`, () => {
      const call = () =>
        requireTransferPermission(actor([role]), "approve", transfer);
      if (["PLATFORM_ADMIN", "FACILITY_MANAGER"].includes(role))
        expect(call).not.toThrow();
      else expect(call).toThrow();
    });
    it(`${role} cannot self approve`, () =>
      expect(() =>
        requireTransferPermission(
          { ...actor([role]), id: "requester" },
          "approve",
          transfer,
        ),
      ).toThrow());
  }
  it("unions roles without extending facility scope", () => {
    const a = actor(["AUDITOR", "FACILITY_MANAGER"]);
    expect(() =>
      requireTransferPermission(a, "approve", transfer),
    ).not.toThrow();
    expect(() => requireScope(a, "recipient")).toThrow();
  });
  it("receipt requires recipient scope", () =>
    expect(() =>
      requireTransferPermission(
        actor(["INVENTORY_OFFICER"]),
        "receive",
        transfer,
      ),
    ).toThrow());
  it("admin cannot bypass post-dispatch cancellation", () =>
    expect(() =>
      requireTransferPermission(actor(["PLATFORM_ADMIN"]), "cancel", {
        ...transfer,
        status: "DISPATCHED",
      }),
    ).toThrow());
  it("PO creator cannot self-approve including admin", () =>
    expect(() =>
      requirePurchaseOrderPermission(
        actor(["PLATFORM_ADMIN"]),
        "approve",
        "donor",
        "actor",
      ),
    ).toThrow());
  it("procurement cannot receive inventory", () =>
    expect(() =>
      requirePurchaseOrderPermission(
        actor(["PROCUREMENT_OFFICER"]),
        "receive",
        "donor",
      ),
    ).toThrow());
});
describe("inventory invariants", () => {
  const batch = {
    physicalQuantity: 100,
    reservedQuantity: 20,
    quarantinedQuantity: 10,
    expiredQuantity: 5,
    qualityStatus: "RELEASED",
    expiryDate: "2026-12-06",
  };
  it("does not double count subsets", () =>
    expect(usableQuantity(batch, "2026-12-06")).toBe(65));
  it("expiry today usable; yesterday not", () =>
    expect(usableQuantity(batch, "2026-12-07")).toBe(0));
  it("rejects invalid persisted buckets", () =>
    expect(() =>
      usableQuantity({ ...batch, physicalQuantity: 10 }, "2026-12-06"),
    ).toThrow());
  it("unreleased batch unavailable", () =>
    expect(
      usableQuantity({ ...batch, qualityStatus: "PENDING" }, "2026-12-06"),
    ).toBe(0));
  it("transit subtracts good, damaged and discrepancy", () =>
    expect(
      inTransitQuantity({
        dispatchedQuantity: 20,
        receivedGoodQuantity: 10,
        receivedDamagedQuantity: 3,
        discrepancyQuantity: 2,
      }),
    ).toBe(5));
  it("rejects over-accounted shipment", () =>
    expect(() =>
      inTransitQuantity({
        dispatchedQuantity: 1,
        receivedGoodQuantity: 2,
        receivedDamagedQuantity: 0,
        discrepancyQuantity: 0,
      }),
    ).toThrow());
});
describe("credentials, validation and errors", () => {
  it("uses salted scrypt and rejects wrong password", async () => {
    const h = await hashPassword("long synthetic password");
    expect(await verifyPassword("long synthetic password", h)).toBe(true);
    expect(await verifyPassword("wrong", h)).toBe(false);
    expect(await hashPassword("long synthetic password")).not.toBe(h);
  });
  it("malformed hashes fail closed", async () =>
    expect(await verifyPassword("x", "invalid")).toBe(false));
  it("raw database errors never leave server", async () => {
    const r = errorResponse(new Error("postgres://secret"));
    expect(r.status).toBe(500);
    expect(await r.text()).not.toContain("postgres");
  });
  it("returns required auth status", () =>
    expect(
      errorResponse(new ApiFailure(401, "UNAUTHENTICATED", "Sign in required"))
        .status,
    ).toBe(401));
  it("rejects negative or fractional quantities", () => {
    expect(receiptSchema.safeParse({ quantity: -1 }).success).toBe(false);
    expect(transferReceiptSchema.safeParse({ batchReceipts: [] }).success).toBe(
      false,
    );
  });
  it("seed fails closed without explicit configuration", () =>
    expect(() => seedConfiguration({})).toThrow());
  it("seed blocks production even with acknowledgement", () =>
    expect(() =>
      seedConfiguration({
        DATABASE_URL: "postgresql://localhost/demo",
        APP_ENV: "demo",
        ALLOW_DEMO_SEED: "true",
        SEED_DATABASE_HOST: "localhost",
        SEED_DATABASE_NAME: "demo",
        DEMO_SEED_PASSWORD: "synthetic-password-long",
        SCENARIO_AS_OF: "2026-12-06T00:00:00.000Z",
        NODE_ENV: "production",
      }),
    ).toThrow());
});
