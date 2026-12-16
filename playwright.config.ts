import { defineConfig } from "@playwright/test";
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) throw new Error("Set TEST_DATABASE_URL to a disposable local PostgreSQL database ending in _test.");
const parsed = new URL(testUrl);
if (!["localhost", "127.0.0.1"].includes(parsed.hostname) || !parsed.pathname.endsWith("_test")) {
  throw new Error("E2E tests only run against a disposable local database ending in _test.");
}
process.env.DATABASE_URL = testUrl;
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 45_000,
  use: {
    baseURL: "http://localhost:3100",
    viewport: { width: 1440, height: 1000 },
    launchOptions: { executablePath: process.env.TEST_BROWSER_PATH },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm start -- --hostname 127.0.0.1 --port 3100",
    url: "http://localhost:3100/entrar",
    reuseExistingServer: !process.env.CI,
    env: {
      DATABASE_URL: testUrl,
      AUTH_SECRET: "local-build-placeholder-not-for-production-0123456789",
      AUTH_URL: "http://localhost:3100",
      AUTH_GOOGLE_ID: "local-test-placeholder",
      AUTH_GOOGLE_SECRET: "local-test-placeholder",
    },
  },
});
