import { test, expect } from "@playwright/test";
import path from "node:path";
import { waitForIslandElement } from "./lib/hydration.js";
import { BASE } from "./lib/constants.js";

const VECTORS_DIR = "packages/cnml-test-vectors/src/vectors";

async function waitForHydration(page) {
  await page.getByText("Drop a CNML file here").waitFor({ state: "visible", timeout: 30_000 });
  await waitForIslandElement(page, "input[type=file]");
}

async function verifyR60(page) {
  const vectorPath = path.resolve(VECTORS_DIR, "R60.cnml.xml");
  await page.locator('input[type="file"]').setInputFiles(vectorPath);
  await expect(page.getByText(/XML well-formed/i).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(".cnml-tile", { hasText: /^3\. Signature valid/ })).toContainText(/[✓?]/, { timeout: 30_000 });
}

test("verify page works offline after one online visit", async ({ page, context }) => {
  await page.goto(`${BASE}/verify`, { waitUntil: "commit" });
  await waitForHydration(page);

  await page.evaluate(async () => {
    if ("serviceWorker" in navigator) {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise((resolve) => {
          navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true });
        });
      }
    }
  });
  // Warm the controlled cache with the page and the lazy verification modules.
  await page.reload({ waitUntil: "load" });
  await waitForHydration(page);
  await page.waitForFunction(() => Boolean(navigator.serviceWorker && navigator.serviceWorker.controller), null, { timeout: 15_000 });
  await verifyR60(page);
  await page.waitForTimeout(500);

  await context.setOffline(true);
  await page.reload({ waitUntil: "load" });
  await waitForHydration(page);
  await verifyR60(page);
  await context.setOffline(false);
});
