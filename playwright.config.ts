import { defineConfig, devices } from "@playwright/test";

// End-to-end tests run against a production build with a throwaway SQLite database.
const PORT = 3100;

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0, // a retry would meet a database the first attempt already claimed
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    timezoneId: "Asia/Kolkata",
    ...devices["Desktop Chrome"],
  },
  webServer: {
    // Every run starts from an empty database, so the first browser can claim the Student role.
    command: `rm -f .data/e2e.db .data/e2e.db-wal .data/e2e.db-shm && npm run build && npm run start -- -p ${PORT}`,
    url: `http://localhost:${PORT}/api/auth/status`,
    timeout: 300_000,
    reuseExistingServer: false,
    env: {
      NEXT_PUBLIC_GUARDIAN_INVITE: "1", // the two-device flow links him by invite code
      TURSO_DATABASE_URL: "file:./.data/e2e.db",
      TURSO_AUTH_TOKEN: "",
      SETUP_CODE: "e2e-setup-code",
      CRON_SECRET: "e2e-cron-secret-123",
      NODE_OPTIONS: "--max-old-space-size=4096",
    },
  },
});
