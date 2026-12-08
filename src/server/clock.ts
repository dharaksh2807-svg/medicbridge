import "server-only";
export type Clock = { now(): Date };
export function fixedClock(scenarioAsOf: string): Clock {
  const time = Date.parse(scenarioAsOf);
  if (!Number.isFinite(time)) throw new Error("Invalid scenario clock");
  return { now: () => new Date(time) };
}
export function getClock(): Clock {
  if (process.env.APP_ENV === "demo") {
    if (!process.env.SCENARIO_AS_OF) throw new Error("Demo clock is required");
    return fixedClock(process.env.SCENARIO_AS_OF);
  }
  return { now: () => new Date() };
}
