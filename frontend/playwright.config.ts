import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.E2E_PORT || "3100");
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("E2E_PORT no es válido.");
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: process.env.E2E_REAL === "true" ? "real.spec.ts" : "crm.spec.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: "list",
  use: {
    baseURL,
    channel: "chrome",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "escritorio", use: { ...devices["Desktop Chrome"] } },
    { name: "movil", use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
  webServer: {
    command: `npm run start -- --port ${port}`,
    url: baseURL,
    reuseExistingServer: false,
    env: { APP_URL: baseURL, NEXT_TELEMETRY_DISABLED: "1", OIDC_ISSUER: "", OIDC_CLIENT_ID: "" },
    timeout: 30000,
  },
});
