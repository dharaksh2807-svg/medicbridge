import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";

const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:3198";
const PASSWORD = process.env.DEMO_SEED_PASSWORD ?? "";
const EMAIL = process.env.A11Y_EMAIL ?? "platform_admin@demo.medibridge.invalid";

interface Viewport {
  width: number;
  height: number;
}

const VIEWPORTS: Viewport[] = [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 390, height: 900 },
];

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"];

async function auditPage(
  page: import("playwright").Page,
  name: string,
  path: string,
  viewport: Viewport,
) {
  await page.setViewportSize(viewport);
  await page.goto(`${BASE_URL}${path}`, {
    waitUntil: "domcontentloaded",
    timeout: 25000,
  });
  await page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(800);

  const axe = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();

  const domAudit = await page.evaluate(() => {
    const docEl = document.documentElement;
    const overflowX = docEl.scrollWidth > docEl.clientWidth;

    const headings = Array.from(
      document.querySelectorAll("h1,h2,h3,h4,h5,h6"),
    ).map((el) => ({
      level: Number(el.tagName[1]),
      text: el.textContent?.trim().slice(0, 60) ?? "",
    }));

    const h1Count = headings.filter((h) => h.level === 1).length;
    const skippedHeadings: string[] = [];
    for (let i = 1; i < headings.length; i++) {
      if (headings[i].level - headings[i - 1].level > 1) {
        skippedHeadings.push(
          `${headings[i - 1].level}->${headings[i].level} (${headings[i].text})`,
        );
      }
    }

    const unnamedButtons: string[] = [];
    for (const btn of document.querySelectorAll("button, [role='button']")) {
      if (btn.closest("[aria-hidden='true']")) continue;
      const style = window.getComputedStyle(btn);
      if (style.display === "none" || style.visibility === "hidden") continue;
      const rect = btn.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;
      const ariaLabel = btn.getAttribute("aria-label")?.trim();
      const ariaLabelledBy = btn.getAttribute("aria-labelledby");
      const title = btn.getAttribute("title")?.trim();
      const text = btn.textContent?.trim();
      if (!ariaLabel && !ariaLabelledBy && !title && !text) {
        unnamedButtons.push(btn.outerHTML.slice(0, 120));
      }
    }

    const unlabelledInputs: string[] = [];
    for (const inp of document.querySelectorAll("input, select, textarea")) {
      const inputEl = inp as HTMLInputElement;
      if (inputEl.type === "hidden" || inp.closest("[aria-hidden='true']")) {
        continue;
      }
      const style = window.getComputedStyle(inp);
      if (style.display === "none" || style.visibility === "hidden") continue;
      const rect = inp.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;
      const id = inp.id;
      const hasLabelFor =
        Boolean(id) &&
        Boolean(document.querySelector(`label[for="${CSS.escape(id)}"]`));
      const hasWrappingLabel = Boolean(inp.closest("label"));
      const ariaLabel = inp.getAttribute("aria-label")?.trim();
      const ariaLabelledBy = inp.getAttribute("aria-labelledby");
      if (!hasLabelFor && !hasWrappingLabel && !ariaLabel && !ariaLabelledBy) {
        unlabelledInputs.push(inp.outerHTML.slice(0, 120));
      }
    }

    const unnamedLinks: string[] = [];
    for (const link of document.querySelectorAll("a[href]")) {
      if (link.closest("[aria-hidden='true']")) continue;
      const style = window.getComputedStyle(link);
      if (style.display === "none" || style.visibility === "hidden") continue;
      const rect = link.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;
      const ariaLabel = link.getAttribute("aria-label")?.trim();
      const ariaLabelledBy = link.getAttribute("aria-labelledby");
      const text = link.textContent?.trim();
      if (!ariaLabel && !ariaLabelledBy && !text) {
        unnamedLinks.push(link.outerHTML.slice(0, 120));
      }
    }

    const skip = document.querySelector('a[href^="#"]');
    const skipHref = skip?.getAttribute("href");
    const skipTargetExists = skipHref
      ? Boolean(document.querySelector(skipHref))
      : null;

    return {
      title: document.title,
      scrollWidth: docEl.scrollWidth,
      clientWidth: docEl.clientWidth,
      overflowX,
      h1Count,
      skippedHeadings,
      unnamedButtons,
      unnamedLinks,
      unlabelledInputs,
      skipTargetExists,
      hasMain: Boolean(document.querySelector("main")),
      mainCount: document.querySelectorAll("main").length,
      errorTextPresent:
        document.body.innerText.includes("Application error") ||
        document.body.innerText.includes("Unhandled Runtime Error"),
    };
  });

  return {
    name,
    path,
    viewport: `${viewport.width}x${viewport.height}`,
    axeViolations: axe.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      help: v.help,
      totalNodes: v.nodes.length,
      nodes: v.nodes.slice(0, 5).map((n) => ({
        target: n.target,
        failureSummary: n.failureSummary,
        html: n.html.slice(0, 150),
      })),
    })),
    domAudit,
  };
}

async function main() {
  if (!PASSWORD) {
    console.error("Missing DEMO_SEED_PASSWORD environment variable.");
    process.exit(2);
  }

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const failedAssetOrApiRequests: Array<{ status: number; url: string }> = [];
  let allowNotFoundOrBadRequest = false;

  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(err.message));
  page.on("response", (res) => {
    if (res.status() >= 400) {
      const url = res.url();
      // Ignore third-party Leaflet/tile noise if offline
      if (url.startsWith(BASE_URL)) {
        if (
          allowNotFoundOrBadRequest &&
          (res.status() === 400 || res.status() === 404) &&
          url.includes("not-a-uuid")
        ) {
          return;
        }
        failedAssetOrApiRequests.push({ status: res.status(), url });
      }
    }
  });

  const results = [];

  // 1. Audit unauthenticated /login + check keyboard focus visibility via Tab
  for (const vp of VIEWPORTS) {
    results.push(await auditPage(page, "login", "/login", vp));
  }

  // 2. Sign in via UI
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE_URL}/login`, { waitUntil: "domcontentloaded" });
  await page.fill('input[name="email"]', EMAIL);
  await page.fill('input[name="password"]', PASSWORD);
  await Promise.all([
    page.waitForURL("**/dashboard", { timeout: 15000 }),
    page.click('button[type="submit"]'),
  ]);
  await page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => {});

  // Discover dynamic route IDs from live seeded DB
  const ids = await page.evaluate(async () => {
    const [fac, med, exp, proc, red, trf] = await Promise.all([
      fetch("/api/v1/facilities?pageSize=1").then((r) => r.json()),
      fetch("/api/v1/medicines?pageSize=1").then((r) => r.json()),
      fetch("/api/v1/intelligence/expiry").then((r) => r.json()),
      fetch("/api/v1/procurement/recommendations").then((r) => r.json()),
      fetch("/api/v1/redistribution/recommendations").then((r) => r.json()),
      fetch("/api/v1/transfers?pageSize=1").then((r) => r.json()),
    ]);
    return {
      facilityId: fac.data?.[0]?.id as string | undefined,
      medicineId: med.data?.[0]?.id as string | undefined,
      batchId: (exp.data?.batches?.[0]?.batchId ??
        exp.data?.items?.[0]?.batchId) as string | undefined,
      procurementId: proc.data?.recommendations?.[0]?.id as string | undefined,
      redistributionId: red.data?.recommendations?.[0]?.recommendation?.id as
        | string
        | undefined,
      transferId: trf.data?.[0]?.id as string | undefined,
    };
  });

  if (!ids.batchId && ids.facilityId && ids.medicineId) {
    ids.batchId = await page.evaluate(
      async ({ f, m }) => {
        const r = await fetch(
          `/api/v1/facilities/${f}/medicines/${m}/batches?pageSize=1`,
        ).then((x) => x.json());
        return r.data?.[0]?.id as string | undefined;
      },
      { f: ids.facilityId, m: ids.medicineId },
    );
  }

  const routes: Array<[string, string]> = [
    ["dashboard", "/dashboard"],
    ["approvals", "/approvals"],
    ["facilities", "/facilities"],
    ["facility-invalid", "/facilities/not-a-uuid"],
    ...(ids.facilityId
      ? ([["facility-detail", `/facilities/${ids.facilityId}`]] as [
          string,
          string,
        ][])
      : []),
    ["intelligence-emergency", "/intelligence/emergency"],
    ["intelligence-expiry", "/intelligence/expiry"],
    ["intelligence-stockouts", "/intelligence/stockouts"],
    ["inventory", "/inventory"],
    ...(ids.batchId
      ? ([["batch-detail", `/inventory/batches/${ids.batchId}`]] as [
          string,
          string,
        ][])
      : []),
    ["logistics-map", "/logistics/map"],
    ["medicines", "/medicines"],
    ["medicine-invalid", "/medicines/not-a-uuid"],
    ...(ids.medicineId
      ? ([["medicine-detail", `/medicines/${ids.medicineId}`]] as [
          string,
          string,
        ][])
      : []),
    ["procurement", "/procurement"],
    ...(ids.procurementId
      ? ([
          [
            "procurement-detail",
            `/procurement/${ids.procurementId}?kind=recommendation`,
          ],
        ] as [string, string][])
      : []),
    ["redistribution", "/redistribution"],
    ...(ids.redistributionId
      ? ([["redistribution-detail", `/redistribution/${ids.redistributionId}`]] as [
          string,
          string,
        ][])
      : []),
    ["simulator", "/simulator"],
    ["transfers", "/transfers"],
    ["transfers-new", "/transfers/new"],
    ...(ids.transferId
      ? ([["transfer-detail", `/transfers/${ids.transferId}`]] as [
          string,
          string,
        ][])
      : []),
  ];

  for (const [name, path] of routes) {
    allowNotFoundOrBadRequest = path.includes("not-a-uuid");
    for (const vp of VIEWPORTS) {
      results.push(await auditPage(page, name, path, vp));
    }
  }
  allowNotFoundOrBadRequest = false;

  // Interactive & keyboard checks
  const interactiveIssues: Array<Record<string, unknown>> = [];

  // Keyboard Tab skip-link check on dashboard
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE_URL}/dashboard`, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 3000 }).catch(() => {});
  await page.keyboard.press("Tab");
  const focusedHref = await page.evaluate(() =>
    document.activeElement?.getAttribute("href"),
  );
  if (focusedHref !== "#main-content") {
    interactiveIssues.push({
      state: "keyboard-skip-link",
      error: `Expected first Tab focus to land on #main-content skip link, got ${focusedHref}`,
    });
  }

  // Global search dialog focus + Escape + axe
  const searchBtn = page.getByRole("button", { name: /search/i }).first();
  if (await searchBtn.count()) {
    await searchBtn.click();
    await page.waitForTimeout(200);
    const activeId = await page.evaluate(() => document.activeElement?.id);
    if (activeId !== "global-search-input") {
      interactiveIssues.push({
        state: "global-search-focus",
        error: `Expected #global-search-input focus, got ${activeId}`,
      });
    }
    const axeSearch = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    if (axeSearch.violations.length) {
      interactiveIssues.push({
        state: "global-search-dialog",
        violations: axeSearch.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          help: v.help,
          count: v.nodes.length,
          nodes: v.nodes.slice(0, 3).map((n) => n.html.slice(0, 120)),
        })),
      });
    }
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    const dialogStillOpen = await page
      .locator('[role="dialog"][aria-label="Global operational search"]')
      .count();
    if (dialogStillOpen > 0) {
      interactiveIssues.push({
        state: "global-search-escape",
        error: "Global search dialog did not close on Escape key",
      });
    }
  }

  // Mobile nav drawer + axe + Escape
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(`${BASE_URL}/dashboard`, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 3000 }).catch(() => {});
  const navBtn = page.getByRole("button", { name: /open navigation menu/i });
  if (await navBtn.count()) {
    await navBtn.click();
    await page.waitForTimeout(200);
    const axeNav = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    if (axeNav.violations.length) {
      interactiveIssues.push({
        state: "mobile-nav-drawer",
        violations: axeNav.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          help: v.help,
          count: v.nodes.length,
        })),
      });
    }
    await page.keyboard.press("Escape");
  }

  // Intermediate desktop compact rail check (1024x768)
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto(`${BASE_URL}/inventory`, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 3000 }).catch(() => {});
  const compactExpandBtn = page.getByRole("button", { name: /expand sidebar/i }).first();
  if (await compactExpandBtn.count()) {
    await compactExpandBtn.click();
    await page.waitForTimeout(150);
    const axeCompact = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    if (axeCompact.violations.length) {
      interactiveIssues.push({
        state: "compact-sidebar-drawer",
        violations: axeCompact.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          help: v.help,
          count: v.nodes.length,
          nodes: v.nodes.slice(0, 5).map((n) => ({
            target: n.target,
            failureSummary: n.failureSummary,
            html: n.html.slice(0, 150),
          })),
        })),
      });
    }
    await page.keyboard.press("Escape");
  }

  // Desktop 1440px collapsed sidebar & operational modal dialog focus check
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE_URL}/inventory`, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => {});
  const collapseBtn = page.getByRole("button", { name: /collapse sidebar/i }).first();
  if (await collapseBtn.count()) {
    await collapseBtn.click();
    await page.waitForTimeout(150);
    const expandAfterCollapse = page.getByRole("button", { name: /expand sidebar/i }).first();
    if (!(await expandAfterCollapse.isVisible())) {
      interactiveIssues.push({
        state: "desktop-collapsed-sidebar",
        error: "Sidebar did not switch to collapsed state at 1440px",
      });
    }
    const axeCollapsed = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    if (axeCollapsed.violations.length) {
      interactiveIssues.push({
        state: "desktop-collapsed-sidebar",
        violations: axeCollapsed.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          help: v.help,
          count: v.nodes.length,
          nodes: v.nodes.slice(0, 5).map((n) => ({
            target: n.target,
            failureSummary: n.failureSummary,
            html: n.html.slice(0, 150),
          })),
        })),
      });
    }
    if (await expandAfterCollapse.isVisible()) {
      await expandAfterCollapse.click();
      await page.waitForTimeout(150);
    }
  }

  const receiptBtn = page.getByRole("button", { name: /record receipt/i }).first();
  if (await receiptBtn.count()) {
    await receiptBtn.focus();
    await receiptBtn.click();
    await page.waitForTimeout(200);
    const dialogState = await page.evaluate(() => {
      const dialog = document.querySelector('[role="dialog"]');
      return {
        open: Boolean(dialog),
        focusInside: Boolean(dialog && dialog.contains(document.activeElement)),
      };
    });
    if (!dialogState.open || !dialogState.focusInside) {
      interactiveIssues.push({
        state: "inventory-modal-focus",
        error: `Expected focus inside dialog, got ${JSON.stringify(dialogState)}`,
      });
    }
    const axeModal = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    if (axeModal.violations.length) {
      interactiveIssues.push({
        state: "inventory-event-modal",
        violations: axeModal.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          help: v.help,
          count: v.nodes.length,
        })),
      });
    }
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    const closedCheck = await page.evaluate(() => ({
      open: Boolean(document.querySelector('[role="dialog"]')),
      returnedToTrigger: document.activeElement?.textContent?.includes("Record Receipt") ?? false,
    }));
    if (closedCheck.open || !closedCheck.returnedToTrigger) {
      interactiveIssues.push({
        state: "inventory-modal-escape",
        error: `Expected dialog close & focus return to Record Receipt, got ${JSON.stringify(closedCheck)}`,
      });
    }
  }

  await browser.close();

  const issues = results.filter(
    (r) =>
      r.axeViolations.length > 0 ||
      r.domAudit.overflowX ||
      r.domAudit.h1Count !== 1 ||
      r.domAudit.skippedHeadings.length > 0 ||
      r.domAudit.unnamedButtons.length > 0 ||
      r.domAudit.unnamedLinks.length > 0 ||
      r.domAudit.unlabelledInputs.length > 0 ||
      r.domAudit.skipTargetExists === false ||
      !r.domAudit.hasMain ||
      r.domAudit.mainCount !== 1 ||
      r.domAudit.errorTextPresent,
  );

  const report = {
    routesAudited: routes.length + 1,
    totalViewportChecks: results.length,
    issuesCount: issues.length,
    issues,
    interactiveIssues,
    failedAssetOrApiRequests,
    consoleErrors,
    pageErrors,
  };

  console.log(JSON.stringify(report, null, 2));

  if (
    issues.length > 0 ||
    interactiveIssues.length > 0 ||
    failedAssetOrApiRequests.length > 0 ||
    pageErrors.length > 0
  ) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
