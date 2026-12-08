import { describe, expect, it } from "vitest";
import {
  DEFAULT_TRANSPORT_COST_CONFIG,
  SYNTHETIC_TRANSPORT_PRICING_PROFILES,
  TransportCostConfigValidationError,
  calculateCostPerUnit,
  calculateDistanceCost,
  compareTransportCostOptions,
  createTransportCostConfig,
  evaluateTransportCost,
  formatMinorUnits,
  getSyntheticPricingProfile,
  roundToMinorUnit,
  type TransportCostInput,
  type TransportPricingProfileInput,
} from "@/domain/logistics/transport-cost";

function makeBaseInput(
  overrides: Partial<TransportCostInput> = {},
): TransportCostInput {
  return {
    evaluationId: "eval-ambient-001",
    currency: "INR",
    roadDistanceKm: 12.5,
    roadDistanceProvenance: "VERIFIED_QUOTE",
    deliveredQuantity: 100,
    pricingProfile: getSyntheticPricingProfile("AMBIENT_LIGHT_VAN"),
    requiresSpecialHandling: false,
    requiresColdChain: false,
    storageRequirement: "AMBIENT",
    estimatedTransitMinutes: 35,
    routeFeasible: true,
    additionalCharges: [],
    ...overrides,
  };
}

function makeVerifiedQuoteProfile(
  overrides: Partial<TransportPricingProfileInput> = {},
): TransportPricingProfileInput {
  return {
    id: "verified-carrier-quote-001",
    name: "Verified Carrier Quote — Ambient Van",
    vehicleType: "AMBIENT_LIGHT_VAN",
    currency: "INR",
    fixedVehicleMinor: 20000,
    ratePerKmMinor: 2000,
    handlingCostMinor: 5000,
    specialHandlingMinor: 4000,
    coldChainCostMinor: 0,
    supportsColdChain: false,
    maxUnitsPerTrip: 400,
    maxColdChainTransitMinutes: null,
    source: "VERIFIED_QUOTE",
    isSynthetic: false,
    isEligible: true,
    ...overrides,
  };
}

describe("Phase 3C — Transportation Cost Intelligence", () => {
  describe("Synthetic pricing configurations & config validation", () => {
    it("explicitly labels every built-in pricing profile as synthetic/simulated", () => {
      const profiles = Object.values(SYNTHETIC_TRANSPORT_PRICING_PROFILES);
      expect(profiles.length).toBe(4);
      for (const profile of profiles) {
        expect(profile.isSynthetic).toBe(true);
        expect(profile.source).toBe("CONFIGURED_SIMULATION");
        expect(profile.name).toContain("Synthetic");
        expect(profile.name).toContain("(Simulated)");
        expect(profile.currency).toBe("INR");
      }
    });

    it("rejects invalid engine configuration values", () => {
      expect(() =>
        createTransportCostConfig({ varianceTolerancePercent: -1 }),
      ).toThrow(TransportCostConfigValidationError);
      expect(() =>
        createTransportCostConfig({ varianceToleranceMinor: 12.5 }),
      ).toThrow(TransportCostConfigValidationError);
      expect(() =>
        createTransportCostConfig({
          currencyMinorUnitDecimals: { inr: 2 },
        }),
      ).toThrow(TransportCostConfigValidationError);
    });
  });

  describe("1–6. Core cost calculations & breakdown", () => {
    it("computes distance, fixed trip, handling, total cost, unit cost, breakdown, and DTO accurately", () => {
      const result = evaluateTransportCost(makeBaseInput());

      // Synthetic Ambient Light Van:
      // fixed=15000, distance=12.5*1800=22500, handling=5000, special=0, cold=0, additional=0
      // total = 42500 paise (INR 425.00), qty = 100 -> 425 paise/unit (INR 4.25)
      expect(result.eligible).toBe(true);
      expect(result.eligibilityStatus).toBe("ELIGIBLE");
      expect(result.isSyntheticPricing).toBe(true);
      expect(result.distanceCost.amountMinor).toBe(22500);
      expect(result.fixedTripCharges.fixedVehicleMinor).toBe(15000);
      expect(result.fixedTripCharges.handlingCostMinor).toBe(5000);
      expect(result.fixedTripCharges.subtotalMinor).toBe(20000);
      expect(result.specialHandling.amountMinor).toBe(0);
      expect(result.specialHandling.applied).toBe(false);
      expect(result.coldChain.amountMinor).toBe(0);
      expect(result.coldChain.applied).toBe(false);
      expect(result.additionalCharges.totalMinor).toBe(0);
      expect(result.totalEstimatedCostMinor).toBe(42500);
      expect(result.unitCost.costPerUnitMinor).toBe(425);
      expect(result.unitCost.formattedCostPerUnit).toBe("INR 4.25");
      expect(result.breakdown.formattedTotalCost).toBe("INR 425.00");
      expect(result.breakdown.items).toHaveLength(6);

      // DTO contract alignment
      expect(result.dto).toEqual({
        currency: "INR",
        fixedVehicleMinor: 15000,
        distanceCostMinor: 22500,
        handlingCostMinor: 5000,
        specialHandlingMinor: 0,
        coldChainCostMinor: 0,
        totalCostMinor: 42500,
        costPerUnitMinor: 425,
        source: "CONFIGURED_SIMULATION",
      });
    });

    it("applies special handling, cold-chain charges, and itemized additional charges together", () => {
      const result = evaluateTransportCost(
        makeBaseInput({
          roadDistanceKm: 10,
          deliveredQuantity: 50,
          pricingProfile: getSyntheticPricingProfile("COLD_CHAIN_VAN"),
          requiresSpecialHandling: true,
          requiresColdChain: true,
          storageRequirement: "REFRIGERATED_2_8C",
          estimatedTransitMinutes: 60,
          additionalCharges: [
            {
              code: "HIGHWAY_TOLL",
              label: "Expressway Toll",
              amountMinor: 7500,
              currency: "INR",
              category: "TOLL",
            },
            {
              code: "TEMP_LOGGER",
              label: "Temp Logger Calibration",
              amountMinor: 2500,
              currency: "INR",
              category: "OTHER",
            },
          ],
        }),
      );

      // Cold-Chain Van: fixed=35000, distance=10*3000=30000, handling=8000,
      // special=2500, coldChain=20000, additional=10000 -> total=105500
      expect(result.eligible).toBe(true);
      expect(result.specialHandling.applied).toBe(true);
      expect(result.specialHandling.amountMinor).toBe(2500);
      expect(result.coldChain.applied).toBe(true);
      expect(result.coldChain.amountMinor).toBe(20000);
      expect(result.additionalCharges.totalMinor).toBe(10000);
      expect(result.additionalCharges.items).toHaveLength(2);
      expect(result.totalEstimatedCostMinor).toBe(105500);
      expect(result.unitCost.costPerUnitMinor).toBe(2110);
    });

    it("handles half-away-from-zero minor-unit rounding deterministically", () => {
      expect(roundToMinorUnit(100.5)).toBe(101);
      expect(roundToMinorUnit(100.49999999999999)).toBe(101);
      expect(roundToMinorUnit(-100.5)).toBe(-101);

      const dist = calculateDistanceCost({
        roadDistanceKm: 3.333,
        ratePerKmMinor: 1001,
        provenance: "CONFIGURED_SIMULATION",
      });
      // 3.333 * 1001 = 3336.333 -> 3336
      expect(dist.amountMinor).toBe(3336);
    });

    it("supports zero-decimal and three-decimal ISO currencies cleanly", () => {
      const jpyProfile = makeVerifiedQuoteProfile({
        currency: "JPY",
        fixedVehicleMinor: 1500,
        ratePerKmMinor: 120,
        handlingCostMinor: 500,
        specialHandlingMinor: 0,
      });
      const jpyResult = evaluateTransportCost(
        makeBaseInput({
          currency: "JPY",
          roadDistanceKm: 10,
          deliveredQuantity: 100,
          pricingProfile: jpyProfile,
        }),
      );
      expect(jpyResult.totalEstimatedCostMinor).toBe(3200);
      expect(jpyResult.breakdown.minorUnitDecimals).toBe(0);
      expect(jpyResult.breakdown.formattedTotalCost).toBe("JPY 3200");
      expect(formatMinorUnits(12345, "KWD", 3)).toBe("KWD 12.345");
    });
  });

  describe("Validation — Missing rates, negative values, zero quantity, currency consistency", () => {
    it("returns null totalCostMinor and INCOMPLETE quality when pricing profile or required rates are missing", () => {
      const noProfile = evaluateTransportCost(
        makeBaseInput({ pricingProfile: null }),
      );
      expect(noProfile.totalEstimatedCostMinor).toBeNull();
      expect(noProfile.unitCost.costPerUnitMinor).toBeNull();
      expect(noProfile.dataQuality.level).toBe("INCOMPLETE");
      expect(noProfile.dto.source).toBe("INCOMPLETE");
      expect(noProfile.reasonCodes).toContain("MISSING_PRICING_PROFILE");

      const missingRatesProfile = getSyntheticPricingProfile("COLD_CHAIN_VAN");
      missingRatesProfile.ratePerKmMinor = null;
      missingRatesProfile.coldChainCostMinor = undefined;

      const missingRates = evaluateTransportCost(
        makeBaseInput({
          pricingProfile: missingRatesProfile,
          requiresColdChain: true,
          estimatedTransitMinutes: 60,
        }),
      );
      expect(missingRates.totalEstimatedCostMinor).toBeNull();
      expect(missingRates.dataQuality.level).toBe("INCOMPLETE");
      expect(missingRates.reasonCodes).toContain("MISSING_RATE_PER_KM");
      expect(missingRates.reasonCodes).toContain("MISSING_COLD_CHAIN_RATE");
    });

    it("returns null totalCostMinor when roadDistanceKm or currency is missing (never silently zero)", () => {
      const missingDist = evaluateTransportCost(
        makeBaseInput({ roadDistanceKm: null }),
      );
      expect(missingDist.totalEstimatedCostMinor).toBeNull();
      expect(missingDist.dataQuality.level).toBe("INCOMPLETE");
      expect(missingDist.reasonCodes).toContain("MISSING_ROAD_DISTANCE");

      const missingCurrency = evaluateTransportCost(
        makeBaseInput({ currency: null }),
      );
      expect(missingCurrency.totalEstimatedCostMinor).toBeNull();
      expect(missingCurrency.dataQuality.level).toBe("INCOMPLETE");
      expect(missingCurrency.reasonCodes).toContain("MISSING_CURRENCY");
    });

    it("rejects negative values and non-integer minor units with INVALID data quality", () => {
      const negDist = evaluateTransportCost(
        makeBaseInput({ roadDistanceKm: -5 }),
      );
      expect(negDist.totalEstimatedCostMinor).toBeNull();
      expect(negDist.dataQuality.level).toBe("INVALID");
      expect(negDist.reasonCodes).toContain("NEGATIVE_ROAD_DISTANCE");

      const badRateProfile = getSyntheticPricingProfile("AMBIENT_LIGHT_VAN");
      badRateProfile.fixedVehicleMinor = -100;
      badRateProfile.handlingCostMinor = 50.5;
      const negRate = evaluateTransportCost(
        makeBaseInput({
          pricingProfile: badRateProfile,
          deliveredQuantity: -10,
          additionalCharges: [
            {
              code: "BAD_TOLL",
              label: "Negative Toll",
              amountMinor: -500,
              currency: "INR",
            },
          ],
        }),
      );
      expect(negRate.totalEstimatedCostMinor).toBeNull();
      expect(negRate.dataQuality.level).toBe("INVALID");
      expect(negRate.reasonCodes).toContain("NEGATIVE_RATE_OR_CHARGE");
      expect(negRate.reasonCodes).toContain("NON_INTEGER_MINOR_UNIT");
      expect(negRate.reasonCodes).toContain("NEGATIVE_DELIVERED_QUANTITY");
    });

    it("handles zero delivered quantity cleanly: computes total trip cost, sets costPerUnitMinor to null", () => {
      const result = evaluateTransportCost(
        makeBaseInput({ deliveredQuantity: 0 }),
      );
      expect(result.eligible).toBe(true);
      expect(result.totalEstimatedCostMinor).toBe(42500);
      expect(result.unitCost.costPerUnitMinor).toBeNull();
      expect(result.unitCost.reason).toBe("ZERO_QUANTITY");
      expect(result.reasonCodes).toContain("ZERO_DELIVERED_QUANTITY");

      // Direct unit-cost helper check
      const direct = calculateCostPerUnit({
        totalCostMinor: 42500,
        deliveredQuantity: 0,
        currency: "INR",
        minorUnitDecimals: 2,
      });
      expect(direct.costPerUnitMinor).toBeNull();
      expect(direct.reason).toBe("ZERO_QUANTITY");
    });

    it("enforces strict currency consistency across request, pricing profile, and additional charges", () => {
      const profileMismatch = evaluateTransportCost(
        makeBaseInput({
          currency: "USD",
          pricingProfile: getSyntheticPricingProfile("AMBIENT_LIGHT_VAN"), // INR
        }),
      );
      expect(profileMismatch.totalEstimatedCostMinor).toBeNull();
      expect(profileMismatch.dataQuality.level).toBe("INVALID");
      expect(profileMismatch.reasonCodes).toContain("CURRENCY_MISMATCH");

      const chargeMismatch = evaluateTransportCost(
        makeBaseInput({
          currency: "INR",
          additionalCharges: [
            {
              code: "FX_TOLL",
              label: "USD Toll",
              amountMinor: 500,
              currency: "USD",
            },
          ],
        }),
      );
      expect(chargeMismatch.totalEstimatedCostMinor).toBeNull();
      expect(chargeMismatch.dataQuality.level).toBe("INVALID");
      expect(chargeMismatch.reasonCodes).toContain("CURRENCY_MISMATCH");

      const badFormat = evaluateTransportCost(
        makeBaseInput({ currency: "inr" }),
      );
      expect(badFormat.totalEstimatedCostMinor).toBeNull();
      expect(badFormat.reasonCodes).toContain("INVALID_CURRENCY_FORMAT");
    });
  });

  describe("Validation — Cold-chain requirements, vehicle types, capacity & ineligible transport", () => {
    it("derives cold-chain requirement from storageRequirement and blocks ambient vehicles", () => {
      const result = evaluateTransportCost(
        makeBaseInput({
          requiresColdChain: false,
          storageRequirement: "REFRIGERATED_2_8C",
          pricingProfile: getSyntheticPricingProfile("AMBIENT_LIGHT_VAN"),
        }),
      );
      expect(result.eligible).toBe(false);
      expect(result.eligibilityStatus).toBe("INELIGIBLE");
      expect(result.coldChain.required).toBe(true);
      expect(result.coldChain.derivedFromStorageRequirement).toBe(true);
      expect(result.ineligibilityReasons).toContain(
        "INELIGIBLE_COLD_CHAIN_UNSUPPORTED",
      );
      expect(result.totalEstimatedCostMinor).toBeNull();
      expect(result.dataQuality.level).toBe("INVALID");
    });

    it("enforces cold-chain maxColdChainTransitMinutes as a hard boundary", () => {
      const exactLimit = evaluateTransportCost(
        makeBaseInput({
          pricingProfile: getSyntheticPricingProfile("EXPRESS_COLD_COURIER"), // limit = 180 min
          requiresColdChain: true,
          estimatedTransitMinutes: 180,
        }),
      );
      expect(exactLimit.eligible).toBe(true);
      expect(exactLimit.coldChain.transitWithinLimit).toBe(true);
      expect(exactLimit.totalEstimatedCostMinor).not.toBeNull();

      const exceededLimit = evaluateTransportCost(
        makeBaseInput({
          pricingProfile: getSyntheticPricingProfile("EXPRESS_COLD_COURIER"), // limit = 180 min
          requiresColdChain: true,
          estimatedTransitMinutes: 181,
        }),
      );
      expect(exceededLimit.eligible).toBe(false);
      expect(exceededLimit.coldChain.transitWithinLimit).toBe(false);
      expect(exceededLimit.ineligibilityReasons).toContain(
        "INELIGIBLE_COLD_CHAIN_TRANSIT_EXCEEDED",
      );
      expect(exceededLimit.totalEstimatedCostMinor).toBeNull();
    });

    it("marks inactive profiles and unavailable routes as INELIGIBLE", () => {
      const disabledProfile = getSyntheticPricingProfile("AMBIENT_LIGHT_VAN");
      disabledProfile.isEligible = false;
      disabledProfile.ineligibilityReason = "Vehicle under maintenance";

      const profileIneligible = evaluateTransportCost(
        makeBaseInput({ pricingProfile: disabledProfile }),
      );
      expect(profileIneligible.eligible).toBe(false);
      expect(profileIneligible.ineligibilityReasons).toContain(
        "INELIGIBLE_TRANSPORT_PROFILE",
      );
      expect(profileIneligible.totalEstimatedCostMinor).toBeNull();

      const routeIneligible = evaluateTransportCost(
        makeBaseInput({ routeFeasible: false }),
      );
      expect(routeIneligible.eligible).toBe(false);
      expect(routeIneligible.ineligibilityReasons).toContain(
        "INELIGIBLE_ROUTE_UNAVAILABLE",
      );
      expect(routeIneligible.totalEstimatedCostMinor).toBeNull();
    });

    it("caps single-trip quantity with CAPPED_BY_VEHICLE_CAPACITY when deliveredQuantity exceeds maxUnitsPerTrip", () => {
      const result = evaluateTransportCost(
        makeBaseInput({
          pricingProfile: getSyntheticPricingProfile("EXPRESS_COLD_COURIER"), // maxUnitsPerTrip = 120
          requiresColdChain: true,
          estimatedTransitMinutes: 45,
          roadDistanceKm: 10,
          deliveredQuantity: 300,
        }),
      );

      expect(result.eligible).toBe(true);
      expect(result.fixedTripCharges.cappedByVehicleCapacity).toBe(true);
      expect(result.fixedTripCharges.effectiveUnitsPerTrip).toBe(120);
      expect(result.fixedTripCharges.tripsRequired).toBe(3);
      expect(result.reasonCodes).toContain("CAPPED_BY_VEHICLE_CAPACITY");
      // Unit cost computed against capped 120 units (not 300)
      expect(result.unitCost.deliveredQuantity).toBe(120);
    });

    it("compares different vehicle types and picks cheapest eligible option", () => {
      const comparison = compareTransportCostOptions([
        makeBaseInput({
          evaluationId: "opt-ambient-van",
          roadDistanceKm: 15,
          deliveredQuantity: 100,
          requiresColdChain: true,
          estimatedTransitMinutes: 60,
          pricingProfile: getSyntheticPricingProfile("AMBIENT_LIGHT_VAN"), // ineligible
        }),
        makeBaseInput({
          evaluationId: "opt-cold-van",
          roadDistanceKm: 15,
          deliveredQuantity: 100,
          requiresColdChain: true,
          estimatedTransitMinutes: 60,
          pricingProfile: getSyntheticPricingProfile("COLD_CHAIN_VAN"), // 35000+45000+8000+20000 = 108000
        }),
        makeBaseInput({
          evaluationId: "opt-express-cold",
          roadDistanceKm: 15,
          deliveredQuantity: 100,
          requiresColdChain: true,
          estimatedTransitMinutes: 60,
          pricingProfile: getSyntheticPricingProfile("EXPRESS_COLD_COURIER"), // 25000+60000+6000+15000 = 106000
        }),
      ]);

      expect(comparison.eligibleCount).toBe(2);
      expect(comparison.ineligibleCount).toBe(1);
      expect(comparison.cheapestEligibleOption?.evaluationId).toBe(
        "opt-express-cold",
      );
      expect(comparison.cheapestEligibleOption?.totalEstimatedCostMinor).toBe(
        106000,
      );
      expect(comparison.lowestUnitCostEligibleOption?.evaluationId).toBe(
        "opt-express-cold",
      );
    });
  });

  describe("7. Estimated versus actual cost comparison", () => {
    it("identifies over-budget, under-budget, within-tolerance, and itemized component variances", () => {
      // Base estimate = 42500 paise (100 units -> 425 paise/unit)
      const overBudget = evaluateTransportCost(
        makeBaseInput({
          actualCost: {
            currency: "INR",
            totalCostMinor: 51000, // +8500 (+20%)
            components: {
              FIXED_VEHICLE: 15000,
              DISTANCE: 30000, // +7500 vs 22500
              HANDLING: 6000, // +1000 vs 5000
            },
          },
        }),
      );

      expect(overBudget.actualComparison?.comparable).toBe(true);
      expect(overBudget.actualComparison?.direction).toBe("OVER_BUDGET");
      expect(overBudget.actualComparison?.varianceMinor).toBe(8500);
      expect(overBudget.actualComparison?.variancePercent).toBe(20);
      expect(overBudget.actualComparison?.withinTolerance).toBe(false);
      expect(overBudget.actualComparison?.actualCostPerUnitMinor).toBe(510);
      expect(overBudget.actualComparison?.unitCostVarianceMinor).toBe(85);
      expect(overBudget.actualComparison?.componentVariances).toHaveLength(3);
      expect(overBudget.reasonCodes).toContain("ACTUAL_COST_OVER_BUDGET");

      const withinTol = evaluateTransportCost(
        makeBaseInput({
          actualCost: {
            currency: "INR",
            totalCostMinor: 43000, // +500 (+1.18%, within 5% / 1000 minor tolerance)
          },
        }),
      );
      expect(withinTol.actualComparison?.direction).toBe("OVER_BUDGET");
      expect(withinTol.actualComparison?.withinTolerance).toBe(true);
      expect(withinTol.reasonCodes).toContain("ACTUAL_COST_WITHIN_TOLERANCE");

      const underBudget = evaluateTransportCost(
        makeBaseInput({
          actualCost: {
            currency: "INR",
            totalCostMinor: 34000, // -8500 (-20%)
          },
        }),
      );
      expect(underBudget.actualComparison?.direction).toBe("UNDER_BUDGET");
      expect(underBudget.actualComparison?.withinTolerance).toBe(false);
      expect(underBudget.reasonCodes).toContain("ACTUAL_COST_UNDER_BUDGET");
    });

    it("marks actual comparison UNCOMPARABLE on currency mismatch or negative actual without corrupting forward estimate", () => {
      const currencyMismatch = evaluateTransportCost(
        makeBaseInput({
          actualCost: {
            currency: "USD",
            totalCostMinor: 500,
          },
        }),
      );
      expect(currencyMismatch.totalEstimatedCostMinor).toBe(42500);
      expect(currencyMismatch.actualComparison?.comparable).toBe(false);
      expect(currencyMismatch.actualComparison?.direction).toBe("UNCOMPARABLE");
      expect(currencyMismatch.actualComparison?.reasonCodes).toContain(
        "ACTUAL_COST_CURRENCY_MISMATCH",
      );

      const negativeActual = evaluateTransportCost(
        makeBaseInput({
          actualCost: {
            currency: "INR",
            totalCostMinor: -100,
          },
        }),
      );
      expect(negativeActual.totalEstimatedCostMinor).toBe(42500);
      expect(negativeActual.actualComparison?.comparable).toBe(false);
      expect(negativeActual.actualComparison?.reasonCodes).toContain(
        "ACTUAL_COST_NEGATIVE_VALUE",
      );
    });
  });

  describe("9. Cost-data quality indicator", () => {
    it("rates verified quotes HIGH, complete synthetic configs MEDIUM, and degraded synthetic inputs LOW", () => {
      const highQuality = evaluateTransportCost(
        makeBaseInput({
          pricingProfile: makeVerifiedQuoteProfile(),
          roadDistanceProvenance: "VERIFIED_QUOTE",
        }),
        DEFAULT_TRANSPORT_COST_CONFIG,
      );
      expect(highQuality.dataQuality.level).toBe("HIGH");
      expect(highQuality.dataQuality.score).toBe(1);
      expect(highQuality.dataQuality.source).toBe("VERIFIED_QUOTE");
      expect(highQuality.dto.source).toBe("QUOTE");
      expect(highQuality.isSyntheticPricing).toBe(false);

      const mediumQuality = evaluateTransportCost(makeBaseInput());
      expect(mediumQuality.dataQuality.level).toBe("MEDIUM");
      expect(mediumQuality.dataQuality.source).toBe("CONFIGURED_SIMULATION");
      expect(mediumQuality.dto.source).toBe("CONFIGURED_SIMULATION");
      expect(mediumQuality.isSyntheticPricing).toBe(true);

      const lowQuality = evaluateTransportCost(
        makeBaseInput({
          roadDistanceProvenance: "ESTIMATED",
          deliveredQuantity: 0,
        }),
      );
      // 0.70 - 0.15 (estimated distance) - 0.15 (zero qty) = 0.40 -> LOW
      expect(lowQuality.dataQuality.level).toBe("LOW");
      expect(lowQuality.dataQuality.score).toBe(0.4);
      expect(lowQuality.reasonCodes).toContain("ESTIMATED_ROUTE_DISTANCE_USED");
    });
  });
});
