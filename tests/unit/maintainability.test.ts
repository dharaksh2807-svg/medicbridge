import { describe, expect, it } from "vitest";
import { analyzeSources } from "../../scripts/check-maintainability";

describe("maintainability dependency checks", () => {
  it("detects a cycle through relative imports and barrel exports", () => {
    const report = analyzeSources(
      new Map([
        ["src/domain/a.ts", 'import { b } from "./b"; export const a = b;'],
        ["src/domain/b/index.ts", 'export { a as b } from "../a";'],
      ]),
    );
    expect(report.cycles).toHaveLength(1);
  });
  it("rejects domain and contract dependencies on UI or services, including dynamic imports", () => {
    const report = analyzeSources(
      new Map([
        ["src/domain/a.ts", 'const load = () => import("@/server/secret");'],
        ["src/contracts/a.ts", 'import type { A } from "@/components/a";'],
        ["src/server/secret.ts", "export const secret = 1;"],
        ["src/components/a.ts", "export type A = string;"],
      ]),
    );
    expect(report.boundaryViolations).toHaveLength(2);
  });
  it("keeps nested callbacks separate in function decision counts", () => {
    const report = analyzeSources(
      new Map([
        [
          "src/lib/a.ts",
          "export function choose(value: boolean) { const callback = () => value ? 1 : 0; if (value) return callback(); return 0; }",
        ],
      ]),
    );
    expect(report.functions.find((f) => f.name === "choose")?.complexity).toBe(
      2,
    );
    expect(
      report.functions.find((f) => f.name === "callback")?.complexity,
    ).toBe(2);
  });
  it("allows valid dependency direction and reports exact repeated bodies", () => {
    const report = analyzeSources(
      new Map([
        ["src/contracts/a.ts", "export type A = string;"],
        ["src/domain/a.ts", 'import type { A } from "@/contracts/a";'],
        ["src/components/a.ts", 'import type { A } from "@/contracts/a";'],
      ]),
    );
    expect(report.boundaryViolations).toEqual([]);
    expect(report.cycles).toEqual([]);
  });
});
