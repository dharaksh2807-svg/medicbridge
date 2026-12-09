import "dotenv/config";
import { chromium } from "playwright";
import { describe, expect, it } from "vitest";
const baseUrl = process.env.TEST_AUTH_BASE_URL;
if (baseUrl && !["localhost", "127.0.0.1"].includes(new URL(baseUrl).hostname))
  throw new Error("Evaluator browser test requires a local application.");
describe.skipIf(!baseUrl)("public evaluator entry in a browser", () => {
  it("opens the Auth.js evaluator walkthrough and shows the deterministic preview at desktop and mobile widths", async () => {
    const browser = await chromium.launch({ headless: true });
    try {
      for (const width of [1280, 375]) {
        const context = await browser.newContext({
          viewport: { width, height: 900 },
        });
        await context.route("**/*", (route) =>
          ["localhost", "127.0.0.1"].includes(
            new URL(route.request().url()).hostname,
          )
            ? route.continue()
            : route.abort(),
        );
        const page = await context.newPage();
        await page.goto(baseUrl!, { waitUntil: "networkidle" });
        await page
          .getByRole("button", { name: "Enter read-only synthetic demo" })
          .click();
        await page.waitForURL("**/evaluator");
        expect(
          await page
            .getByRole("heading", { name: "Evaluator walkthrough" })
            .isVisible(),
        ).toBe(true);
        const session = await (
          await context.request.get(`${baseUrl}/api/auth/session`)
        ).json();
        expect(session.user.email).toBe("evaluator@demo.medibridge.invalid");
        expect(await page.locator("ol > li").count()).toBe(5);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth,
          ),
        ).toBe(true);
        await page.screenshot({
          path: `/tmp/medibridge-evaluator-guide-${width}.png`,
          fullPage: true,
        });
        await page
          .getByRole("link", {
            name: "Inspect stateless demand-surge simulation",
          })
          .click();
        await page
          .getByRole("heading", { name: "Demand-surge example" })
          .waitFor();
        expect(
          await page
            .getByText("STATELESS SYNTHETIC SIMULATION", { exact: true })
            .isVisible(),
        ).toBe(true);
        const recommendations = await (
          await context.request.get(
            `${baseUrl}/api/v1/redistribution/recommendations`,
          )
        ).json();
        const id = recommendations.data.recommendations[0].recommendation.id;
        await page.goto(`${baseUrl}/redistribution/${id}`);
        const panel = page.getByTestId("recommendation-explanation-card");
        await panel.waitFor();
        await panel
          .getByRole("button", { name: "Refresh Explanation" })
          .click();
        await panel
          .getByText(/Read-only deterministic preview\./)
          .first()
          .waitFor();
        expect(
          await page
            .getByRole("complementary", { name: "Evaluator access" })
            .isVisible(),
        ).toBe(true);
        await context.close();
      }
    } finally {
      await browser.close();
    }
  }, 60000);
});
