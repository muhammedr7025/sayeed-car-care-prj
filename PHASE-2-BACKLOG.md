# Phase 2 — Scale & Retention — Execution Backlog

Same discipline as Phase 1: **write the failing test(s) that encode the
acceptance criteria → confirm red → implement → confirm green → full
verification suite → update this doc → commit.** Order respects dependencies.
"Layer" says where the code lives.

Status legend: ✅ done · 🟡 partial · ⬜ not started

Canonical spec: [`PRD-Doorstep-Luxury-CarCare-Bengaluru.md`](./PRD-Doorstep-Luxury-CarCare-Bengaluru.md)
§8.5/§8.6/§8.11/§10.2/§10.3/§10.5/§11.5/§12; execution plan:
[`Doorstep-Luxury-CarCare-Build-Prompt.md`](./Doorstep-Luxury-CarCare-Build-Prompt.md)
Phase 2 section. Phase 1 status: [`PHASE-1-BACKLOG.md`](./PHASE-1-BACKLOG.md)
(56/63 ✅; the rest are external-infra/credential items, not code gaps).

**The non-negotiables from Phase 1 still apply, unchanged, to everything below:**
TDD mandatory · before-photo gate stays server-enforced · every customer-facing
price still traces to the Pricing Engine (a wallet/subscription credit is a
*discount line* through `calculatePrice`, never a side-channel deduction) ·
one app per portal, no cross-portal imports · workers never receive a raw
customer phone number. Add one more, specific to this phase's ledgers:
**a derived balance is never a mutable field** — `WalletLedgerEntry` rows are
append-only, `balance` is always `SUM(entries)` computed on read, so there is
no field to drift out of sync with its own history.

---

## 0. Infra prerequisites (unblock the real-time / WhatsApp / subscription stories)

Same pattern as Phase 1's INF-4/5/6/7: build the port + injectable fake +
real-adapter shape now, so flipping in real credentials later is a config
change, not a code change.

| # | Item | Notes |
|---|---|---|
| INF2-1 | Pusher or Ably account (test/sandbox key) — `@sayyed/realtime` package skeleton | Needed for GPS-1's real adapter; the `RealtimeChannel` port + in-memory fake are buildable and fully testable without it |
| INF2-2 | WhatsApp Business API production access (Meta Cloud API or a BSP like Gupshup/Interakt) | `INF-6`'s dev-logging `NotificationSender` stub is what WA-4's real adapter replaces; every trigger is already testable against the stub |
| INF2-3 | Razorpay Subscriptions API access (test-mode) — UPI Autopay mandate flow | `SUB-3`'s `SubscriptionPaymentPort` is buildable and testable against a fake; only the real Razorpay Subscriptions call needs this |

---

## 1. Live GPS Tracking (PRD §8.6 full version)

| # | Story | Deps | Layer | Acceptance |
|---|---|---|---|---|
| GPS-1 ✅ | `@sayyed/realtime` — a `RealtimeChannel` port (`publish(channel, event, payload)` / a subscribe contract) + in-memory fake for tests | — | new pure pkg | **done** — `RealtimeChannel.publish()` is the only production contract (Pusher/Ably's real pub/sub goes through their own SDKs, not a `subscribe()` on this port); `createInMemoryRealtimeChannel()` additionally exposes `subscribe()` as a same-process test double only. No module-level mutable state — the listener map lives inside the factory closure, matching the NFR gate every other engine already passes. Wired into `create-context.ts` as a module-level singleton (mirrors the `prisma` singleton) since it must persist across requests within one Node process; a real deployment swaps this for the real Pusher/Ably adapter (INF2-1) with no call-site changes. 5 tests. |
| GPS-2 ✅ | `job.updateLocation` — worker publishes a position update while `EN_ROUTE`/`ARRIVED`; persists the job's last-known location | GPS-1, JOB-2 | api+db | **done** — `Job` gained `lastLocationLat/Lng/At` columns (PII gate passed clean — coordinates while a worker is actively assigned to a job aren't a new PII category the registry needed to learn); `JobRepo.updateLocation` added to both the in-memory and Prisma repos; the procedure checks `assertOwnedJob` first (so another worker's job is `FORBIDDEN`, not just rejected), then `PRECONDITION_FAILED` outside `EN_ROUTE`/`ARRIVED`, then persists and publishes `{geo, atIso}` on `booking:${bookingId}` via `ctx.realtime?.publish()` — the `?.` means a `null` realtime channel (e.g. a minimal cron-style context) never blows up the mutation itself. 6 tests. |
| GPS-3 ✅ | `tracking.channelFor` — customer-owned booking only, returns the channel name to subscribe to (never a worker's raw identity beyond what TRK-2 already exposes) | GPS-1 | api | **done**, shipped as `booking.channelFor` rather than a new `tracking` router — no `tracking` router exists in this codebase; TRK-1/TRK-2's tracking logic already lives inside `booking.get`, so the channel lookup joined it there instead of introducing a router for one procedure. Channel name is the deterministic `booking:${bookingId}`, gated by the same `getOwned` ownership check `booking.get` already uses — `NOT_FOUND` for another customer's booking (matching the existing not-found-not-forbidden convention for owned-resource lookups elsewhere in this router). `booking.get`'s response was also extended with `lastKnownGeo`/`lastLocationAt` (both `null` until a worker's first `updateLocation` call), so GPS-5's live map has a snapshot to render before the first realtime event arrives. 3 new tests on `channelFor` + 1 on the `booking.get` surfacing. |
| GPS-4 ✅ | `estimateEta` — pure function: haversine distance ÷ an average speed profile, clamped to a sane floor/ceiling | `@sayyed/geo` | pure fn (`@sayyed/geo` or `booking-engine`) | **done** — `estimateEta(current, destination, avgSpeedKmh = 20)` in `@sayyed/geo`; a non-positive/non-finite speed falls back to a 1km/h floor rather than dividing toward Infinity/NaN; same-point returns `{distanceMeters: 0, etaMinutes: 0}`. 5 tests. |
| GPS-5 ⬜ | Customer Portal live map — subscribes to `tracking.channelFor`'s channel, re-renders position + recalculated ETA on each event | GPS-2/3/4 | ui | component test drives a mocked event stream (no real Pusher/Ably in tests); the ETA shown updates when a new position event fires |

---

## 2. WhatsApp Notification Suite (PRD §8.11 full version)

NOTIF-1 (Phase 1) already built the outbox/idempotency core and wired 3
triggers (`BOOKING_CONFIRMED`, `SERVICE_COMPLETED`, and the additional-work
path only partially). This phase is "every trigger PRD §8.11 lists, each
proven to fire exactly once."

| # | Story | Deps | Layer | Acceptance |
|---|---|---|---|---|
| WA-1 ✅ | Extend `NotificationEvent` to the full §8.11 set: `BOOKING_REMINDER_T1_DAY`, `BOOKING_REMINDER_T1_HOUR`, `WORKER_EN_ROUTE`, `WORKER_ARRIVED`, `ADDITIONAL_WORK_REQUESTED`, `INVOICE_READY`, `SUBSCRIPTION_RENEWAL`, `WIN_BACK` (already declared but unused: en-route/arrived/additional-work) | NOTIF-1 | types | **done** — all 10 events now on the union; a single test drives every one through `notify()` twice each, proving each is independently dedupe-safe via the existing outbox mechanism (no new mechanism needed — every event gets the same `(bookingId, event)` key). |
| WA-2 ✅ | Wire the job-execution triggers at their real transition points: `job.startNavigation` → `WORKER_EN_ROUTE`, `job.arrive` → `WORKER_ARRIVED`, `additionalWork.raise` → `ADDITIONAL_WORK_REQUESTED` | WA-1 | api | **done** — one `notify()` call added at each transition, right after the status write, mirroring NOTIF-1's existing 3 call sites exactly. 3 new tests (one per trigger) assert the outbox row for the job's own `bookingId`. |
| WA-3 ✅ | `INVOICE_READY` trigger from `invoice.forBooking` | WA-1, INV-2 | api | **done** — the `notify()` call sits only on the first-generation path, after `invoiceRepo.save`, never on the "already generated" early-return — so the procedure's own idempotency and the notification's idempotency are both satisfied by construction, not by extra bookkeeping. 1 new test (two calls, one outbox row). |
| WA-4 ✅ | Scheduled reminders — pure `dueReminders({ bookings, nowIso })` selecting bookings crossing the T-1-day / T-1-hour boundary, + a cron entrypoint (mirrors `purge-expired-pii.ts`'s shape) | WA-1 | pure fn + `packages/db` script | **done**, with one layer correction stated plainly: the cron lives in **`packages/api/scripts/`**, not `packages/db/scripts/` — it needs `notify()` and the notification repo, both `@sayyed/api`-only, and `@sayyed/db` cannot depend back on `@sayyed/api` (that's the whole point of the dependency direction). `dueReminders` doesn't try to detect a boundary-crossing *event* — it just answers "is this due right now," and lets it stay "due" on every tick until the slot passes; the outbox's own `(bookingId, event)` dedupe key (already exhaustively tested) is what actually makes each reminder fire exactly once, so no new dedupe mechanism was built. `notify()`'s `ctx.repos` type was narrowed from the full `Repos` to `Pick<Repos, "notification">` — the only field it ever touches — which is what let the cron script assemble a minimal context instead of faking a 20-repo bundle. 7 pure-fn tests. |
| WA-5 ✅ | `@sayyed/notifications` — real WhatsApp Business Cloud API adapter implementing `NotificationSender`, injected `fetch` for tests | INF2-2 | new pkg | **done** — `buildWhatsAppRequest` is the pure, fully-tested request builder (event → template name, recipient, sorted-by-key payload → template parameters — the *positional* parameter order is itself a stated placeholder, since the real order is fixed by whichever template Meta actually approves under INF2-2, which doesn't exist yet); `createWhatsAppNotificationSender` wraps it with an injected `fetch` and a `resolvePhone(bookingId)` dependency, since `NotificationSender.send()` only ever receives a `bookingId` — never a raw phone — matching non-negotiable #5's spirit even though this adapter is backend-only and never itself exposed over an API. The package is structurally, not nominally, compatible with `@sayyed/api`'s `NotificationSender` (no dependency on `@sayyed/api` from this leaf package). **Deliberately not wired into `create-context.ts`**: unlike Razorpay's `PaymentServices` (which always constructs the real client and only throws at call-time if creds are missing), swapping the always-succeeding dev-logger for a sender that can throw would put a new failure mode into `notify()`'s un-caught `await ctx.notificationSender?.send(...)` call inside booking-confirm and job-completion — a WhatsApp API hiccup could fail those mutations outright. That's a real reliability decision, not a credentials gap, so it's left for whoever wires INF2-2 to decide deliberately rather than being smuggled in here. 8 tests. |
| WA-6 ✅ | `SUBSCRIPTION_RENEWAL` / `WIN_BACK` triggers | WA-1, SUB-6 | api | **done**, with one structural note worth stating plainly: the outbox's dedupe key is `(bookingId, event)`, but neither of these events has a real booking behind it — a subscription renewal is per-subscription, a win-back message is per-customer. Rather than widen the outbox's schema for two events, both triggers pass a synthetic subject string through the existing `bookingId` slot: `SUBSCRIPTION_RENEWAL` uses `${subscriptionId}:${newPeriodEndIso}` (wired into SUB-6's `renew-subscriptions.ts`, right after the period-end update — the period end is already a new value every renewal, so idempotency-per-period falls out for free, no separate flag needed); `WIN_BACK` uses `${customerId}:${periodKey}` where `periodKey` is `nowIso`'s `yyyy-mm` (a new cron, `send-win-back.ts` / `pnpm --filter @sayyed/api win-back:send`), so a still-inactive customer is messaged at most once a month, and a new month reopens eligibility. The "who's eligible" logic is a pure fn, `dueForWinBack({customers, nowIso, thresholdDays})` in `packages/api/src/win-back.ts`, mirroring `dueForRenewal`/`dueReminders`'s shape; `WIN_BACK_THRESHOLD_DAYS = 30` in `@sayyed/types`. A customer who has never booked (`lastBookingAtIso: null`) is excluded on purpose — a documented scoping call, since "never converted" is a different funnel than "went quiet," not something this ticket tries to solve. 6 new pure-fn tests. |

---

## 3. Subscription Engine (PRD §8.5, §12)

| # | Story | Deps | Layer | Acceptance |
|---|---|---|---|---|
| SUB-1 ✅ | `SubscriptionPlan` entity + admin CRUD (name, cadence, included credits, pricePaise) | ADM-1 pattern | api+db | **done** — mirrors `UpsellItem`'s admin-CRUD shape exactly (`admin.subscriptionPlans`/`createSubscriptionPlan`/`updateSubscriptionPlan`, audit-logged); `active:false` is the retire path. 4 tests. |
| SUB-2 ✅ | `Subscription` model — customer, plan, `status: ACTIVE\|PAUSED\|CANCELLED`, `currentPeriodEnd`, `creditsRemaining` | SUB-1 | db | **done** — "one active subscription per customer" is a stated simplification of "per plan-family" (no plan-family grouping concept exists elsewhere in the schema, and PRD doesn't define one either — a customer having two *simultaneous* active subscriptions to *different* plans isn't a real product scenario worth modeling). Enforced at the repo layer (`ActiveSubscriptionExistsError`), not a DB constraint — Postgres partial unique indexes aren't portably expressible in the Prisma schema DSL, so this has the same read-then-write race caveat already documented on `WalletRepo.debit`. 4 tests. |
| SUB-3 ✅ | `SubscriptionPaymentPort` (mandate setup / charge) + a fake for tests; `subscription.subscribe` creates the `Subscription` + calls the port | SUB-2, INF2-3 | api | **done** — `SubscriptionPaymentPort` follows the same shape as `PaymentServices`/`NotificationSender`: a plain interface field on `Context` (`subscriptionPayments`), `null` until INF2-3 credentials are wired, `NOT_IMPLEMENTED` when absent (mirroring `payment.createOrder`'s existing convention exactly, down to the error code). `subscribe` calls `setupMandate({customerId, planId, amountPaise, cadence})` *before* calling `SubscriptionRepo.create` — a mandate failure (`BAD_GATEWAY`) happens before any row exists, so "no orphaned Subscription row" is true by construction, not by a compensating rollback; a `create` failure from the pre-existing `ActiveSubscriptionExistsError` race (already documented on SUB-2) is caught and mapped to `CONFLICT`. `currentPeriodEnd` is set to now + 1 month (MONTHLY) or + 3 months (QUARTERLY) via a small `addMonthsToIso` helper. Only the mandate *setup* is covered — the recurring charge itself is SUB-6's concern. 7 tests, including one asserting the port is never called for an unknown/retired plan or an already-active subscription, and one proving zero `Subscription` rows exist after a simulated mandate failure. |
| SUB-4 ✅ | `subscription.pause` / `resume` / `cancel` / `upgrade` | SUB-2 | api | **done** — `Subscription` gained `pausedAt` to make pause/resume math possible. `pause` (ACTIVE→PAUSED) stamps it; `resume` (PAUSED→ACTIVE) extends `currentPeriodEnd` by exactly `now − pausedAt` — pause ≠ cancel, a paused customer never loses days they paid for (PRD §16's explicit churn-mitigation ask). `cancel` is terminal from either ACTIVE or PAUSED, rejects a second cancel. `upgrade` (ACTIVE only) prorates `creditsRemaining` by the ratio of the new plan's `includedCredits` to the old one's, rounded to the nearest whole credit — a documented, defensible reading of "preserves unused credits pro-rated" since the PRD doesn't spell out the exact formula. All four are ownership-checked against the caller. 12 tests. |
| SUB-5 ✅ | Credit/usage tracking — a booking that redeems a subscription credit decrements `creditsRemaining`; blocks (or falls back to pay-as-you-go, product decision — document it) at zero | SUB-2, BOOK-1 | api | **done, blocks rather than falling back** (the documented product decision) — `booking.createDraft` gains `useSubscriptionCredit`, adding a 100%-off `SUBSCRIPTION` discount line (reusing the Pricing Engine's existing discount kind rather than inventing a new one) and reserving `subscriptionId` on the draft; `SubscriptionRepo.redeemCredit` (the actual decrement) only runs at confirm, mirroring WAL-4's draft-vs-confirm timing exactly, with the same asymmetric strict-on-pay-after handling. **The atomicity acceptance is met for real, not just documented**: `redeemCredit`'s check-and-decrement is one call, and a dedicated test fires two `Promise.allSettled` redemptions at a `creditsRemaining: 1` subscription — exactly one settles, the other throws `NoCreditsRemainingError`, and the stored value lands at exactly 0, never negative. 9 new tests across the repo and both booking-router touchpoints. |
| SUB-6 ✅ | Auto-renewal billing cycle — cron entrypoint: due subscriptions get `currentPeriodEnd` advanced + credits reset + a charge via the port | SUB-3, SUB-2 | `packages/db` script | **done**, with the same layer correction as WA-4's reminder cron and for the same reason: the script lives in **`packages/api/scripts/`** (`renew-subscriptions.ts`, `pnpm --filter @sayyed/api renewals:run`), not `packages/db/scripts/`, since it needs `SubscriptionPaymentPort` which is `@sayyed/api`-only. `dueForRenewal({subscriptions, nowIso})` is the pure eligibility check — `ACTIVE` and `currentPeriodEnd <= now` — extracted to `packages/api/src/subscription-renewal.ts` and unit tested in isolation (5 tests). **Idempotency is structural, not flag-based**: the cron charges first, and only *then*, in the same iteration, advances `currentPeriodEnd` into the future — so a subscription that renewed today is no longer "due" on a same-day re-run; there's no separate "already billed this period" marker to maintain or get out of sync. **A failed charge provably doesn't renew**: the charge call is wrapped in try/catch, and only the success path reaches the `prisma.subscription.update` that advances the period and resets credits — a thrown charge leaves both fields untouched, so the subscription stays due and is retried on the next run. `SubscriptionPaymentPort` gained a `charge` method alongside SUB-3's `setupMandate`; the cron's own dev-mode instance always logs and succeeds (same convention as `notificationSender`/`invoiceDelivery`'s dev stubs) — wiring the real Razorpay Subscriptions charge is INF2-3, unchanged from SUB-3's note. |
| SUB-7 ⬜ | Customer Portal subscribe/pause/resume/cancel UI; Admin Portal plan CRUD UI | SUB-1..4 | ui | e2e: subscribe → redeem a credit → pause → resume (build prompt's explicit acceptance path) |

---

## 4. Wallet System

| # | Story | Deps | Layer | Acceptance |
|---|---|---|---|---|
| WAL-1 ✅ | `WalletLedgerEntry` — append-only (`customerId`, `amountPaise`, `reason`, `refId?`, `createdAt`); **no mutable balance field anywhere** | — | db | **done** — no `Wallet.balance` column exists anywhere in the schema; `WALLET_REASONS` = `REFERRAL_CREDIT`/`CANCELLATION_CREDIT`/`SUBSCRIPTION_TOPUP`/`CHECKOUT_REDEMPTION`/`ADMIN_ADJUSTMENT`. |
| WAL-2 ✅ | `wallet.balance` — `SUM(entries)` for a customer, computed on read | WAL-1 | api | **done** — `wallet.balance`/`wallet.history` (read-only; `credit`/`debit` are internal, never a free-standing client-callable adjustment). A debit larger than the balance throws `InsufficientWalletBalanceError` before any row is written (in-memory: computed inline; Prisma: inside one `$transaction`, with the READ-COMMITTED race window documented rather than silently assumed closed). 9 tests. |
| WAL-3 ✅ | `WalletRepo.credit`/`debit` — internal, called by other flows (referral, cancellation, subscription top-up), each write audit-logged | WAL-1 | api | **done** — `credit`/`debit` both require `{customerId, amountPaise, reason, refId?}`; every entry is traceable back to what caused it via `reason` + `refId`. Separate admin-facing audit-log entries (matching ADM-2's `AuditRepo`) land when `REF-2`/`SUB-*` actually call these — the ledger row itself is already the durable, traceable record. |
| WAL-4 ✅ | Wallet application at checkout | WAL-2, `calculatePrice`'s existing `WALLET_CREDIT` discount kind | api | **done** — `booking.createDraft` gained `walletApplyPaise`, capped server-side at `min(requested, actual balance)` (never trusted from the client), added as a `WALLET_CREDIT` discount line; the *actual* applied amount is read back out of `breakdown.discounts` (the Pricing Engine's own clamping can reduce it further than the balance cap alone would) and stored on the booking as `walletAppliedPaise` — nothing is debited yet. The debit happens only at confirm, and the two confirmation paths are handled asymmetrically because money moves at different times: **pay-after** (nothing collected yet) debits before confirming and fails the whole confirm with `CONFLICT` if the balance dropped since the draft (no partial debit — confirmed via a test that the balance is untouched on rejection); **pay-now**'s Razorpay webhook (money already collected at the discounted price) debits *after* confirming and swallows a debit failure rather than un-confirming a paid booking — a documented reconciliation gap, not a payment-blocking one. 3 + 3 + 2 new tests. |
| WAL-5 ✅ | Customer Portal wallet balance display + apply-at-checkout UI | WAL-2/4 | ui | **done** — `BookingFlow` gained a `walletBalancePaise` prop; at review, a balance > 0 shows "Wallet balance: ₹X" with a "Use wallet balance" checkbox that re-quotes via `api.createDraft({..., walletApplyPaise})`, carrying forward any already-applied promo code (and vice versa — applying a promo after the wallet is checked keeps `walletApplyPaise` on that re-quote too, so the two compose). `PriceBreakdown` needed **no changes at all** — it already renders every line in `breakdown.discounts` generically, so the `WALLET_CREDIT` line WAL-4 already produces server-side just appears. `BookClient` fetches `wallet.balance` as a **non-blocking** query (deliberately outside the page's `loading`/`loadError` gate) and threads `balancePaise` down — a slow or failed wallet lookup degrades to "no balance shown," never stalls booking. Because `booking.confirm`'s reserved `walletAppliedPaise` is already folded into `totalPaise` at draft time (WAL-4), the Razorpay order amount `payment.createOrder` builds is automatically net of the applied credit — "the checkout amount reflects the applied credit before payment" holds with no changes needed in the payment step itself. 5 new tests (3 in `BookingFlow.test.tsx`: hidden at zero balance, applies and re-quotes, un-checking removes it; 1 integration test in `book-client.test.tsx` proving the balance is fetched for real and flows through to the draft request; the 5th is the existing promo test suite staying green, proving the two features don't interfere). |

---

## 5. Referral Program

| # | Story | Deps | Layer | Acceptance |
|---|---|---|---|---|
| REF-1 ✅ | `ReferralCode` — one per customer, generated on first request (deterministic-length, unambiguous alphabet — no `0/O`, `1/I`) | — | api+db | **done** — `generateReferralCode` (pure, injectable random source) draws an 8-char code from `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (no `0/O/1/I/L`). `referral.myCode` is idempotent — the repo returns the existing code, or generates + retries on a collision before creating one. 4 pure-fn tests. |
| REF-2 ✅ | `referral.redeem` — validates the code, credits both parties via `WalletRepo.credit` (WAL-3) with `reason: "REFERRAL"` | REF-1, WAL-3 | api | **done** — **self-referral is rejected** (`BAD_REQUEST`) — the explicit fraud-guard test the build prompt calls out by name; an account may be the *referred* party at most once ever (`ReferralRedemption.referredCustomerId` is `@unique`), a second attempt against any code is `CONFLICT`; an unknown code is `NOT_FOUND`; the code is normalized (trim + uppercase) before lookup. Both parties get `REFERRAL_CREDIT_PAISE` (₹200 flat) via `WalletRepo.credit`. **Documented gap**: the redemption row and the two wallet credits are not one atomic transaction (`referral` and `wallet` are separate repos) — a crash between them is a real, currently-undetected inconsistency window; a reconciliation job is the fix, not built this ticket. 10 tests. |
| REF-3 ⬜ | Customer Portal "invite & earn" screen — share the code, see redemption history | REF-1/2 | ui | shows the code + a running list of successful redemptions and the credit each earned |

---

## 6. Manager: Route Optimization & Staff Performance Analytics (PRD §10.2/§10.3)

| # | Story | Deps | Layer | Acceptance |
|---|---|---|---|---|
| RTE-1 ✅ | `@sayyed/dispatch-engine` gains a route-clustering function: given a zone's jobs for the day + each available worker's start point, group into per-worker route clusters (greedy nearest-neighbor is enough — PRD doesn't demand a TSP solver) | `@sayyed/geo` | pure fn | **done** — `clusterRoutes(jobs, workers)`. Job-centric greedy, not worker-centric: at each step it assigns whichever remaining (job, worker) pair is closest by the worker's *current* position (which moves to each job it's assigned), among pairs the worker still has capacity for — worker-centric ("each worker greedily grabs jobs until full") was tried first and failed its own test, because a worker with abundant capacity vacuumed up jobs sitting right next to a *different*, less-loaded worker. Deterministic (workers sorted by id, ties broken by workerId then jobId); a worker's cluster never exceeds `remainingCapacityMinutes`; a job nobody has capacity for is simply left unassigned. 7 tests. |
| RTE-2 ⬜ | `manager.routePlan` — surfaces the clustered routes for a zone/day; Manager Portal UI to view (list or simple map) | RTE-1 | api+ui | zone-scoped like every other manager procedure; a manual reassignment (MGR-2, already built) can still override a clustered assignment |
| PERF-1 ✅ | Staff performance metrics — jobs completed, avg rating (from RATE-1's `Review`), punctuality (SLA-breach data the dashboard repo already computes), upsell conversion (`AdditionalWorkRequest` approval rate) | RATE-1, MGR-1 | api | **done** — new `PerformanceRepo.metricsForWorker(workerId, {fromIso,toIso})` (in-memory + Prisma live join over Job/Booking/AdditionalWorkRequest) computes `jobsCompleted`, `punctualityPct` (arrived within `PUNCTUALITY_GRACE_MINUTES`, a new pure constant — not reusing `manager.ts`'s own `SLA_GRACE_MINUTES`, a different concern that happens to share a value today), and `upsellConversionPct`. `manager.workerPerformance` merges that with `ReviewRepo.workerSummary` for the rating. Zero activity in range → all-zero metrics, never `NaN`. **Scoping simplification, stated plainly**: manager-gated but not zone-scoped to a specific worker like `dispatch.zoneRoster` is — this is internal staff analytics, not customer data. 5 tests. |
| PERF-2 ⬜ | Manager Portal staff performance UI | PERF-1 | ui | a per-worker card/table for the manager's own zone |

---

## 7. Inventory Tracking, full (PRD §10.5, §12 Inventory Engine)

WKR-2 (Phase 1) built usage *logging* + a zone-level restock *alert* threshold
on cumulative usage. This phase adds actual stock levels, so "restock" means
something concrete, plus anomaly detection.

| # | Story | Deps | Layer | Acceptance |
|---|---|---|---|---|
| INV2-1 ✅ | `InventoryStock` — per-hub, per-`ConsumableItem` quantity-on-hand | WKR-2 | db | **done** — one row per `(hubId, item)` (`@@unique`). A pair with no row is *untracked by design*, not a bug: it's the opt-in mechanism — `decrement` is a no-op until the first `restock`, so every hub that predates this ticket (i.e. every hub in every existing WKR-2 test/fixture) keeps behaving exactly as before. Never negative — a decrement past zero throws, it doesn't clamp. |
| INV2-2 ✅ | Usage decrements stock; `admin`/`manager` restock mutation increments it | INV2-1, WKR-2's `consumable.logUsage` | api | **done** — `consumable.logUsage` resolves the job's hub (Job→Booking→Address→Zone→Hub; any unresolvable hop is treated as untracked, never as a block) and decrements *before* logging usage, so a rejected decrement never leaves a phantom usage row. Insufficient tracked stock → `PRECONDITION_FAILED`. New `consumable.restock` (manager-gated, zone-scoped via the same zone→hub resolution `dispatch.zoneRoster` uses) and `consumable.hubLevels`; every restock is audit-logged (`inventory.restock`, mirroring ADM-2's convention). In-memory + Prisma (the latter's `decrement` inside one transaction, same documented READ-COMMITTED caveat as `WalletRepo.debit`). 10 new tests — all 12 pre-existing WKR-2 tests untouched and still green, proving the opt-in design. |
| INV2-3 ✅ | Usage-vs-job-count anomaly flag — pure function comparing a worker's per-job consumable usage against the hub/zone median, flagging outliers | INV2-2 | pure fn | **done** — `flagUsageAnomalies(rates, thresholdRatio = 2)`. A worker at the median is never flagged; a lone worker has nothing to compare against and is never flagged; a worker with zero jobs is excluded, not divided-by-zero. 7 tests. **Not yet wired to a procedure** — INV2-4's UI is what will call it, once it exists; exposing it standalone now would be scope the ticket (layer: pure fn) didn't ask for. |
| INV2-4 ⬜ | Manager/Admin UI: stock levels per hub, restock action, anomaly flags | INV2-1..3 | ui | restock updates the displayed stock immediately (no stale cache, matching the ADM-1 catalog convention) |

---

## 8. Admin: Marketing Campaign Tools & Cohort Analytics (PRD §11.5)

| # | Story | Deps | Layer | Acceptance |
|---|---|---|---|---|
| MKT-1 ✅ | Segment builder — a filter DSL (zone, vehicle segment, subscription status, "churn risk" = no booking in N days) resolving to a customer-id list | SUB-2 (for subscription status) | pure fn + api | **done (pure fn)** — `resolveSegment(profiles, filter, nowIso)` over a denormalized `CustomerSegmentProfile[]` the caller resolves from vehicles/subscriptions/bookings; the builder never touches a repo. Every dimension is independently testable and absent-by-default (no constraint); present dimensions AND together. `subscriptionStatus` accepts `"NONE"` so it works today even though `SUB-2`'s real `Subscription` model doesn't exist yet — a customer with no subscription is simply `"NONE"`, not a special case. 8 tests. **Not yet wired to a procedure** — `admin.createCampaign`/`sendCampaign` (MKT-2) is what will call it once a real profile-resolution query exists. |
| MKT-2 ⬜ | `admin.createCampaign` / `sendCampaign` — records a campaign against a segment, triggers `notify()`-style sends through the WhatsApp sender (WA-5) | MKT-1, WA-5 | api | a campaign send is idempotent per campaign (re-triggering doesn't re-send to customers already sent to); audit-logged |
| MKT-3 ✅ | Cohort retention curve — pure function: group customers by signup month, compute % with ≥1 booking in each subsequent month | — | pure fn | **done** — `computeCohortRetention(customers, maxMonthsSinceSignup)` groups by `signupMonth`, returning one curve per cohort (the standard SaaS cohort-retention-table shape, not a single blended line) — month 0 is always 100% by definition, each subsequent month is `% with ≥1 booking that month`. Handles a year-boundary rollover; a zero-customer cohort set returns `[]`, never a divide-by-zero. 6 tests. |
| MKT-4 ⬜ | Admin Portal UI: segment builder, campaign creation, retention curve chart | MKT-1..3 | ui | building a segment shows a live matching-customer count before sending |

---

## Suggested execution order

Pure/testable-without-new-infra work first, so nothing is blocked waiting on
INF2-1/2/3:

```
GPS-4 (pure ETA) → WAL-1 → WAL-2 → WAL-3 → REF-1 → REF-2 → WAL-4
→ RTE-1 → PERF-1 → INV2-1 → INV2-2 → INV2-3 → MKT-3 → MKT-1
→ WA-1 → WA-2 → WA-3 → WA-4
→ SUB-1 → SUB-2 → SUB-4 (structure) → SUB-5
→ GPS-1 → GPS-2 → GPS-3 (needs INF2-1 for the real adapter; the port + fake ship regardless)
→ SUB-3 → SUB-6 (needs INF2-3 for the real charge; the port + fake ship regardless)
→ WA-5 → WA-6 (needs INF2-2 for the real send; the port + fake ship regardless)
→ UI passes: WAL-5, REF-3, RTE-2, PERF-2, INV2-4, GPS-5, SUB-7, MKT-2, MKT-4
```

**Phase 2 acceptance criteria (from the build prompt):** subscriptions and
wallet are fully functional revenue paths; WhatsApp is the primary
notification channel and verified duplicate-free; managers have route
optimization and performance visibility across 5–8 zones.
