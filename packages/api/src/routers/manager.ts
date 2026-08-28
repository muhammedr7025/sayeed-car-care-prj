import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { assertZoneAccess, AccessDeniedError } from "@sayyed/auth";
import { formatUtcOffset } from "@sayyed/slot-availability";
import { router, managerProcedure } from "../trpc";
import { assertRepos } from "../repos";
import { DEFAULT_SCHEDULING } from "../scheduling-config";

/** Minutes of tolerance before a late/missing arrival counts as an SLA
 *  breach (MGR-1). TODO(ADM-2): make this admin-configurable per zone. */
const SLA_GRACE_MINUTES = 15;

/** UTC ms → the local calendar date (fixed offset, no DST in India) as YYYY-MM-DD. */
function localDate(nowMs: number, offsetMinutes: number): string {
  return new Date(nowMs + offsetMinutes * 60_000).toISOString().slice(0, 10);
}

export const managerRouter = router({
  /**
   * A zone's today-at-a-glance operational snapshot (MGR-1; PRD §10.6).
   * `assertZoneAccess` rejects a manager requesting a zone outside their
   * own `zoneIds` with FORBIDDEN, before any data is queried — a manager
   * can never even learn whether a booking exists in someone else's zone.
   */
  dashboard: managerProcedure
    .input(
      z.object({
        zoneId: z.string().min(1),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      })
    )
    .query(async ({ ctx, input }) => {
      assertRepos(ctx);
      try {
        assertZoneAccess(ctx.principal, input.zoneId);
      } catch (err) {
        if (err instanceof AccessDeniedError) {
          throw new TRPCError({ code: "FORBIDDEN", message: err.message });
        }
        throw err;
      }

      const offset = formatUtcOffset(DEFAULT_SCHEDULING.utcOffsetMinutes);
      const date = input.date ?? localDate(ctx.now(), DEFAULT_SCHEDULING.utcOffsetMinutes);
      const rangeStartIso = `${date}T00:00:00${offset}`;
      const rangeEndIso = new Date(Date.parse(rangeStartIso) + 24 * 60 * 60 * 1000).toISOString();

      return ctx.repos.managerDashboard.getZoneDashboard({
        zoneId: input.zoneId,
        rangeStartIso,
        rangeEndIso,
        nowIso: new Date(ctx.now()).toISOString(),
        slaGraceMinutes: SLA_GRACE_MINUTES,
      });
    }),

  /** Today's dispatched jobs in a zone, one card per `JobStatus` column
   *  (MGR-4). A booking with no `Job` yet has nothing to show here — that's
   *  MGR-2's dispatch queue, not this board. */
  jobBoard: managerProcedure
    .input(
      z.object({
        zoneId: z.string().min(1),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      })
    )
    .query(async ({ ctx, input }) => {
      assertRepos(ctx);
      try {
        assertZoneAccess(ctx.principal, input.zoneId);
      } catch (err) {
        if (err instanceof AccessDeniedError) {
          throw new TRPCError({ code: "FORBIDDEN", message: err.message });
        }
        throw err;
      }

      const offset = formatUtcOffset(DEFAULT_SCHEDULING.utcOffsetMinutes);
      const date = input.date ?? localDate(ctx.now(), DEFAULT_SCHEDULING.utcOffsetMinutes);
      const rangeStartIso = `${date}T00:00:00${offset}`;
      const rangeEndIso = new Date(Date.parse(rangeStartIso) + 24 * 60 * 60 * 1000).toISOString();

      return ctx.repos.managerDashboard.listJobBoard({ zoneId: input.zoneId, rangeStartIso, rangeEndIso });
    }),

  /**
   * A worker's operational metrics over a date range (PERF-1) — jobs
   * completed, average rating (RATE-1's `Review`), punctuality, and upsell
   * conversion. Manager-gated but not zone-scoped to a specific worker the
   * way `dispatch.zoneRoster` is — this is internal staff analytics, not
   * customer data, and a manager legitimately reviewing a worker who's
   * moved zones is a normal case; documented as a simplification, not an
   * oversight.
   */
  workerPerformance: managerProcedure
    .input(
      z.object({
        workerId: z.string().min(1),
        from: z.string().datetime({ offset: true }),
        to: z.string().datetime({ offset: true }),
      })
    )
    .query(async ({ ctx, input }) => {
      assertRepos(ctx);
      if (Date.parse(input.to) <= Date.parse(input.from)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "`to` must be after `from`" });
      }

      const [metrics, rating] = await Promise.all([
        ctx.repos.performance.metricsForWorker(input.workerId, { fromIso: input.from, toIso: input.to }),
        ctx.repos.review.workerSummary(input.workerId),
      ]);

      return { ...metrics, averageRating: rating.averageRating, reviewCount: rating.reviewCount };
    }),
});
