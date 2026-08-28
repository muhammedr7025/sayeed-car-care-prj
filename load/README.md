# Load & performance gates

## NFR-2 · Lighthouse CI (`lighthouserc.json`)

Customer Portal booking flow must be **interactive < 2.5 s** on simulated 4G.

```sh
pnpm --filter @sayyed/customer-portal build
pnpm --filter @sayyed/customer-portal start &   # serves :3000
pnpm perf:lh                                    # lhci autorun, reads lighthouserc.json
```

CI runs this against a preview deploy in `.github/workflows/perf.yml` (manual
`workflow_dispatch` + nightly). The `interactive` assertion is `error`-level; a
breach fails the job.

## NFR-3 · Load test (`booking-confirm.js`)

Covers `booking.confirm` (tRPC) and the Razorpay `payment.captured` webhook.

```sh
BASE_URL=https://staging.sayyedcarcare.in \
BOOKING_IDS=bk_1,bk_2,bk_3 \
RZP_WEBHOOK_SECRET=... \
pnpm perf:load
```

### Documented Phase-1 thresholds (release blockers)

| Path | p95 | p99 | error rate |
|---|---|---|---|
| `booking.confirm` | < 800 ms | < 1500 ms | < 1 % |
| Razorpay webhook | < 400 ms | < 900 ms | < 1 % |

Sustained load: 20 concurrent VUs on confirm for 2 min; 30 req/s constant on the
webhook for 3 min. A regression that breaks a threshold must ship with a fix and
a unit-level regression test at the bottleneck (per the ticket).

> Requires [`k6`](https://k6.io) on `PATH`. Not run in the default `pnpm test`
> pipeline — it needs a disposable staging stack with seeded DRAFT bookings.
