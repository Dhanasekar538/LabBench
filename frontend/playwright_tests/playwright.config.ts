import { defineConfig } from "@playwright/test";
import path from "node:path";

// Load env at runtime without echoing it (SEED_USER_PASSWORD, Supabase keys for the dev server).
for (const f of [path.resolve(__dirname, "../.env"), path.resolve(__dirname, "../../.env")]) {
  try {
    process.loadEnvFile(f);
  } catch {
    /* file absent: fine */
  }
}

// Port 3100 for e2e (the API tier uses 3101).
const port = Number(process.env.PORT_FRONTEND || 3100);
const baseURL = process.env.BASE_URL || `http://localhost:${port}`;

export default defineConfig({
  testDir: "./e2e",
  outputDir: process.env.PW_OUTPUT_DIR || "./test-results/default",
  workers: 2, // project rule: low-memory tuning
  fullyParallel: false,
  timeout: 90_000,
  expect: { timeout: 30_000 },
  reporter: [["list"], ["json", { outputFile: process.env.PLAYWRIGHT_JSON_OUTPUT_NAME }]],
  use: {
    baseURL,
    screenshot: "on",
    trace: "retain-on-failure",
    video: "retain-on-failure",
    actionTimeout: 30_000,
    navigationTimeout: 90_000,
  },
  webServer: {
    command: `npx next dev -p ${port}`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 240_000,
    cwd: path.resolve(__dirname, ".."),
    stdout: "pipe",
    stderr: "pipe",
  },
});
