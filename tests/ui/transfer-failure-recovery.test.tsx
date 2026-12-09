// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { makeTransferView } from "../fixtures/transfer-view";
import {
  ApproveTransferModal,
  CancelOrExceptionModal,
  ReceiveTransferModal,
} from "@/components/transfers/transfer-modals";
import { TransferDetailClient } from "@/components/transfers/transfer-detail-client";
import type { TransferActorScope } from "@/components/transfers/types";

vi.mock("@/components/facilities/shell-sync-bridge", () => ({
  ShellSyncBridge: () => null,
}));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
const record = (status: Parameters<typeof makeTransferView>[2]) =>
  makeTransferView(
    "11111111-1111-4111-8111-111111111111",
    "TRF-RECOVERY",
    status,
  );
const json = (data: unknown, status = 200) => Response.json(data, { status });
const failure = () =>
  json(
    {
      error: {
        code: "STOCK_CHANGED",
        message: "Stock changed. Refresh before approval.",
        requestId: "safe-request-id",
      },
    },
    409,
  );

describe("transfer failure recovery and guarded operator input", () => {
  it("blocks invalid approval quantities and retains the same idempotency key for an unchanged retry", async () => {
    const pending = record("PENDING_APPROVAL");
    const confirmed = vi.fn();
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(failure())
      .mockResolvedValue(
        json({
          data: {
            ...pending.transfer,
            status: "RESERVED",
            approvedQuantity: 12,
          },
        }),
      );
    render(
      <ApproveTransferModal
        record={pending}
        onClose={vi.fn()}
        onConfirmed={confirmed}
        fetchImpl={fetch}
      />,
    );
    const quantity = screen.getByLabelText(/Approved Quantity/);
    const submit = screen.getByRole("button", {
      name: "Approve & Reserve Stock",
    });
    fireEvent.change(quantity, { target: { value: "0" } });
    expect(submit.hasAttribute("disabled")).toBe(true);
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.change(quantity, { target: { value: "12" } });
    expect(screen.getByText(/Partial approval:/)).toBeTruthy();
    fireEvent.click(submit);
    await screen.findByText(/Stock changed\. Refresh/);
    expect(confirmed).not.toHaveBeenCalled();
    fireEvent.click(submit);
    await waitFor(() => expect(confirmed).toHaveBeenCalledTimes(1));
    const bodies = fetch.mock.calls.map(([, init]) =>
      JSON.parse(String(init?.body)),
    );
    expect(bodies[0].approvedQuantity).toBe(12);
    expect(bodies[1].idempotencyKey).toBe(bodies[0].idempotencyKey);
    expect(confirmed.mock.calls[0][0].transfer.status).toBe("RESERVED");
  });

  it("reports transport failures without confirming an optimistic stock change", async () => {
    const confirmed = vi.fn();
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockRejectedValue(new TypeError("Connection unavailable"));
    render(
      <ApproveTransferModal
        record={record("PENDING_APPROVAL")}
        onClose={vi.fn()}
        onConfirmed={confirmed}
        fetchImpl={fetch}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Approve & Reserve Stock" }),
    );
    await screen.findByText("Connection unavailable");
    expect(confirmed).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("blocks over-receipt and submits verified partial good/damaged quantities", async () => {
    const transit = record("IN_TRANSIT");
    const confirmed = vi.fn();
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(
        json({
          data: {
            ...transit.transfer,
            status: "PARTIALLY_RECEIVED",
            receivedQuantity: 13,
          },
        }),
      );
    render(
      <ReceiveTransferModal
        record={transit}
        onClose={vi.fn()}
        onConfirmed={confirmed}
        fetchImpl={fetch}
      />,
    );
    const good = screen.getByLabelText(/Good Units/);
    const damaged = screen.getByLabelText(/Damaged Units/);
    fireEvent.change(good, { target: { value: "41" } });
    expect(
      screen
        .getByRole("button", { name: /Confirm.*Receipt/ })
        .hasAttribute("disabled"),
    ).toBe(true);
    fireEvent.change(good, { target: { value: "10" } });
    fireEvent.change(damaged, { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: /Confirm.*Receipt/ }));
    await waitFor(() => expect(confirmed).toHaveBeenCalledTimes(1));
    const body = JSON.parse(String(fetch.mock.calls[0][1]?.body));
    expect(body.verified).toBe(true);
    expect(body.batchReceipts).toEqual([
      {
        transferLineBatchId: transit.lineBatches[0].id,
        goodQuantity: 10,
        damagedQuantity: 3,
      },
    ]);
    expect(body.receiptReference).toMatch(/^DEL-TRF-RECOVERY-/);
    expect(confirmed.mock.calls[0][1]).toMatch(/27 units remain open/);
  });

  it.each(["cancel", "close-exception"] as const)(
    "requires an audit reason and preserves failure state for %s",
    async (mode) => {
      const confirmed = vi.fn();
      const fetch = vi
        .fn<typeof globalThis.fetch>()
        .mockResolvedValue(
          json(
            {
              error: {
                code: "FORBIDDEN",
                message: "Operator scope denied",
                requestId: "scope-request",
              },
            },
            403,
          ),
        );
      render(
        <CancelOrExceptionModal
          mode={mode}
          record={record(mode === "cancel" ? "RESERVED" : "IN_TRANSIT")}
          onClose={vi.fn()}
          onConfirmed={confirmed}
          fetchImpl={fetch}
        />,
      );
      const submit = screen.getByRole("button", {
        name:
          mode === "cancel"
            ? "Confirm Cancellation"
            : "Confirm Exception Closure",
      });
      expect(submit.hasAttribute("disabled")).toBe(true);
      fireEvent.change(screen.getByLabelText(/Mandatory Audit Reason/), {
        target: { value: "Verified operational exception" },
      });
      fireEvent.click(submit);
      await screen.findByText("Operator scope denied");
      expect(confirmed).not.toHaveBeenCalled();
      expect(screen.getByRole("dialog")).toBeTruthy();
      const body = JSON.parse(String(fetch.mock.calls[0][1]?.body));
      expect(body.reason).toBe("Verified operational exception");
      if (mode === "close-exception")
        expect(body.discrepancies).toEqual([
          {
            transferLineBatchId: record("IN_TRANSIT").lineBatches[0].id,
            quantity: 40,
          },
        ]);
    },
  );

  it("recovers a missing transfer after retry and renders the authoritative record", async () => {
    const pending = record("PENDING_APPROVAL");
    const scope: TransferActorScope = {
      userId: "55555555-5555-4555-8555-555555555555",
      roles: ["PLATFORM_ADMIN"],
      facilityIds: [],
      isAdmin: true,
      scenarioAsOf: "2026-12-06T00:00:00.000Z",
    };
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        json(
          {
            error: {
              code: "NOT_FOUND",
              message: "Transfer unavailable",
              requestId: "missing-request",
            },
          },
          404,
        ),
      )
      .mockResolvedValue(json({ data: pending }));
    render(
      <TransferDetailClient
        transferId={pending.transfer.id}
        actorScope={scope}
        facilities={[]}
        fetchImpl={fetch}
      />,
    );
    await screen.findByText(/Transfer unavailable/);
    fireEvent.click(screen.getByRole("button", { name: /Retry|Try Again/i }));
    await screen.findByRole("heading", { name: /TRF-RECOVERY/ });
    expect(fetch.mock.calls.length).toBeGreaterThanOrEqual(2);
  });
});
