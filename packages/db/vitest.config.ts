import { defineConfig } from "vitest/config";

// Default (`pnpm test`) — unit tests only; integration tests need a live DB.
export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    exclude: ["**/node_modules/**", "src/**/*.int.test.ts"],
  },
});
