import { defineConfig } from "vitest/config";

// `pnpm --filter @sayyed/db test:integration` — needs DATABASE_URL → a live,
// disposable Postgres (`docker compose up -d` + `prisma db push`).
export default defineConfig({
  test: {
    include: ["src/**/*.int.test.ts"],
    testTimeout: 20_000,
    hookTimeout: 20_000,
    fileParallelism: false,
  },
});
