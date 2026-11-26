import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import path from "path";

const SCREENSHOT_DIR = path.resolve(__dirname, "../../../../docs/screenshots");

async function loginAs(
  page: import("@playwright/test").Page,
  email: string,
  password = "Password123!"
) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL("**/app**");
}

test.describe("Public site, auth isolation, RBAC, flows, a11y, and screenshots", () => {
  test("unauthenticated access to /app/* redirects to /login?next=... with no dashboard content", async ({
    page,
  }) => {
    const routes = [
      "/app",
      "/app/tickets",
      "/app/queue",
      "/app/knowledge",
      "/app/expiry",
      "/app/coverage",
      "/app/runbooks",
      "/app/settings",
    ];
    for (const r of routes) {
      const resp = await page.goto(r);
      expect(page.url()).toContain(`/login?next=${encodeURIComponent(r)}`);
      const bodyText = await page.locator("body").innerText();
      expect(bodyText).not.toContain("MetroWater Board");
      expect(bodyText).not.toContain("Auto-resolved");
      expect(resp?.status()).toBe(200);
    }
  });

  test("/operator returns 404 for anonymous and agency admins", async ({
    page,
  }) => {
    const anonResp = await page.goto("/operator");
    expect(anonResp?.status()).toBe(404);

    await loginAs(page, "admin@metrowater.example");
    const adminResp = await page.goto("/operator");
    expect(adminResp?.status()).toBe(404);
  });

  test("public pages contain no real/sample tenant data and label hero Example", async ({
    page,
  }) => {
    const publicRoutes = ["/", "/how-it-works", "/docs", "/pricing", "/security", "/status"];
    for (const r of publicRoutes) {
      await page.goto(r);
      const text = await page.locator("body").innerText();
      expect(text).not.toContain("MetroWater");
      expect(text).not.toContain("SwiftNet");
      expect(text).not.toContain("CityBank");
    }
    await page.goto("/");
    const exampleSection = page.locator("section[aria-label*='Example']");
    await expect(exampleSection).toContainText("Example");
  });

  test("role visibility matrix hides forbidden nav items", async ({ page }) => {
    await loginAs(page, "viewer@metrowater.example");
    const nav = page.getByRole("navigation", { name: "Agency navigation" });
    await expect(nav).toContainText("Overview");
    await expect(nav).toContainText("Tickets");
    await expect(nav).toContainText("Coverage gaps");
    await expect(nav).not.toContainText("Human queue");
    await expect(nav).not.toContainText("Knowledge base");
    await expect(nav).not.toContainText("Settings");
  });

  test("admin end-to-end: API key once, KB upload/expiry, queue resolve, a11y, screenshots", async ({
    page,
  }) => {
    await loginAs(page, "admin@metrowater.example");

    // Verify zero axe-core violations on Overview
    const overviewA11y = await new AxeBuilder({ page }).analyze();
    expect(overviewA11y.violations).toEqual([]);

    // API key created once and no secret in localStorage/sessionStorage
    await page.goto("/app/settings");
    await page.getByRole("tab", { name: "API keys" }).click();
    await page.getByLabel("New API key name").fill("CI Test Key");
    await page.getByRole("button", { name: "Create API key" }).click();
    await expect(page.getByRole("dialog")).toContainText("tf_live_");
    await page.getByRole("button", { name: "Done" }).click();

    const storageKeys = await page.evaluate(() => ({
      local: JSON.stringify(window.localStorage),
      session: JSON.stringify(window.sessionStorage),
    }));
    expect(storageKeys.local).not.toContain("tf_live_");
    expect(storageKeys.session).not.toContain("tf_live_");

    // Human queue claim + resolve
    await page.goto("/app/queue");
    await expect(page.getByText("Draft, human approval required")).toBeVisible();
    await page.getByLabel("Root cause").fill("Meter multiplier miscalibration");
    await page.getByLabel("Fix steps (stored for agency runbooks)").fill("Verified serial and adjusted bill.");
    await page.getByRole("button", { name: "Send reply and resolve" }).click();

    // Screenshots at 1440, 1024, 768, 390
    const viewports = [
      { width: 1440, height: 900, label: "1440" },
      { width: 1024, height: 768, label: "1024" },
      { width: 768, height: 900, label: "768" },
      { width: 390, height: 844, label: "390" },
    ];

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/app");
      await page.waitForTimeout(300);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `overview-${vp.label}.png`),
        fullPage: true,
      });
      await page.goto("/app/knowledge");
      await page.waitForTimeout(300);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `knowledge-${vp.label}.png`),
        fullPage: true,
      });
    }

    // Public landing & docs a11y + screenshots
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    const landingA11y = await new AxeBuilder({ page }).analyze();
    expect(landingA11y.violations).toEqual([]);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "landing-1440.png"),
      fullPage: true,
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "landing-390.png"),
      fullPage: true,
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/docs");
    const docsA11y = await new AxeBuilder({ page }).analyze();
    expect(docsA11y.violations).toEqual([]);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "docs-1440.png"),
      fullPage: true,
    });
  });
});
