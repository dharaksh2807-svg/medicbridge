import { describe, expect, it } from "vitest";
import { fixedClock } from "@/server/clock";
import { evaluatorSimulationExample } from "@/server/services/evaluator-simulation";
describe("stateless evaluator simulation", () => {
  it("repeats the same hypothetical comparison without database or provider access", () => {
    const clock = fixedClock("2026-12-06T00:00:00.000Z");
    const first = evaluatorSimulationExample(clock);
    expect(evaluatorSimulationExample(clock)).toEqual(first);
    expect(first.metadata).toMatchObject({
      isSimulated: true,
      mutatesProductionInventory: false,
      simulatedAt: "2026-12-06T00:00:00.000Z",
    });
    expect(first.appliedMutations.length).toBeGreaterThan(0);
    expect(first.comparison.itemDeltas[0]).toMatchObject({
      usableStockBefore: 100,
      usableStockAfter: 100,
      forecastDailyDemandBefore: 5,
      forecastDailyDemandAfter: 10,
      daysOfSupplyBefore: 20,
      daysOfSupplyAfter: 10,
    });
  });
});
