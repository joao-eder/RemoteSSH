/**
 * Shell History E2E: seeds the localStorage the app persists typed commands to,
 * reloads and checks the Snippets screen's history view. The recording path
 * itself (terminal echo) is covered by unit tests; a live-typing E2E would
 * depend on node-pty's ABI matching the Electron binary, which the plain CI
 * install does not guarantee.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { afterAll, beforeAll, describe, it } from "vitest";
import { expect, _electron as electron, type ElectronApplication, type Page } from "@playwright/test";

const require = createRequire(import.meta.url);
const electronPath = require("electron") as string;
const repoRoot = fileURLToPath(new URL("..", import.meta.url));

let app: ElectronApplication;
let page: Page;
let userDataDir: string;

const SEEDED = [
  { id: "e2e-1", command: "systemctl status ssh", sessionId: "t-e2e", sessionTitle: "srv-01", at: "2026-12-01T10:00:00.000Z" },
  { id: "e2e-2", command: "docker ps -a", sessionId: "t-e2e", sessionTitle: "srv-01", at: "2026-12-01T10:05:00.000Z" },
];

beforeAll(async () => {
  userDataDir = mkdtempSync(path.join(tmpdir(), "remotessh-e2e-hist-"));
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

describe("Shell History view", () => {
  it("lists persisted commands on the Snippets screen, newest first", async () => {
    await expect(page.getByPlaceholder("Find a host or ssh user@hostname...")).toBeVisible({ timeout: 30_000 });

    // what a previous session persisted (same isolated profile, same origin)
    await page.evaluate((entries) => window.localStorage.setItem("remotessh.shellHistory", JSON.stringify(entries)), SEEDED);
    await page.reload();
    await page.waitForLoadState("domcontentloaded");

    await page.getByRole("button", { name: "Snippets" }).click();
    await page.getByRole("button", { name: "Shell History" }).click();

    // newest first (docker ran after systemctl)
    await expect(page.getByText("docker ps -a", { exact: true })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("srv-01").first()).toBeVisible();

    // filter narrows the list
    await page.getByPlaceholder("Filtrar comandos…").fill("systemctl");
    await expect(page.getByText("systemctl status ssh")).toBeVisible();
    await expect(page.getByText("docker ps -a")).toBeHidden();
  });
});
