import { describe, expect, it } from "vitest";
import { resolveSimulationScenarios } from "@/server/services/simulations";
import {
  applyScenariosToSnapshot,
  type SimulationWorldSnapshot,
} from "@/domain/simulation";
const transfer = {
  referenceId: "TRF-A",
  sourceType: "TRANSFER" as const,
  facilityId: "facility-a",
  medicineId: "medicine-a",
  quantity: 40,
  expectedArrivalAt: "2026-12-07T00:00:00.000Z",
  isConfirmed: true,
};
const supplies = [
  transfer,
  { ...transfer, referenceId: "TRF-B", facilityId: "facility-b" },
  { ...transfer, referenceId: "PO-C", sourceType: "PURCHASE_ORDER" as const },
];
describe("validated partial-receipt simulation adapter", () => {
  it("resolves multiple public reference selectors into the domain inputs and leaves other scenarios intact", () => {
    const demand = { type: "DEMAND_INCREASE" as const, multiplier: 2 };
    expect(
      resolveSimulationScenarios(
        [
          demand,
          {
            type: "TRANSFER_PARTIAL_RECEIPT",
            referenceIds: ["TRF-A", "TRF-B"],
            receivedRatio: 0.5,
          },
        ],
        supplies,
      ),
    ).toEqual([
      demand,
      {
        type: "TRANSFER_PARTIAL_RECEIPT",
        transferReferenceId: "TRF-A",
        receivedRatio: 0.5,
        label: undefined,
      },
      {
        type: "TRANSFER_PARTIAL_RECEIPT",
        transferReferenceId: "TRF-B",
        receivedRatio: 0.5,
        label: undefined,
      },
    ]);
  });
  it("applies facility and medicine filters to the already scoped confirmed transfers", () => {
    expect(
      resolveSimulationScenarios(
        [
          {
            type: "TRANSFER_PARTIAL_RECEIPT",
            receivedRatio: 0,
            facilityIds: ["facility-a"],
            medicineIds: ["medicine-a"],
          },
        ],
        supplies,
      ),
    ).toEqual([
      {
        type: "TRANSFER_PARTIAL_RECEIPT",
        transferReferenceId: "TRF-A",
        receivedRatio: 0,
        label: undefined,
      },
    ]);
  });
  it.each([
    { referenceIds: ["foreign-transfer"] },
    { referenceIds: ["TRF-A", "foreign-transfer"] },
    { referenceIds: [] },
  ])(
    "rejects unavailable selectors without revealing foreign records",
    ({ referenceIds }) => {
      expect(() =>
        resolveSimulationScenarios(
          [
            {
              type: "TRANSFER_PARTIAL_RECEIPT",
              referenceIds,
              receivedRatio: 0.5,
            },
          ],
          supplies,
        ),
      ).toThrow(
        "No authorized transfer matches the partial-receipt selection.",
      );
    },
  );
  it("uses the unchanged domain engine on a clone and preserves the operational snapshot", () => {
    const baseline: SimulationWorldSnapshot = {
      asOf: "2026-12-06T00:00:00.000Z",
      facilities: [],
      medicines: [],
      batches: [],
      demandSeries: [],
      stockPolicies: [],
      inboundSupplies: [transfer],
      routes: [],
      supplierMedicines: [],
    };
    const resolved = resolveSimulationScenarios(
      [{ type: "TRANSFER_PARTIAL_RECEIPT", receivedRatio: 0.5 }],
      baseline.inboundSupplies,
    );
    const result = applyScenariosToSnapshot(baseline, resolved);
    expect(result.snapshot.inboundSupplies[0].quantity).toBe(20);
    expect(baseline.inboundSupplies[0].quantity).toBe(40);
  });
});
