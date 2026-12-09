import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchBatchById,
  fetchFacilities,
  fetchFacilityInventory,
  fetchFacilityLedger,
  fetchFacilityMedicineBatches,
  fetchMedicineById,
  fetchMedicines,
  postBatchQuarantine,
  postBatchReleaseQuarantine,
  postInventoryAdjustment,
  postInventoryConsumption,
  postInventoryReceipt,
} from "@/components/inventory/api-client";
import {
  fetchTransferDetail,
  fetchTransfers,
  submitTransfer,
} from "@/components/transfers/api-client";
import {
  createPurchaseOrderRequest,
  fetchProcurementCatalogue,
  fetchProcurementDetail,
  fetchProcurementRecommendations,
  generateProcurementRecommendations,
  normalizeProcurementRecommendation,
  fetchPurchaseOrders,
  receivePurchaseOrderLines,
  transitionPurchaseOrderRequest,
} from "@/components/procurement/api-client";
import type { BatchDTO, TransferDTO } from "@/contracts/dto";
import type { PurchaseOrderDTO } from "@/contracts/core";
import { submitRecommendationForApproval } from "@/components/redistribution/api-client";

const ID = "10000000-0000-4000-8000-000000000001";
const DONOR_ID = "10000000-0000-4000-8000-000000000002";
const MEDICINE_ID = "10000000-0000-4000-8000-000000000003";
const AS_OF = "2026-12-06T00:00:00.000Z";
const batch: BatchDTO = {
  id: ID,
  facilityId: DONOR_ID,
  medicineId: MEDICINE_ID,
  batchNumber: "SYNTHETIC-1",
  expiryDate: "2027-06-01",
  qualityStatus: "RELEASED",
  physicalQuantity: 20,
  reservedQuantity: 0,
  quarantinedQuantity: 0,
  expiredQuantity: 0,
  usableAvailableQuantity: 20,
};
const transfer: TransferDTO = {
  id: ID,
  code: "TRF-1",
  donorFacilityId: DONOR_ID,
  recipientFacilityId: ID,
  medicineId: MEDICINE_ID,
  status: "PENDING_APPROVAL",
  proposedQuantity: 20,
  approvedQuantity: null,
  dispatchedQuantity: null,
  receivedQuantity: 0,
  requiredBy: null,
  estimatedArrivalAt: null,
};
const order: PurchaseOrderDTO = {
  id: ID,
  facilityId: DONOR_ID,
  supplierId: ID,
  status: "DRAFT",
  currency: "INR",
  subtotalMinor: 1000,
  createdById: ID,
  approvedById: null,
  expectedDeliveryAt: null,
  orderedAt: null,
  lines: [
    {
      id: ID,
      medicineId: MEDICINE_ID,
      quantityOrdered: 10,
      quantityReceived: 0,
      unitCostMinor: 100,
      packSizeSnapshot: 1,
    },
  ],
  provenance: "SYNTHETIC",
};
const scope = {
  userId: ID,
  roles: ["PLATFORM_ADMIN" as const],
  facilityIds: [],
  isAdmin: true,
  scenarioAsOf: AS_OF,
};
const quarantineInput = {
  quantity: 1,
  reason: "Inspection",
  idempotencyKey: "inspect-0001",
};
const createOrderInput = {
  facilityId: DONOR_ID,
  supplierId: ID,
  medicineId: MEDICINE_ID,
  quantity: 10,
  unitCostMinor: 100,
  reason: "Replenish",
  idempotencyKey: "order-0001",
};
afterEach(() => vi.unstubAllGlobals());

describe("inventory response boundaries", () => {
  const readers = [
    () => fetchMedicines(),
    () => fetchFacilities(),
    () => fetchMedicineById(MEDICINE_ID),
    () => fetchFacilityInventory(DONOR_ID),
    () => fetchFacilityMedicineBatches(DONOR_ID, MEDICINE_ID),
    () => fetchBatchById(ID),
    () => fetchFacilityLedger(DONOR_ID),
    () => postBatchQuarantine(ID, quarantineInput),
    () => postBatchReleaseQuarantine(ID, quarantineInput),
    () =>
      postInventoryReceipt({
        ...quarantineInput,
        facilityId: DONOR_ID,
        medicineId: MEDICINE_ID,
        batchNumber: "SYNTHETIC-2",
        expiryDate: "2027-06-01",
      }),
    () =>
      postInventoryConsumption({
        ...quarantineInput,
        facilityId: DONOR_ID,
        medicineId: MEDICINE_ID,
        batchAllocations: [{ batchId: ID, quantity: 1 }],
        consumedAt: AS_OF,
      }),
    () =>
      postInventoryAdjustment({
        ...quarantineInput,
        facilityId: DONOR_ID,
        batchId: ID,
        quantityDelta: 1,
      }),
  ];
  it.each(readers.map((read, index) => ({ read, index })))(
    "rejects null success at entry point $index through the existing result union",
    async ({ read }) => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => Response.json(null)),
      );
      expect(await read()).toMatchObject({
        ok: false,
        status: 502,
        unmountedRoute: false,
        error: { code: "INVALID_RESPONSE" },
      });
    },
  );
  it.each([
    { ...batch, usableAvailableQuantity: "20" },
    { ...batch, reservedQuantity: -1 },
    { ...batch, expiryDate: null },
    { id: ID },
  ])("rejects incomplete or invalid batch fields", async (data) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ data })),
    );
    expect(await fetchBatchById(ID)).toMatchObject({
      ok: false,
      error: { code: "INVALID_RESPONSE" },
    });
  });
  it.each([new Response("<html>upstream error</html>"), new Response("{")])(
    "rejects a non-JSON success without throwing a parser error",
    async (response) => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => response),
      );
      expect(await fetchBatchById(ID)).toMatchObject({
        ok: false,
        error: { code: "INVALID_RESPONSE" },
      });
    },
  );
  it("rejects malformed pagination rather than reporting an empty inventory", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          data: [],
          pagination: { page: 1, pageSize: 25, total: "unknown" },
        }),
      ),
    );
    expect(await fetchFacilityInventory(DONOR_ID)).toMatchObject({
      ok: false,
      error: { code: "INVALID_RESPONSE" },
    });
  });
  it("preserves valid batch metadata and the unpaginated batch-list contract", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          data: [batch],
          meta: { requestId: "batch-request" },
        }),
      ),
    );
    expect(
      await fetchFacilityMedicineBatches(DONOR_ID, MEDICINE_ID),
    ).toMatchObject({
      ok: true,
      source: "LIVE_API",
      data: { data: [batch], meta: { requestId: "batch-request" } },
    });
  });
  it("rejects invalid batch pagination even though unpaginated batch lists are supported", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          data: [batch],
          pagination: { page: 1, pageSize: 25, total: "unknown" },
        }),
      ),
    );
    expect(
      await fetchFacilityMedicineBatches(DONOR_ID, MEDICINE_ID),
    ).toMatchObject({
      ok: false,
      error: { code: "INVALID_RESPONSE" },
    });
  });
  it("sanitizes malformed request context in a structured error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          {
            error: {
              code: "FORBIDDEN",
              message: "Denied",
              requestId: { secret: "invalid" },
            },
          },
          { status: 403 },
        ),
      ),
    );
    expect(await fetchBatchById(ID)).toMatchObject({
      ok: false,
      status: 403,
      unmountedRoute: false,
      error: { code: "FORBIDDEN", message: "Denied", requestId: "http-403" },
    });
  });
});

describe("transfer state response boundaries", () => {
  it("validates the preferred items array when a second transfers array is also supplied", async () => {
    await expect(
      fetchTransfers({
        fetchImpl: async () =>
          Response.json({
            data: { items: [{}], transfers: [transfer] },
          }),
      }),
    ).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });
  it.each([
    null,
    {},
    { ...transfer, status: "APPROVED" },
    { ...transfer, proposedQuantity: "20" },
  ])(
    "rejects invalid mutation state instead of manufacturing PROPOSED or zero quantities",
    async (data) => {
      const fetchImpl = vi.fn(async () => Response.json({ data }));
      await expect(
        submitTransfer({ id: ID, idempotencyKey: "submit-0001", fetchImpl }),
      ).rejects.toMatchObject({ status: 502, code: "INVALID_RESPONSE" });
    },
  );
  it("rejects a malformed transfer list instead of showing an empty operational queue", async () => {
    await expect(
      fetchTransfers({ fetchImpl: async () => Response.json({ data: {} }) }),
    ).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });
  it("rejects a partial list item before metadata enrichment can supply plausible labels", async () => {
    await expect(
      fetchTransfers({
        fetchImpl: async () => Response.json({ data: [{ id: ID }] }),
      }),
    ).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });
  it("rejects null detail rather than creating a blank transfer", async () => {
    await expect(
      fetchTransferDetail({
        id: ID,
        fetchImpl: async () => Response.json({ data: null }),
      }),
    ).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });
  it("rejects malformed receipt balances inside an otherwise valid transfer", async () => {
    await expect(
      submitTransfer({
        id: ID,
        idempotencyKey: "submit-0001",
        fetchImpl: async () =>
          Response.json({
            data: {
              ...transfer,
              lines: [
                { id: ID, allocatedQuantity: 20, receivedGoodQuantity: "20" },
              ],
            },
          }),
      }),
    ).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });
  it.each([
    { ...transfer, transfer: { status: "INVALID" } },
    { ...transfer, data: null },
    {
      ...transfer,
      lines: [{ id: ID, allocatedQuantity: 20, dispatchedQuantity: 20 }],
    },
  ])(
    "validates the exact object consumed by transfer normalization",
    async (payload) => {
      await expect(
        submitTransfer({
          id: ID,
          idempotencyKey: "submit-0001",
          fetchImpl: async () => Response.json(payload),
        }),
      ).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
    },
  );
  it("preserves a valid mutation's nullable quantities and route provenance", async () => {
    const result = await submitTransfer({
      id: ID,
      idempotencyKey: "submit-0001",
      fetchImpl: async () =>
        Response.json({
          data: {
            ...transfer,
            routeSnapshot: {
              source: "CACHE",
              originalSource: "SIMULATED",
              roadDistanceKm: 12,
            },
          },
        }),
    });
    expect(result.transfer).toEqual(transfer);
    expect(result.routeSnapshot).toMatchObject({
      source: "CACHE",
      originalSource: "SIMULATED",
    });
  });
});

describe("purchase-order response boundaries", () => {
  it.each(["rejected", "network", "malformed"])(
    "identifies the saved order when submission is %s without asserting its current status",
    async (failure) => {
      const error = await createPurchaseOrderRequest({
        ...createOrderInput,
        submitImmediately: true,
        fetchImpl: async (url) => {
          if (!String(url).endsWith("/submit"))
            return Response.json({ data: order });
          if (failure === "network")
            throw new TypeError("Connection interrupted");
          if (failure === "malformed") return Response.json({ data: {} });
          return Response.json(
            {
              error: {
                code: "VALIDATION_ERROR",
                message: "Submission rejected",
                requestId: "submit-422",
                details: { field: "reason" },
              },
            },
            { status: 422 },
          );
        },
      }).catch((caught: unknown) => caught);
      expect(error).toMatchObject({
        code:
          failure === "rejected"
            ? "VALIDATION_ERROR"
            : failure === "network"
              ? "NETWORK_ERROR"
              : "INVALID_RESPONSE",
        message: expect.stringContaining("Submission could not be confirmed"),
        savedPurchaseOrder: order,
      });
      if (failure === "rejected") {
        expect(error).toMatchObject({
          status: 422,
          requestId: "submit-422",
          details: { field: "reason" },
        });
      }
    },
  );
  it("rejects an absent procurement list instead of reporting successful empty intelligence", async () => {
    await expect(
      fetchProcurementRecommendations({
        scope,
        fetchImpl: async () => Response.json({ data: {} }),
      }),
    ).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });
  it("rejects a missing generated result instead of manufacturing an empty recommendation set", async () => {
    await expect(
      generateProcurementRecommendations({
        scope,
        facilityId: DONOR_ID,
        fetchImpl: async () => Response.json({ data: null }),
      }),
    ).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });
  it("rejects incomplete procurement calculations instead of defaulting authoritative need to zero", () => {
    expect(() =>
      normalizeProcurementRecommendation({
        facilityId: DONOR_ID,
        medicineId: MEDICINE_ID,
      }),
    ).toThrow(expect.objectContaining({ code: "INVALID_RESPONSE" }));
  });
  it("does not submit a created order with an invalid identity", async () => {
    const requests: string[] = [];
    const fetchImpl: typeof fetch = async (url) => {
      requests.push(String(url));
      return Response.json({ data: { ...order, id: undefined } });
    };
    await expect(
      createPurchaseOrderRequest({
        ...createOrderInput,
        submitImmediately: true,
        fetchImpl,
      }),
    ).rejects.toMatchObject({ status: 502, code: "INVALID_RESPONSE" });
    expect(requests).toEqual(["/api/v1/purchase-orders"]);
  });
  it("keeps maximum-length create and submit idempotency keys distinct and stable across retries", async () => {
    const submittedKeys: string[] = [];
    const fetchImpl: typeof fetch = async (url, init) => {
      if (String(url).endsWith("/submit")) {
        submittedKeys.push(JSON.parse(String(init?.body)).idempotencyKey);
        return Response.json({ data: { ...order, status: "SUBMITTED" } });
      }
      return Response.json({ data: order });
    };
    const idempotencyKey = "a".repeat(128);
    for (let attempt = 0; attempt < 2; attempt++) {
      await createPurchaseOrderRequest({
        ...createOrderInput,
        idempotencyKey,
        submitImmediately: true,
        fetchImpl,
      });
    }
    await createPurchaseOrderRequest({
      ...createOrderInput,
      idempotencyKey: `${"a".repeat(127)}b`,
      submitImmediately: true,
      fetchImpl,
    });
    expect(submittedKeys[0]).not.toBe(idempotencyKey);
    expect(submittedKeys[0].length).toBeLessThanOrEqual(128);
    expect(submittedKeys[0]).toBe(submittedKeys[1]);
    expect(submittedKeys[0]).not.toBe(submittedKeys[2]);
  });
  it("reuses an already submitted order returned by an idempotent create retry", async () => {
    const requests: string[] = [];
    const result = await createPurchaseOrderRequest({
      ...createOrderInput,
      submitImmediately: true,
      idempotencyKey: "a".repeat(128),
      fetchImpl: async (url) => {
        requests.push(String(url));
        return Response.json({ data: { ...order, status: "APPROVED" } });
      },
    });
    expect(result.purchaseOrder.status).toBe("APPROVED");
    expect(result.submitted).toBe(true);
    expect(requests).toEqual(["/api/v1/purchase-orders"]);
  });
  it.each([
    null,
    { ...order, status: "RESERVED" },
    { ...order, lines: [null] },
  ])("rejects invalid state-action responses", async (data) => {
    await expect(
      transitionPurchaseOrderRequest({
        id: ID,
        action: "approve",
        reason: "Reviewed",
        idempotencyKey: "approve-0001",
        fetchImpl: async () => Response.json({ data }),
      }),
    ).rejects.toMatchObject({ status: 502, code: "INVALID_RESPONSE" });
  });
  it("rejects a malformed receipt result", async () => {
    await expect(
      receivePurchaseOrderLines({
        id: ID,
        lines: [],
        reason: "Received",
        idempotencyKey: "receive-0001",
        fetchImpl: async () =>
          Response.json({ data: { ...order, lines: [], subtotalMinor: null } }),
      }),
    ).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });
  it("rejects incomplete order-list entries before view construction", async () => {
    await expect(
      fetchPurchaseOrders({
        catalogue: { facilities: [], medicines: [], suppliers: [] },
        fetchImpl: async () =>
          Response.json({ data: [{ ...order, status: "INVALID" }] }),
      }),
    ).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });
  it("propagates catalogue validation failures instead of silently substituting an empty catalogue", async () => {
    await expect(
      fetchProcurementCatalogue(async () =>
        Response.json(
          {
            error: {
              code: "VALIDATION_ERROR",
              message: "Invalid catalogue query",
              requestId: "catalogue-422",
            },
          },
          { status: 422 },
        ),
      ),
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      requestId: "catalogue-422",
    });
  });
  it("requests a missing preferred recommendation only once before reporting not found", async () => {
    const requests: string[] = [];
    const fetchImpl: typeof fetch = async (url) => {
      requests.push(String(url));
      return Response.json(
        { error: { code: "NOT_FOUND", message: "Missing" } },
        { status: 404 },
      );
    };
    await expect(
      fetchProcurementDetail({
        id: ID,
        scope,
        preferredKind: "recommendation",
        fetchImpl,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(requests).toEqual([
      `/api/v1/procurement/recommendations/${ID}`,
      `/api/v1/purchase-orders/${ID}`,
    ]);
  });
});

it("keeps preview-mode transfer create and submit keys distinct at the contract length limit", async () => {
  const keys: string[] = [];
  await submitRecommendationForApproval({
    previewFixtures: true,
    recommendationId: ID,
    donorFacilityId: DONOR_ID,
    recipientFacilityId: ID,
    medicineId: MEDICINE_ID,
    proposedQuantity: 20,
    reason: "Synthetic preview",
    idempotencyKey: "a".repeat(128),
    fetchImpl: async (url, init) => {
      keys.push(JSON.parse(String(init?.body)).idempotencyKey);
      return Response.json({
        data: {
          ...transfer,
          status: String(url).endsWith("/submit")
            ? "PENDING_APPROVAL"
            : "PROPOSED",
        },
      });
    },
  });
  expect(keys).toHaveLength(2);
  expect(keys[0]).not.toBe(keys[1]);
});

it("reuses the current transfer returned by an idempotent proposal retry", async () => {
  const requests: string[] = [];
  const result = await submitRecommendationForApproval({
    previewFixtures: true,
    recommendationId: ID,
    donorFacilityId: DONOR_ID,
    recipientFacilityId: ID,
    medicineId: MEDICINE_ID,
    proposedQuantity: 20,
    reason: "Synthetic preview",
    idempotencyKey: "a".repeat(128),
    fetchImpl: async (url) => {
      requests.push(String(url));
      return Response.json({ data: transfer });
    },
  });
  expect(result.transfer.status).toBe("PENDING_APPROVAL");
  expect(requests).toEqual(["/api/v1/transfers"]);
});

it("reports a saved proposal when its submit endpoint fails instead of inventing PENDING_APPROVAL", async () => {
  await expect(
    submitRecommendationForApproval({
      previewFixtures: true,
      recommendationId: ID,
      donorFacilityId: DONOR_ID,
      recipientFacilityId: ID,
      medicineId: MEDICINE_ID,
      proposedQuantity: 20,
      reason: "Synthetic preview",
      idempotencyKey: "preview-0001",
      fetchImpl: async (url) =>
        String(url).endsWith("/submit")
          ? new Response(null, { status: 404 })
          : Response.json({ data: { ...transfer, status: "PROPOSED" } }),
    }),
  ).rejects.toMatchObject({
    code: "TRANSFER_SUBMISSION_UNAVAILABLE",
    details: { transferId: ID },
  });
});
