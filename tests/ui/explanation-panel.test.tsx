// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import {
  RecommendationExplanationPanel,
  formatExplanationFact,
} from "@/components/redistribution/recommendation-explanation-panel";
import { MOCK_REDISTRIBUTION_RECORDS } from "@/components/redistribution/mock-redistribution-fixtures";
import { renderDeterministicExplanation } from "@/domain/explanations";
import { makeBaseBundle, SCENARIO_AS_OF } from "../fixtures/explanation-bundle";
const record = {
  ...MOCK_REDISTRIBUTION_RECORDS[0],
  dataSource: "api" as const,
};
const payload = () => ({
  ...renderDeterministicExplanation(makeBaseBundle(), { asOf: SCENARIO_AS_OF }),
  provider: "GEMINI_API",
  modelId: "gemini-3.1-flash-lite",
  recommendationId: record.recommendation.id,
  text: "Verified refreshed recommendation narrative",
  facts: { safetyViolations: [], metrics: { quantity: 26 } },
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
describe("recommendation explanation display and scoped refresh", () => {
  it.each([
    [null, "none"],
    [undefined, "none"],
    [[], "none"],
    [[0, "yes", { qty: 2 }], '0, yes, {"qty":2}'],
    [{ missing: null, nested: { qty: 2 } }, 'missing=none, nested={"qty":2}'],
    [false, "false"],
  ])(
    "formats structured evidence %j without hiding its provenance",
    (value, expected) => {
      expect(formatExplanationFact(value)).toBe(expected);
    },
  );
  it("refreshes from the server, updates the record and resets stale overrides when the record changes", async () => {
    const updated = vi.fn();
    const error = vi.fn();
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(Response.json({ data: payload() }));
    vi.stubGlobal("fetch", fetch);
    const { rerender } = render(
      <RecommendationExplanationPanel
        record={record}
        onRecordUpdated={updated}
        onError={error}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Refresh Explanation" }),
    );
    await screen.findByText(payload().text);
    expect(updated).toHaveBeenCalledWith(
      expect.objectContaining({
        explanation: expect.objectContaining({ provider: "AI_GROUNDED" }),
      }),
    );
    expect(error).not.toHaveBeenCalled();
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toEqual({
      recommendationId: record.recommendation.id,
    });
    rerender(
      <RecommendationExplanationPanel
        record={{
          ...record,
          explanation: {
            ...record.explanation,
            text: "Another authoritative record",
          },
        }}
        onRecordUpdated={updated}
        onError={error}
      />,
    );
    expect(screen.getByText("Another authoritative record")).toBeTruthy();
    expect(screen.queryByText(payload().text)).toBeNull();
  });
  it("propagates scoped authorization errors and retains the existing grounded explanation", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn<typeof globalThis.fetch>()
        .mockResolvedValue(
          Response.json(
            {
              error: {
                code: "FORBIDDEN",
                message: "Scope restricted",
                requestId: "scoped-request",
              },
            },
            { status: 403 },
          ),
        ),
    );
    const updated = vi.fn();
    const error = vi.fn();
    render(
      <RecommendationExplanationPanel
        record={record}
        onRecordUpdated={updated}
        onError={error}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Refresh Explanation" }),
    );
    await waitFor(() =>
      expect(error).toHaveBeenCalledWith({
        code: "FORBIDDEN",
        message: "Scope restricted",
        requestId: "scoped-request",
      }),
    );
    expect(updated).not.toHaveBeenCalled();
    expect(screen.getByText(record.explanation.text)).toBeTruthy();
  });
  it("renders provider outages as deterministic evidence instead of a successful model response", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn<typeof globalThis.fetch>()
        .mockResolvedValue(new Response(null, { status: 503 })),
    );
    const updated = vi.fn();
    render(
      <RecommendationExplanationPanel
        record={record}
        onRecordUpdated={updated}
        onError={vi.fn()}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Refresh Explanation" }),
    );
    await screen.findByText("AI Explanation Provider Fallback");
    expect(updated).toHaveBeenCalledWith(
      expect.objectContaining({
        explanation: expect.objectContaining({ provider: "UNAVAILABLE" }),
      }),
    );
  });
});
