import { defineConfig, devices } from "@playwright/test";

const isCI = !!process.env.CI;
const PORT = { customer: 3001, worker: 3002, manager: 3003, admin: 3004 } as const;
const url = (p: number) => `http://localhost:${p}`;

const server = (filter: string, port: number) => ({
  command: `pnpm --filter ${filter} dev`,
  url: url(port),
  timeout: 120_000,
  reuseExistingServer: !isCI,
});

export default defineConfig({
  testDir: ".",
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  workers: isCI ? 2 : undefined,
  reporter: isCI ? [["github"], ["list"]] : "list",
  use: { trace: "on-first-retry" },
  projects: [
    {
      name: "customer",
      testMatch: /apps\/customer\/e2e\/.*\.spec\.ts$/,
      use: { ...devices["Desktop Chrome"], baseURL: url(PORT.customer) },
    },
    {
      name: "worker",
      testMatch: /apps\/worker\/e2e\/.*\.spec\.ts$/,
      use: { ...devices["Pixel 7"], baseURL: url(PORT.worker) },
    },
    {
      name: "manager",
      testMatch: /apps\/manager\/e2e\/.*\.spec\.ts$/,
      use: { ...devices["Desktop Chrome"], baseURL: url(PORT.manager) },
    },
    {
      name: "admin",
      testMatch: /apps\/admin\/e2e\/.*\.spec\.ts$/,
      use: { ...devices["Desktop Chrome"], baseURL: url(PORT.admin) },
    },
  ],
  webServer: [
    server("@sayyed/customer-portal", PORT.customer),
    server("@sayyed/worker-portal", PORT.worker),
    server("@sayyed/manager-portal", PORT.manager),
    server("@sayyed/admin-portal", PORT.admin),
  ],
});
