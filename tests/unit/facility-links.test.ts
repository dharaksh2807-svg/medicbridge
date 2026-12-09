import { expect, it } from "vitest";
import { withFacilityScope } from "@/lib/facility-url";
it.each([
  ["/transfers", "facility-a", "/transfers?facilityId=facility-a"],
  [
    "/procurement?status=OPEN#orders",
    "facility-a",
    "/procurement?status=OPEN&facilityId=facility-a#orders",
  ],
  [
    "/redistribution?facilityId=explicit",
    "facility-a",
    "/redistribution?facilityId=explicit",
  ],
  ["/inventory#ledger", "a b", "/inventory?facilityId=a+b#ledger"],
  [
    "/inventory?q=a?b#detail",
    "facility-a",
    "/inventory?q=a%3Fb&facilityId=facility-a#detail",
  ],
  ["/dashboard", null, "/dashboard"],
])(
  "retains facility scope and URL content for %s",
  (href, facility, expected) => {
    expect(withFacilityScope(href, facility)).toBe(expected);
  },
);
