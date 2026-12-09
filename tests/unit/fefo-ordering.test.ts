import { expect, it } from "vitest";
import { compareBatchesFEFO } from "@/domain/expiry/fefo";
it("orders expiry, then known receipt timestamps, malformed receipt text and stable identifiers", () => {
  const batch = (
    id: string,
    expiryDate = "2026-12-20",
    receivedAt?: string | null,
  ) => ({ id, expiryDate, receivedAt });
  const rows = [
    batch("z"),
    batch("c", "2026-12-20", "2026-12-01"),
    batch("b", "2026-12-20", "2026-12-01"),
    batch("d", "2026-12-19"),
    batch("f", "2026-12-20", "malformed-z"),
    batch("e", "2026-12-20", "malformed-a"),
  ];
  expect([...rows].sort(compareBatchesFEFO).map((r) => r.id)).toEqual([
    "d",
    "b",
    "c",
    "e",
    "f",
    "z",
  ]);
  expect(compareBatchesFEFO(batch("a"), batch("a"))).toBe(0);
});
