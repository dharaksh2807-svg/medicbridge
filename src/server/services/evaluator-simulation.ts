import "server-only";
import {
  runWhatIfSimulation,
  type SimulationWorldSnapshot,
} from "@/domain/simulation";
import { addDaysIsoDate } from "@/domain/forecasting";
import type { Clock } from "@/server/clock";

/** Fixed illustrative fixture, independent of stored inventory. No database or provider access. */
export function evaluatorSimulationExample(clock: Clock) {
  const asOf = clock.now().toISOString();
  const day = asOf.slice(0, 10);
  const facilityId = "00000000-0000-4000-8000-000000000001";
  const medicineId = "00000000-0000-4000-8000-000000000101";
  const snapshot: SimulationWorldSnapshot = {
    asOf,
    asOfFacilityDate: day,
    facilities: [
      {
        id: facilityId,
        code: "ILLUSTRATIVE-A",
        name: "Illustrative synthetic facility",
        type: "HOSPITAL",
        status: "ACTIVE",
        timezone: "UTC",
        latitude: null,
        longitude: null,
        address: null,
        storageCapabilities: ["AMBIENT"],
      },
    ],
    medicines: [
      {
        id: medicineId,
        canonicalCode: "ILLUSTRATIVE-X",
        genericName: "Synthetic Medicine X",
        displayName: "Synthetic Medicine X",
        strength: "500mg",
        dosageForm: "TABLET",
        unitOfMeasure: "TABLET",
        category: "SYNTHETIC",
        criticality: "NORMAL",
        storageRequirements: ["AMBIENT"],
        active: true,
      },
    ],
    batches: [
      {
        id: "00000000-0000-4000-8000-000000000301",
        facilityId,
        medicineId,
        batchNumber: "ILLUSTRATIVE-BATCH",
        expiryDate: addDaysIsoDate(day, 180),
        qualityStatus: "RELEASED",
        physicalQuantity: 100,
        usableAvailableQuantity: 100,
        reservedQuantity: 0,
        quarantinedQuantity: 0,
        expiredQuantity: 0,
      },
    ],
    demandSeries: [
      {
        facilityId,
        medicineId,
        consumptionHistory: Array.from({ length: 60 }, (_, i) => ({
          date: addDaysIsoDate(day, i - 60),
          quantityConsumed: 5,
          provenance: "SIMULATED",
        })),
      },
    ],
    stockPolicies: [
      {
        facilityId,
        medicineId,
        safetyStockQuantity: 10,
        reviewPeriodDays: 7,
        minRemainingShelfLifeAtArrivalDays: 7,
      },
    ],
    inboundSupplies: [],
    routes: [],
    supplierMedicines: [],
  };
  return runWhatIfSimulation({
    name: "Illustrative demand doubles from 5 to 10 units per day",
    baselineSnapshot: snapshot,
    scenarios: [{ type: "DEMAND_INCREASE", multiplier: 2 }],
  });
}
