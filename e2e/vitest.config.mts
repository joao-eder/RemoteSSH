import { defineConfig } from "vitest/config";

/** End-to-end tests: launch the real Electron app (production build) via playwright-core.
 * Run with `npm run test:e2e` — under Xvfb on Linux CI (`npm run build` first).
 * The app targets Linux; running this on other desktops is not representative. */
export default defineConfig({
  test: {
    include: ["e2e/**/*.test.ts"],
    environment: "node",
    testTimeout: 180_000,
    hookTimeout: 120_000,
    // one Electron instance at a time (each test file launches its own app)
    fileParallelism: false,
  },
});
