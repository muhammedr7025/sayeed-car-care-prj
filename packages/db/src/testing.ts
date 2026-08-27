import { PrismaClient } from "@prisma/client";

class RollbackSignal extends Error {}

/**
 * Runs `fn` against a real database inside a transaction that is ALWAYS rolled
 * back, so integration tests leave no trace and can run in any order.
 *
 * `DATABASE_URL` must point at a disposable test database — see the `integration`
 * job in `.github/workflows/ci.yml` (or `docker compose up -d` locally).
 */
export async function withRollback<T>(fn: (tx: PrismaClient) => Promise<T>): Promise<T> {
  const prisma = new PrismaClient();
  let captured: { value: T } | undefined;
  try {
    await prisma
      .$transaction(async (tx) => {
        captured = { value: await fn(tx as unknown as PrismaClient) };
        throw new RollbackSignal();
      })
      .catch((err: unknown) => {
        if (!(err instanceof RollbackSignal)) throw err;
      });
    if (!captured) throw new Error("withRollback: callback did not complete");
    return captured.value;
  } finally {
    await prisma.$disconnect();
  }
}
