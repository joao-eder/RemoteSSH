/**
 * End-to-end flows against the real Electron app (production build in dist/).
 * No SSH/serial hardware is needed: these cover boot, host creation (auto-save +
 * host card), the serial setup screen and the Settings form, each against an
 * isolated profile (REMOTESSH_USER_DATA).
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { afterAll, beforeAll, describe, it } from "vitest";
// Playwright's own `expect` (locator assertions like toBeVisible/toHaveValue)
// — the vitest expect cannot handle Playwright locators.
import { expect, _electron as electron, type ElectronApplication, type Page } from "@playwright/test";

const require = createRequire(import.meta.url);
const electronPath = require("electron") as string;
const repoRoot = fileURLToPath(new URL("..", import.meta.url));

let app: ElectronApplication;
let page: Page;
let userDataDir: string;

beforeAll(async () => {
  userDataDir = mkdtempSync(path.join(tmpdir(), "remotessh-e2e-"));
  app = await electron.launch({
    args: [repoRoot, "--no-sandbox", "--disable-gpu"],
    executablePath: electronPath,
    env: { ...process.env, REMOTESSH_USER_DATA: userDataDir } as Record<string, string>,
  });
  page = await app.firstWindow();
  await page.waitForLoadState("domcontentloaded");
}, 120_000);

afterAll(async () => {
  await app?.close().catch(() => undefined);
  if (userDataDir) rmSync(userDataDir, { recursive: true, force: true });
});

describe("RemoteSSH app", () => {
  it("boots straight to the Hosts view", async () => {
    await expect(page.getByPlaceholder("Find a host or ssh user@hostname...")).toBeVisible({ timeout: 30_000 });
    // exact: the split button also renders a "New host: mais opções" arrow button
    await expect(page.getByRole("button", { name: "New host", exact: true })).toBeVisible();
  });

  it("creates a host through the details panel (auto-save) and shows the card", async () => {
    await page.getByRole("button", { name: "New host", exact: true }).click();
    const label = `E2E ${Date.now()}`;
    await page.getByPlaceholder("IP or Hostname").fill("192.0.2.99");
    await page.getByPlaceholder("Label").fill(label);
    // the debounced auto-save (450ms) persists the host and the card appears
    await expect(page.getByText(label).first()).toBeVisible({ timeout: 10_000 });
    // back to the hosts list without connecting
    await page.getByRole("button", { name: "Fechar painel" }).click();
    await expect(page.getByPlaceholder("Find a host or ssh user@hostname...")).toBeVisible();

    // right-click context menu (design "Host actions"): Connect/Add Telnet/Duplicate/Remove
    // the card's accessible name also carries the subtitle, so no exact match here
    const card = page.getByRole("button", { name: label });
    await card.click({ button: "right" });
    await expect(page.getByRole("menuitem", { name: "Connect" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Add Telnet" })).toBeVisible();
    await page.getByRole("menuitem", { name: "Duplicate" }).click();
    await expect(page.getByRole("button", { name: `${label} (cópia)` })).toBeVisible({ timeout: 10_000 });
  });

  it("opens the serial setup and closes it without hardware", async () => {
    await page.getByRole("button", { name: "Serial" }).click();
    // "Serial Port" renders as a hidden <select> option when no ports are found
    // (runner without serial hardware); the "Baud rate" label is always visible
    await expect(page.getByText("Baud rate")).toBeVisible({ timeout: 10_000 });
    await page.getByRole("button", { name: "Close" }).click();
    await expect(page.getByPlaceholder("Find a host or ssh user@hostname...")).toBeVisible({ timeout: 10_000 });
  });

  it("applies the terminal font size from Settings", async () => {
    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("menuitem", { name: "Settings" }).click();
    const size = page.getByLabel("Font size");
    await size.fill("18");
    await expect(size).toHaveValue("18");
    const stored = await page.evaluate(() => window.localStorage.getItem("remotessh.terminalSettings"));
    expect(JSON.parse(stored ?? "{}").fontSize).toBe(18);
    // live application: the font size input in the terminal side panel reads the same store
    await page.getByRole("button", { name: "← Back to Hosts" }).click();
    await expect(page.getByPlaceholder("Find a host or ssh user@hostname...")).toBeVisible();
  });
});
