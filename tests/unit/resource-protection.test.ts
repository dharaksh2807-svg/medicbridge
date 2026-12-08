import { describe, expect, it } from "vitest";
import { createRateLimiter } from "@/server/api/rate-limit";
import { readBoundedJson } from "@/server/api/request-body";

describe("bounded resource protection", () => {
  it("limits each identity independently and resets on the real time window", () => {
    const consume = createRateLimiter();
    expect(consume("a", 2, 0)).toBe(true);
    expect(consume("a", 2, 1)).toBe(true);
    expect(consume("a", 2, 2)).toBe(false);
    expect(consume("b", 2, 2)).toBe(true);
    expect(consume("a", 2, 60_000)).toBe(true);
  });
  it("bounds identity storage and reclaims expired entries without resetting active limits", () => {
    const consume = createRateLimiter(2);
    expect(consume("a", 1, 0)).toBe(true);
    expect(consume("b", 1, 0)).toBe(true);
    expect(consume("c", 1, 1)).toBe(false);
    expect(consume("a", 1, 1)).toBe(false);
    expect(consume("c", 1, 60_000)).toBe(true);
  });
  it("accepts JSON up to the limit and rejects invalid JSON", async () => {
    const req = (body: string) =>
      new Request("http://localhost", { method: "POST", body });
    expect(await readBoundedJson(req('{"a":1}'), 7)).toEqual({ a: 1 });
    await expect(readBoundedJson(req("invalid"))).rejects.toMatchObject({
      status: 422,
    });
  });
  it("rejects oversized declared bodies before reading", async () => {
    const request = new Request("http://localhost", {
      method: "POST",
      headers: { "Content-Length": "65537" },
      body: "{}",
    });
    await expect(readBoundedJson(request)).rejects.toMatchObject({
      status: 413,
    });
    expect(request.bodyUsed).toBe(false);
  });
  it("counts bytes and stops streaming without trusting Content-Length", async () => {
    let cancelled = false;
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('"éééé"'));
      },
      cancel() {
        cancelled = true;
      },
    });
    const request = new Request("http://localhost", {
      method: "POST",
      body: stream,
      duplex: "half",
    } as RequestInit);
    await expect(readBoundedJson(request, 7)).rejects.toMatchObject({
      status: 413,
    });
    expect(cancelled).toBe(true);
  });
  it("rejects an empty body", async () => {
    await expect(
      readBoundedJson(new Request("http://localhost", { method: "POST" })),
    ).rejects.toMatchObject({ status: 422 });
  });
});
