// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiFailure } from "@/server/api/errors";

const UUID_1 = "11111111-1111-4111-8111-111111111111";
const UUID_2 = "22222222-2222-4222-8222-222222222222";
const UUID_3 = "33333333-3333-4333-8333-333333333333";

const mocks = vi.hoisted(() => {
  const serviceReturn = {
    ok: true,
    id: "11111111-1111-4111-8111-111111111111",
    data: [],
    pagination: { page: 1, pageSize: 20, total: 0 },
  };
  return {
    requirePrincipal: vi.fn(),
    signIn: vi.fn(),
    redirect: vi.fn((url: string) => {
      throw new Error(`REDIRECT:${url}`);
    }),
    push: vi.fn(),
    serviceReturn,
    okFn: () => vi.fn(async () => serviceReturn),
  };
});

vi.mock("@/server/auth/session", () => ({
  requirePrincipal: mocks.requirePrincipal,
}));

vi.mock("@/server/db/client", () => ({
  getDb: () => ({
    facility: {
      findMany: vi.fn(async () => [
        { id: UUID_1, code: "FAC-1", name: "Central Facility" },
      ]),
    },
  }),
}));

vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  useRouter: () => ({ push: mocks.push }),
}));

vi.mock("next-auth/react", () => ({
  signIn: mocks.signIn,
}));

vi.mock("@/server/services/catalogue", () => ({
  listFacilities: mocks.okFn(),
  saveFacility: mocks.okFn(),
  getFacility: mocks.okFn(),
  listMedicines: mocks.okFn(),
  saveMedicine: mocks.okFn(),
  getMedicine: mocks.okFn(),
  listSuppliers: mocks.okFn(),
  saveSupplier: mocks.okFn(),
  getSupplier: mocks.okFn(),
}));
vi.mock("@/server/services/queries", () => ({
  dashboard: mocks.okFn(),
  listInventory: mocks.okFn(),
  listBatches: mocks.okFn(),
  listLedger: mocks.okFn(),
  listConsumption: mocks.okFn(),
}));
vi.mock("@/server/services/inventory", () => ({
  readBatch: mocks.okFn(),
  quarantineBatch: mocks.okFn(),
  releaseQuarantineBatch: mocks.okFn(),
  receiveInventory: mocks.okFn(),
  consumeInventory: mocks.okFn(),
  adjustInventory: mocks.okFn(),
}));
vi.mock("@/server/services/executive-dashboard", () => ({
  executiveDashboard: mocks.okFn(),
}));
vi.mock("@/server/services/explanations", () => ({
  generateDecisionExplanation: mocks.okFn(),
}));
vi.mock("@/server/services/intelligence", () => ({
  recalculateIntelligence: mocks.okFn(),
}));
vi.mock("@/server/services/intelligence-views", () => ({
  listEmergencyIntelligence: mocks.okFn(),
  listExpiryIntelligence: mocks.okFn(),
  listStockoutIntelligence: mocks.okFn(),
  stockoutIntelligenceDetail: mocks.okFn(),
}));
vi.mock("@/server/services/logistics-network", () => ({
  logisticsEstimate: mocks.okFn(),
  logisticsNetwork: mocks.okFn(),
}));
vi.mock("@/server/services/procurement", () => ({
  generateProcurementRecommendationsService: mocks.okFn(),
  getProcurementRecommendationById: mocks.okFn(),
  listProcurementRecommendations: mocks.okFn(),
}));
vi.mock("@/server/services/purchase-orders", () => ({
  listPurchaseOrders: mocks.okFn(),
  createPurchaseOrder: mocks.okFn(),
  getPurchaseOrder: mocks.okFn(),
  transitionPurchaseOrder: mocks.okFn(),
  receivePurchaseOrder: mocks.okFn(),
}));
vi.mock("@/server/services/redistribution", () => ({
  loadRedistribution: mocks.okFn(),
  generateRedistribution: mocks.okFn(),
  redistributionDetail: mocks.okFn(),
  revalidateRecommendation: mocks.okFn(),
}));
vi.mock("@/server/services/simulations", () => ({
  listSimulations: mocks.okFn(),
  executeSimulation: mocks.okFn(),
  getSimulationById: mocks.okFn(),
}));
vi.mock("@/server/services/transfers", () => ({
  listTransfers: mocks.okFn(),
  createTransfer: mocks.okFn(),
  getTransfer: mocks.okFn(),
  transitionTransfer: mocks.okFn(),
}));
vi.mock("@/components/simulation/simulator-client", () => ({
  SimulatorClient: ({
    facilities,
    canRunSimulation,
  }: {
    facilities: unknown[];
    canRunSimulation: boolean;
  }) => (
    <div data-testid="sim-mock">
      {facilities.length}:{String(canRunSimulation)}
    </div>
  ),
}));

import * as batchesQuarantine from "@/app/api/v1/batches/[batchId]/quarantine/route";
import * as batchesRelease from "@/app/api/v1/batches/[batchId]/release-quarantine/route";
import * as batchById from "@/app/api/v1/batches/[batchId]/route";
import * as dashboardExec from "@/app/api/v1/dashboard/executive/route";
import * as dashboardRoot from "@/app/api/v1/dashboard/route";
import * as explanationsRoute from "@/app/api/v1/explanations/route";
import * as facInventory from "@/app/api/v1/facilities/[facilityId]/inventory/route";
import * as facLedger from "@/app/api/v1/facilities/[facilityId]/ledger/route";
import * as facMedBatches from "@/app/api/v1/facilities/[facilityId]/medicines/[medicineId]/batches/route";
import * as facMedConsumption from "@/app/api/v1/facilities/[facilityId]/medicines/[medicineId]/consumption/route";
import * as facilityById from "@/app/api/v1/facilities/[facilityId]/route";
import * as facilitiesRoot from "@/app/api/v1/facilities/route";
import * as intelEmergency from "@/app/api/v1/intelligence/emergency/route";
import * as intelExpiry from "@/app/api/v1/intelligence/expiry/route";
import * as intelRecalc from "@/app/api/v1/intelligence/recalculate/route";
import * as intelStockoutDetail from "@/app/api/v1/intelligence/stockout/[facilityId]/[medicineId]/route";
import * as intelStockout from "@/app/api/v1/intelligence/stockout/route";
import * as invAdjustments from "@/app/api/v1/inventory/adjustments/route";
import * as invConsumption from "@/app/api/v1/inventory/consumption/route";
import * as invReceipts from "@/app/api/v1/inventory/receipts/route";
import * as logCost from "@/app/api/v1/logistics/cost-estimates/route";
import * as logNetwork from "@/app/api/v1/logistics/network/route";
import * as logRoute from "@/app/api/v1/logistics/route-estimates/route";
import * as logTransport from "@/app/api/v1/logistics/transport-estimates/route";
import * as medicineById from "@/app/api/v1/medicines/[id]/route";
import * as medicinesRoot from "@/app/api/v1/medicines/route";
import * as procRecById from "@/app/api/v1/procurement/recommendations/[id]/route";
import * as procRecGen from "@/app/api/v1/procurement/recommendations/generate/route";
import * as procRecRoot from "@/app/api/v1/procurement/recommendations/route";
import * as poApprove from "@/app/api/v1/purchase-orders/[id]/approve/route";
import * as poReceive from "@/app/api/v1/purchase-orders/[id]/receive/route";
import * as poById from "@/app/api/v1/purchase-orders/[id]/route";
import * as poSubmit from "@/app/api/v1/purchase-orders/[id]/submit/route";
import * as poRoot from "@/app/api/v1/purchase-orders/route";
import * as redRefresh from "@/app/api/v1/redistribution/recommendations/[id]/refresh/route";
import * as redRevalidate from "@/app/api/v1/redistribution/recommendations/[id]/revalidate/route";
import * as redById from "@/app/api/v1/redistribution/recommendations/[id]/route";
import * as redRoot from "@/app/api/v1/redistribution/recommendations/route";
import * as simById from "@/app/api/v1/simulations/[id]/route";
import * as simRoot from "@/app/api/v1/simulations/route";
import * as supplierById from "@/app/api/v1/suppliers/[id]/route";
import * as suppliersRoot from "@/app/api/v1/suppliers/route";
import * as trfApprove from "@/app/api/v1/transfers/[id]/approve/route";
import * as trfCancel from "@/app/api/v1/transfers/[id]/cancel/route";
import * as trfCloseExc from "@/app/api/v1/transfers/[id]/close-exception/route";
import * as trfDispatch from "@/app/api/v1/transfers/[id]/dispatch/route";
import * as trfExtend from "@/app/api/v1/transfers/[id]/extend-reservation/route";
import * as trfInTransit from "@/app/api/v1/transfers/[id]/in-transit/route";
import * as trfReceive from "@/app/api/v1/transfers/[id]/receive/route";
import * as trfReject from "@/app/api/v1/transfers/[id]/reject/route";
import * as trfById from "@/app/api/v1/transfers/[id]/route";
import * as trfSubmit from "@/app/api/v1/transfers/[id]/submit/route";
import * as trfRoot from "@/app/api/v1/transfers/route";
import LoginPage from "@/app/login/page";
import SimulatorPage from "@/app/(dashboard)/simulator/page";

function makeGetReq(path = "/api/v1/test") {
  return new Request(`http://localhost:3000${path}`, { method: "GET" });
}

function makeMutReq(method: "POST" | "PATCH", path = "/api/v1/test", body: unknown = {}) {
  return new Request(`http://localhost:3000${path}`, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function ctxParams(params: Record<string, string> = {}) {
  return { params: Promise.resolve(params) };
}

describe("Next.js API route handlers and page components", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requirePrincipal.mockResolvedValue({
      id: UUID_1,
      roles: ["PLATFORM_ADMIN"],
      facilityIds: [UUID_1, UUID_2],
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("dispatches all authenticated API v1 routes and returns structured responses & request headers", async () => {
    const getHandlers: Array<[string, (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>, Record<string, string>]> = [
      ["batches/[batchId]", batchById.GET, { batchId: UUID_1 }],
      ["dashboard/executive", dashboardExec.GET, {}],
      ["dashboard", dashboardRoot.GET, {}],
      ["facilities/[facilityId]/inventory", facInventory.GET, { facilityId: UUID_1 }],
      ["facilities/[facilityId]/ledger", facLedger.GET, { facilityId: UUID_1 }],
      ["facilities/[facilityId]/medicines/[medicineId]/batches", facMedBatches.GET, { facilityId: UUID_1, medicineId: UUID_2 }],
      ["facilities/[facilityId]/medicines/[medicineId]/consumption", facMedConsumption.GET, { facilityId: UUID_1, medicineId: UUID_2 }],
      ["facilities/[facilityId]", facilityById.GET, { facilityId: UUID_1 }],
      ["facilities", facilitiesRoot.GET, {}],
      ["intelligence/emergency", intelEmergency.GET, {}],
      ["intelligence/expiry", intelExpiry.GET, {}],
      ["intelligence/stockout/[facilityId]/[medicineId]", intelStockoutDetail.GET, { facilityId: UUID_1, medicineId: UUID_2 }],
      ["intelligence/stockout", intelStockout.GET, {}],
      ["logistics/network", logNetwork.GET, {}],
      ["medicines/[id]", medicineById.GET, { id: UUID_2 }],
      ["medicines", medicinesRoot.GET, {}],
      ["procurement/recommendations/[id]", procRecById.GET, { id: UUID_3 }],
      ["procurement/recommendations", procRecRoot.GET, {}],
      ["purchase-orders/[id]", poById.GET, { id: UUID_3 }],
      ["purchase-orders", poRoot.GET, {}],
      ["redistribution/recommendations/[id]", redById.GET, { id: UUID_3 }],
      ["redistribution/recommendations", redRoot.GET, {}],
      ["simulations/[id]", simById.GET, { id: UUID_3 }],
      ["simulations", simRoot.GET, {}],
      ["suppliers/[id]", supplierById.GET, { id: UUID_3 }],
      ["suppliers", suppliersRoot.GET, {}],
      ["transfers/[id]", trfById.GET, { id: UUID_3 }],
      ["transfers", trfRoot.GET, {}],
    ];

    for (const [name, handler, params] of getHandlers) {
      const res = await handler(makeGetReq(`/api/v1/${name}`), ctxParams(params));
      expect(res.status, `${name} GET status`).toBe(200);
      expect(res.headers.get("X-Request-Id")).toBeTruthy();
    }

    const mutHandlers: Array<[string, "POST" | "PATCH", (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>, Record<string, string>]> = [
      ["batches/[batchId]/quarantine", "POST", batchesQuarantine.POST, { batchId: UUID_1 }],
      ["batches/[batchId]/release-quarantine", "POST", batchesRelease.POST, { batchId: UUID_1 }],
      ["explanations", "POST", explanationsRoute.POST, {}],
      ["facilities/[facilityId]", "PATCH", facilityById.PATCH, { facilityId: UUID_1 }],
      ["facilities", "POST", facilitiesRoot.POST, {}],
      ["intelligence/recalculate", "POST", intelRecalc.POST, {}],
      ["inventory/adjustments", "POST", invAdjustments.POST, {}],
      ["inventory/consumption", "POST", invConsumption.POST, {}],
      ["inventory/receipts", "POST", invReceipts.POST, {}],
      ["logistics/cost-estimates", "POST", logCost.POST, {}],
      ["logistics/route-estimates", "POST", logRoute.POST, {}],
      ["logistics/transport-estimates", "POST", logTransport.POST, {}],
      ["medicines/[id]", "PATCH", medicineById.PATCH, { id: UUID_2 }],
      ["medicines", "POST", medicinesRoot.POST, {}],
      ["procurement/recommendations/generate", "POST", procRecGen.POST, {}],
      ["purchase-orders/[id]/approve", "POST", poApprove.POST, { id: UUID_3 }],
      ["purchase-orders/[id]/receive", "POST", poReceive.POST, { id: UUID_3 }],
      ["purchase-orders/[id]/submit", "POST", poSubmit.POST, { id: UUID_3 }],
      ["purchase-orders", "POST", poRoot.POST, {}],
      ["redistribution/recommendations/[id]/refresh", "POST", redRefresh.POST, { id: UUID_3 }],
      ["redistribution/recommendations/[id]/revalidate", "POST", redRevalidate.POST, { id: UUID_3 }],
      ["redistribution/recommendations", "POST", redRoot.POST, {}],
      ["simulations", "POST", simRoot.POST, {}],
      ["suppliers/[id]", "PATCH", supplierById.PATCH, { id: UUID_3 }],
      ["suppliers", "POST", suppliersRoot.POST, {}],
      ["transfers/[id]/approve", "POST", trfApprove.POST, { id: UUID_3 }],
      ["transfers/[id]/cancel", "POST", trfCancel.POST, { id: UUID_3 }],
      ["transfers/[id]/close-exception", "POST", trfCloseExc.POST, { id: UUID_3 }],
      ["transfers/[id]/dispatch", "POST", trfDispatch.POST, { id: UUID_3 }],
      ["transfers/[id]/extend-reservation", "POST", trfExtend.POST, { id: UUID_3 }],
      ["transfers/[id]/in-transit", "POST", trfInTransit.POST, { id: UUID_3 }],
      ["transfers/[id]/receive", "POST", trfReceive.POST, { id: UUID_3 }],
      ["transfers/[id]/reject", "POST", trfReject.POST, { id: UUID_3 }],
      ["transfers/[id]/submit", "POST", trfSubmit.POST, { id: UUID_3 }],
      ["transfers", "POST", trfRoot.POST, {}],
    ];

    for (const [name, method, handler, params] of mutHandlers) {
      const res = await handler(makeMutReq(method, `/api/v1/${name}`), ctxParams(params));
      expect([200, 201], `${name} ${method} status`).toContain(res.status);
    }

    // Verify endpoint security & validation rejections on real route handlers
    const badParamRes = await batchById.GET(makeGetReq(), ctxParams({ batchId: "not-uuid" }));
    expect(badParamRes.status).toBe(422);

    const crossSiteRes = await facilitiesRoot.POST(
      new Request("http://localhost:3000/api/v1/facilities", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "sec-fetch-site": "cross-site",
        },
        body: "{}",
      }),
      ctxParams(),
    );
    expect(crossSiteRes.status).toBe(403);

    mocks.requirePrincipal.mockRejectedValueOnce(new ApiFailure(401, "UNAUTHENTICATED", "Sign in"));
    const unauthRes = await facilitiesRoot.GET(makeGetReq(), ctxParams());
    expect(unauthRes.status).toBe(401);
  });

  it("renders LoginPage (success + error alert states) and SimulatorPage SSR (auth + redirect)", async () => {
    mocks.signIn.mockResolvedValueOnce({ ok: false });
    render(<LoginPage />);

    const emailInput = screen.getByLabelText(/Email/i) as HTMLInputElement;
    const passInput = screen.getByLabelText(/Password/i) as HTMLInputElement;
    fireEvent.change(emailInput, { target: { value: "admin@demo.invalid" } });
    fireEvent.change(passInput, { target: { value: "secret" } });
    fireEvent.submit(emailInput.closest("form")!);

    expect(await screen.findByRole("alert")).toBeTruthy();

    mocks.signIn.mockResolvedValueOnce({ ok: true });
    fireEvent.submit(emailInput.closest("form")!);
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/dashboard"));

    cleanup();

    const simTree = await SimulatorPage();
    render(simTree);
    expect(screen.getByTestId("sim-mock").textContent).toBe("1:true");

    mocks.requirePrincipal.mockRejectedValueOnce(new ApiFailure(401, "UNAUTHENTICATED", "No session"));
    await expect(SimulatorPage()).rejects.toThrow("REDIRECT:/login");
  });
});
