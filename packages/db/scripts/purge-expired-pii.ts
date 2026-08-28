// NFR-4 — DPDP retention cron entrypoint. Wire to a daily scheduler (INF-6).
// `pnpm --filter @sayyed/db db:purge-pii`
import { prisma, purgeExpiredPii, DPDP_RETENTION_DAYS } from "../src/index";

async function main() {
  const nowIso = new Date().toISOString();
  const deleted = await purgeExpiredPii(prisma, { nowIso });
  console.info(`[purge-pii] ${nowIso} windows=${JSON.stringify(DPDP_RETENTION_DAYS)} deleted=${JSON.stringify(deleted)}`);
  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error("[purge-pii] failed", err);
  await prisma.$disconnect();
  process.exit(1);
});
