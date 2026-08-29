# Phase 3 — Optimization & Expansion Readiness — Execution Backlog

Same discipline as Phases 1/2: **write the failing test(s) that encode the
acceptance criteria → confirm red → implement → confirm green → full
verification suite → update this doc → commit.** Order respects dependencies.
"Layer" says where the code lives.

Status legend: ✅ done · 🟡 partial · ⬜ not started

Canonical spec: [`PRD-Doorstep-Luxury-CarCare-Bengaluru.md`](./PRD-Doorstep-Luxury-CarCare-Bengaluru.md)
§11.6/§11.7/§11.8/§15/§16/§17; execution plan:
[`Doorstep-Luxury-CarCare-Build-Prompt.md`](./Doorstep-Luxury-CarCare-Build-Prompt.md)
Phase 3 section (§3) + NFR gates (§4). Phase 1 status:
[`PHASE-1-BACKLOG.md`](./PHASE-1-BACKLOG.md) (56/63 ✅). Phase 2 status:
[`PHASE-2-BACKLOG.md`](./PHASE-2-BACKLOG.md) (every deliverable ✅, three
items credential-gated).

**The non-negotiables from Phases 1/2 still apply, unchanged:** TDD mandatory
· before-photo gate stays server-enforced · every customer-facing price still
traces to the Pricing Engine · one app per portal, no cross-portal imports ·
workers never receive a raw customer phone number · a derived balance
(wallet) is never a mutable field.

**Phase 3 status: every deliverable ticket below is ✅.** All 21 tickets
across multi-city scheduling, NPS, demand forecasting, dynamic pricing,
damage claims, and NFR hardening are shipped, tested, and committed; NFR3-3
is a completed written evaluation (see
[`NATIVE-APP-ROI-EVALUATION.md`](./NATIVE-APP-ROI-EVALUATION.md)), not a
deferred item — its own recommendation is "no native build yet," which is a
closed decision, not an open gap.

---

## 0. Product decisions this backlog makes (the PRD leaves these open)

The PRD names three Phase 3 deliverables — damage claims, NPS, multi-city —
only as capability bullets or roadmap labels (§11.7, §11.8, §15). It
specifies no state machine, no scoring formula, no approval thresholds, and
§17 explicitly flags the insurance-partner question as unresolved. Rather
than block on those open questions, this backlog makes concrete, stated
decisions, mirroring how Phase 2 handled similar gaps (e.g. SUB-2's
"per customer" simplification):

- **Damage claim state machine**: `OPEN → UNDER_REVIEW → (APPROVED | REJECTED) → (COMPENSATED | CLOSED)`.
  A claim can only reference a booking whose `Job` has a full before/after
  photo set (JOB-3/JOB-5) — the same photo evidence PRD §16 already mandates
  as the dispute-prevention mechanism, reused rather than re-invented.
  `UNDER_REVIEW` is a manager-level recommendation step (mirrors QC/MGR-3's
  zone-scoped review pattern exactly); final `APPROVED`/`REJECTED` and any
  `compensationPaise` amount is an **admin-only** action, matching §11.8's
  "refund approval above Manager's threshold" — a manager can review and
  recommend, never approve compensation themselves. `COMPENSATED` is reached
  by crediting the customer's wallet via the existing `WalletRepo.credit`
  with reason `ADMIN_ADJUSTMENT` (already defined in `WALLET_REASONS`,
  WAL-1) — no new payment/compensation mechanism is built; this is a
  documented reuse, not a new payout rail. There is no separate insurance-
  partner integration (§17's open question) — Phase 3 ships **admin
  manual claims-handling only**, exactly the fallback §17 itself names.
- **NPS methodology**: a standard 0–10 "how likely are you to recommend us"
  question, one response per booking (mirroring `Review`'s existing
  one-per-booking convention), triggered once per `COMPLETED` booking.
  Standard NPS scoring: 9–10 promoter, 7–8 passive, 0–6 detractor,
  `score = %promoters − %detractors`, range −100 to 100. This is a
  **separate** `NpsResponse` entity from `Review` (RATE-1's 1–5 stars +
  tags is a service-quality signal; NPS is a loyalty/referral signal — PRD
  §11.7 lists them as distinct KPIs, "Average service rating" vs "NPS
  tracking") even though both trigger at the same moment.
- **Multi-city scheduling**: `DEFAULT_SCHEDULING`
  (`packages/api/src/scheduling-config.ts`) is a single hardcoded IST
  constant every date-math call site imports directly — the exact gap that
  would make "a new city's zone needs no code deploy" (PRD §15) false the
  moment a second timezone or working-day window is needed. `Zone` gains an
  optional per-zone override; every call site resolves *a* zone's config
  through one new helper instead of the constant directly, falling back to
  `DEFAULT_SCHEDULING` when a zone has no override — so Bengaluru's existing
  zones need no data migration to keep working exactly as they do today.

---

## 1. Multi-City Scheduling Configuration

| # | Story | Deps | Layer | Acceptance |
|---|---|---|---|---|
| CITY-1 ✅ | `Zone` gains an optional `schedulingConfig` (dayStart/dayEnd/utcOffsetMinutes/slotStepMinutes/minLeadTimeMinutes/peakWindows) — a pure `resolveSchedulingConfig(zone)` falls back to `DEFAULT_SCHEDULING` field-by-field when absent (a zone can override just its offset and keep Bengaluru's peak windows, say) | — | types+db+pure fn | **done** — `resolveSchedulingConfig` is built as an explicit per-field pick (not an object spread), so a malformed or stale JSON blob from the DB can never leak an unrecognized key into the resolved config — a deliberate defensive choice given `schedulingConfig` is stored as loose JSON (`Zone.schedulingConfig Json?`, same convention as MKT-2's `Campaign.segmentFilter` — the real `SchedulingConfigOverride` type is owned by `@sayyed/api`, not `@sayyed/types`). `SchedulingRepo` (not `ZoneRepo`) gained `zoneSchedulingConfig(zoneId)`, matching where `isZoneActive`/`zoneCapacity`/`zonePayAfterEnabled` already live — this is a scheduling-read concern, not a zone-CRUD one. `ZoneRepo.create`/`NewZone` separately gained an optional `schedulingConfig` field so `admin.createZone` can *write* the same column. 4 pure-fn tests + 1 admin-router test proving the write path. |
| CITY-2 ✅ | Every date-math call site (`slots.available`, `manager.dashboard`/`jobBoard`/`routePlan`, `job.ts`'s `localDate`, `booking.createDraft`'s lead-time check) resolves the *booking's own zone's* config instead of importing `DEFAULT_SCHEDULING` directly | CITY-1 | api | **done** for every call site with an actual zone to resolve — `slots.available`, `booking.confirm`'s lead-time re-check, and all three of `manager.dashboard`/`jobBoard`/`routePlan` (each already takes `zoneId` as input). **Deliberately left on the platform default, documented inline**: `job.queue` — a worker's "today" job queue spans whatever zone(s) their jobs happen to be in that day, with no single zone to resolve a config from; a worker literally spanning two different timezones in one shift isn't a scenario worth solving. Proven with genuine boundary-crossing tests, not just "the function was called": a booking at a fixed UTC instant is counted as "today" under one zone's override and excluded under the platform default (or vice versa) — a real day-boundary shift, not a superficial mock-call assertion. 4 new tests (2 router-level date-boundary proofs, 1 slots-available offset proof, 1 slots-available "unrelated zone stays on default" proof) plus the existing full suite staying green with zero changes elsewhere, confirming the regression bar. |
| CITY-3 ✅ | Admin Portal: zone creation/update form gains the scheduling-config fields (all optional) | CITY-1, ADM-4 | ui | **done** — the zone-creation form (there is no zone-*update* mutation in this codebase yet, so this ticket scoped to creation only, matching what `admin.createZone` actually supports) gained UTC offset / day-start / day-end inputs, all optional; submitting with every override field blank sends **no `schedulingConfig` key at all** (not an empty object) — a zone created with no overrides is byte-identical to a pre-CITY-3 zone. The literal in-memory-repo round-trip from `admin.createZone` to `slots.available` isn't simulated in one test (the two procedures read different repos — `ZoneRepo` vs `SchedulingRepo` — that only share state via the same real `Zone.schedulingConfig` column in Postgres, not in two independent in-memory fakes); CITY-1/2's own tests already prove each half (the write reaches the repo; a zone with an override resolves it correctly), which is the same granularity the rest of this codebase's `ZoneRepo`/`SchedulingRepo` split already tests at. 3 new tests (offset override reaches `admin.createZone`, no-override omits the key entirely, the existing "creates a zone" test staying green). |

---

## 2. NPS Program

| # | Story | Deps | Layer | Acceptance |
|---|---|---|---|---|
| NPS-1 ✅ | `computeNpsScore(responses: {score: 0-10}[]): {promoters, passives, detractors, npsScore}` — pure fn, standard promoter/passive/detractor bucketing and `%promoters − %detractors` formula | — | pure fn (`packages/api` or a new tiny package) | **done** — lives in `packages/api/src/nps.ts`, mirroring `segment-builder.ts`/`cohort-retention.ts`'s existing placement convention rather than a new package (not enough surface area to justify one). 6 tests: empty-set `0` (not `NaN`), the bucket boundaries (9-10/7-8/0-6), all-promoters (100), all-detractors (−100), a balanced set (0), and a mixed known set matched against the textbook formula by hand. |
| NPS-2 ✅ | `NpsResponse` model (one per booking, `score 0-10`, optional comment) + `NpsRepo` (in-memory + Prisma) | NPS-1 | types+db | **done** — mirrors `Review`'s one-per-booking convention (`bookingId @unique`) but is a deliberately separate model/table, not a field bolted onto `Review`: PRD §11.7 lists "average service rating" and "NPS tracking" as distinct KPIs, and the two can legitimately diverge (a customer might rate the wash 5 stars but still be a detractor on recommending the brand). Needed a real `booking Booking @relation(...)` (not just a bare `bookingId` string, which is all `Review` has) so `scoresInRange`'s zone filter could join through `Booking.address.zoneId`, the same convention `ConsumableRepo.usageSummaryForZone` already established — `Booking` gained the matching `npsResponse NpsResponse?` back-reference Prisma requires for an explicit 1:1 relation. |
| NPS-3 ✅ | `nps.submit` (customer, booking must be COMPLETED, one-time) / `nps.forBooking`; `admin.npsScore({zoneId?, fromIso, toIso})` aggregating via `computeNpsScore` | NPS-2 | api | **done** — shipped as `nps.submit`/`nps.forBooking`/`nps.score` (a full `nps` router, not bolted onto `admin`, since two of its three procedures are customer-facing) mirroring `review.submit`'s exact shape: `NOT_FOUND` for another customer's booking, `PRECONDITION_FAILED` before COMPLETED, `CONFLICT` on a second submission. `nps.score` is admin-gated, rejects `to <= from`, and defaults to city-wide when `zoneId` is omitted. 9 tests. |
| NPS-4 ✅ | Customer Portal: an NPS prompt on `/track/[bookingId]` once COMPLETED (mirrors `TipPrompt`/`ReviewForm`'s existing conditional-render pattern exactly, shown once, dismissed once answered); Admin Portal: NPS score display alongside the existing revenue dashboard | NPS-3 | ui | **done** — new `NpsPrompt` component (0-10 radiogroup + optional comment), wired into `TrackClient` with the identical `enabled: completed` / render-until-answered contract `TipPrompt` already uses, so there was no new pattern to invent. Admin Portal's `NpsSection` mirrors `RevenueSection`'s date-range-plus-optional-zone shape exactly. 5 new `NpsPrompt` tests (submit, optional comment, disabled-until-chosen, submit-failure alert, axe-clean) + 1 `TrackClient` test proving the prompt actually disappears once answered + 2 admin-console tests. |

---

## 3. Demand Forecasting

| # | Story | Deps | Layer | Acceptance |
|---|---|---|---|---|
| FCT-1 ✅ | `forecastDemand(history: {date: string, bookingCount: number}[], horizonDays: number): {date: string, forecastCount: number}[]` — pure fn, simple moving-average (window configurable, default 7 days) over historical daily booking counts. The contract test locks the *interface*, not the model — a later model swap (e.g. seasonal decomposition) only needs to satisfy the same input/output shape | — | pure fn, new `packages/forecasting-engine` | **done** — every horizon day gets the *same* value (the trailing-window average as of `fromDate`), the simplest model that satisfies the contract; `fromDate` is a required param (not derived from the last history entry), so an empty or stale history still has a well-defined anchor to forecast from — no history averages to `0`, never `NaN`. Also exports `addDays` (UTC "YYYY-MM-DD" arithmetic), reused directly by FCT-2's router rather than a second duplicate date helper. Wired into the existing "pure engines: no module-level let/var" quality gate alongside `pricing-engine`/`dispatch-engine`/etc. 6 tests. |
| FCT-2 ✅ | `SchedulingRepo` (or a new lightweight method) supplies real daily booking-count history per zone; `admin.demandForecast({zoneId, horizonDays})` wires it to `forecastDemand` | FCT-1 | api+db | **done** — landed on `AdminReportsRepo.dailyBookingCounts` (not `SchedulingRepo`) since this is a reporting/analytics query in the same family as `revenueSummary`, not a scheduling-availability one; same `REVENUE_STATUSES` filter so a cancelled/no-show slot never inflates the forecast, bucketed by the booking's *slot* date (not `createdAt` — forecasting cares about when the work happens). `admin.demandForecast` resolves "today" from the zone's own scheduling config (CITY-1/2), not the platform default, and always fetches a generous 30-day trailing history regardless of the requested `windowDays` — `forecastDemand`'s own filtering handles the rest, so there's no risk of under-fetching for a larger window. 3 new router tests (real history wired through, all-zero for an unseen zone, forbidden for a manager). |
| FCT-3 ✅ | Admin Portal: forecast table per zone (date → forecast count), alongside the existing revenue/retention sections | FCT-2 | ui | **done** — `DemandForecastSection`, a zone-id input gating the query on a non-empty value (mirrors the wallet/subscription "nothing to show yet" convention rather than firing with an empty zone id). 1 new test proving the table's numbers actually change (not just that a request fired) when the zone id changes. |

---

## 4. Dynamic Pricing Refinement

| # | Story | Deps | Layer | Acceptance |
|---|---|---|---|---|
| PRICE-1 ✅ | `computeDemandSurcharge(utilizationPct: number, basePriceForSegmentPaise: number): Paise` — pure fn in `@sayyed/pricing-engine`, a stepped multiplier (e.g. 0% extra below 70% zone utilization, scaling up to a capped 25% extra at ≥95% utilization — a documented, defensible schedule, not a PRD-specified one). `PricingSurcharge` gains a `"DEMAND_SURGE"` variant; `calculatePrice` needs **no core logic change** since it already treats every surcharge as an opaque `{code, amountPaise}` — this is additive | GPS-4-adjacent, none blocking | pure fn | **done** — linear interpolation between the 70%/95% thresholds (not a hard step), so utilization just above the floor gets a small surcharge rather than jumping straight to a chunk of the cap. 5 tests: below-floor is 0, the midpoint hits exactly half the max, at-and-above the cap never exceeds it, always a non-negative finite integer across the full range including negative/absurd inputs, and a zero-or-negative base price is 0 (never `NaN`). **Regression confirmed for real**: all 16 pre-existing pricing-engine tests still pass unchanged in the same run. |
| PRICE-2 ✅ | `booking.createDraft` resolves the zone's current-slot utilization (jobs/bookings scheduled ÷ zone `workerCapacity` for that slot window) and passes a `DEMAND_SURGE` surcharge through when utilization crosses the threshold — admin-configurable on/off per zone (reuses `PriceRule`'s existing active-toggle convention, ADM-2) | PRICE-1, CITY-1 | api | **done** — new `PriceRule` kind `DEMAND_SURGE_TOGGLE` (`{zoneId, active}`, deliberately **no** `amountPaise` field unlike every other kind, since the amount is always computed live, never admin-set) slots into the existing discriminated union and Prisma enum with zero new columns needed (`zoneId`/`active`/`id` already exist on the single-table `PriceRule` model). Utilization = current overlapping assignments for that exact slot window ÷ the zone's `workerCapacity`, both already available from `SchedulingRepo` (same repo `booking.confirm` already uses). No new admin UI — rule creation already goes through the existing generic `admin.createPriceRule` (schema-driven, so the new kind needed zero router changes), and there was no pre-existing "create a rule" UI for *any* kind to extend consistently (only a toggle-existing-rules table) — building one from scratch was out of this ticket's stated "api" layer. 3 new tests: surcharge applied at 100% utilization with the toggle on, absent with the toggle off despite identical utilization, absent below the 70% floor. |

---

## 5. Damage-Claim / Insurance Workflow

| # | Story | Deps | Layer | Acceptance |
|---|---|---|---|---|
| CLAIM-1 ✅ | `DamageClaim` model (bookingId, jobId, raisedByCustomerId, description, evidencePhotoIds — reusing existing `PhotoAsset` ids, never re-uploading, status per §0's state machine, managerRecommendation, compensationPaise, timestamps) + `ClaimRepo` (in-memory + Prisma) | JOB-3/JOB-5 (photo evidence must already exist) | types+db | **done** — `DamageClaimSchema`/`ClaimRepo` follow the exact shape sketched, with one simplification: evidence is referenced implicitly via `bookingId`/`jobId` (the router re-queries `PhotoRepo.listByJob` at claim-raise time) rather than the claim row itself snapshotting an `evidencePhotoIds` array — the photo set for a completed job never changes, so there's nothing to snapshot. The originally-sketched separate `CLOSED` terminal state was dropped (§0): `APPROVED` always proceeds to `COMPENSATED` in this flow with no distinct "approved but never paid" trigger to model, so the 5-state machine is `OPEN → UNDER_REVIEW → (APPROVED\|REJECTED) → COMPENSATED`. `bookingId` is deliberately **not** `@unique` on `DamageClaim` (a booking can have multiple claims over time, e.g. a rejected one followed by a fresh one) — `getActiveForBooking` enforces "at most one OPEN/UNDER_REVIEW at a time" in application code (CLAIM-2), mirroring how `ConsumableRepo`/`NpsRepo` push similar invariants into the app layer. In-memory repo takes an optional `bookingZones` side-map for `listForZone`, matching the `ConsumableRepo`/`NpsRepo` convention; the Prisma repo does the real live join through `booking.address.zoneId`. |
| CLAIM-2 ✅ | `claim.raise` (customer, owned booking, booking status COMPLETED or later) — creates `OPEN`, references existing photo evidence + an optional new evidence photo + free-text description | CLAIM-1 | api | **done** — exactly as sketched, minus the optional new evidence photo (out of scope: this ticket's evidence is *only* the job's existing before/after set, never a fresh upload, per §0's non-negotiable). Rejects a booking that isn't `COMPLETED` or has no before/after photo pair on file (`PRECONDITION_FAILED`), another customer's booking (`NOT_FOUND`), and a second raise while one is already `OPEN`/`UNDER_REVIEW` (`CONFLICT`). |
| CLAIM-3 ✅ | `claim.managerReview` (manager, zone-scoped like QC/MGR-3) — moves `OPEN → UNDER_REVIEW`, records a recommendation (approve/reject + suggested compensation) but cannot itself finalize | CLAIM-2 | api | **done** — `claimInManagerZone` mirrors `dispatch.ts`'s `bookingInManagerZone`/`qc.ts`'s `jobInManagerZone` helpers exactly (resolve booking → zone via `address.getZoneId` → `assertZoneAccess`). One simplification: the manager's recommendation is `managerRecommendsApprove: boolean` rather than approve/reject *plus* a suggested compensation figure — the suggested amount isn't persisted anywhere the admin's `resolve` step reads it back, so carrying it would be a write nobody consumes; the admin sets the real `compensationPaise` independently in CLAIM-4. Also added `claim.managerQueue` (zone-scoped list of active claims), not originally itemized as its own ticket but needed for CLAIM-7's UI. A manager outside the zone is `FORBIDDEN`; reviewing a non-`OPEN` claim is `PRECONDITION_FAILED`. |
| CLAIM-4 ✅ | `claim.resolve` (**admin-only**) — sets `APPROVED`/`REJECTED` + final `compensationPaise` (may differ from the manager's recommendation); audit-logged (`claim.resolve`, before/after) per §11.6 | CLAIM-3 | api | **done** — audit-logged via the same `repos.audit.record` call `admin.ts`'s `audit()` helper wraps (recorded inline here rather than importing that helper, since it lives in `admin.ts` and `claim.ts` is a separate router). Approving without a `compensationPaise` is `BAD_REQUEST`; rejecting never sets one (`null`); resolving a claim that isn't `UNDER_REVIEW` is `PRECONDITION_FAILED`; a manager token is `FORBIDDEN` (enforced by `adminProcedure` itself). Also added `claim.adminQueue` (lists by status, defaulting to `UNDER_REVIEW`) for CLAIM-8's UI. |
| CLAIM-5 ✅ | `claim.compensate` (admin-only, `APPROVED` claims only) — credits the customer's wallet via `WalletRepo.credit` (`reason: "ADMIN_ADJUSTMENT"`, `refId: claim.id`), moves the claim to `COMPENSATED` | CLAIM-4, WAL-1 | api | **done** — exactly as sketched; reuses `WalletRepo.credit` with zero changes to the wallet layer. A claim not `APPROVED` (including already-`COMPENSATED`) is `PRECONDITION_FAILED` before any credit is written, so a second `compensate` call never double-credits. 19 tests across `claim.raise`/`managerReview`/`resolve`/`compensate`/`mine`/`managerQueue`/`adminQueue` cover the full state-machine walk end to end. |
| CLAIM-6 ✅ | Customer Portal: "Report an issue" on a completed booking's tracking page → `claim.raise`; claim status view | CLAIM-2 | ui | **done** — added `claim.forBooking` (a small router addition beyond CLAIM-2, mirroring `nps.forBooking`'s exact shape) so `ClaimPrompt` can show one booking's own claim status without fetching the customer's entire claim history. `ClaimPrompt` follows `NpsPrompt`/`TipPrompt`'s established contract exactly: the parent (`track-client.tsx`) gates it on `booking.status === "COMPLETED"` and swaps the form for a status line once `claim.forBooking` returns non-null. Evidence isn't collected in this form at all — the server checks the job's existing before/after photos at `claim.raise` time, so the UI is just a description textarea. 5 tests incl. an axe a11y check. |
| CLAIM-7 ✅ | Manager Portal: claims review queue (zone-scoped, mirrors `/qc`'s existing shape) → `claim.managerReview` | CLAIM-3 | ui | **done** — new `/claims` route, structured identically to `/qc` (server-gated page.tsx + a client component keyed off `session.user.zoneIds[0]`, re-verified server-side by `claim.managerQueue`'s own `assertZoneAccess`). One simplification: recommending approve/reject is two plain buttons rather than a form with a compensation-amount field, since (as noted in CLAIM-3) the manager's suggested amount isn't persisted or read back anywhere — the admin sets the real figure independently in CLAIM-8. A claim reviewed by this manager drops off the queue because the queue is filtered client-side to `status === "OPEN"` and a successful review moves it to `UNDER_REVIEW`. 4 tests. |
| CLAIM-8 ✅ | Admin Portal: claims resolution queue → `claim.resolve` + `claim.compensate`, both in one flow | CLAIM-4, CLAIM-5 | ui | **done** — new `ClaimsSection` (added to the existing single-page `admin-console.tsx`, no new route, matching every other admin section) lists `claim.adminQueue`'s default `UNDER_REVIEW` claims; each row is one guided flow — entering a compensation amount and clicking "Approve & pay" calls `claim.resolve({approve:true, compensationPaise})` then immediately `claim.compensate` in sequence, so there's no intermediate "approved but unpaid" state exposed in the UI for an admin to leave dangling. "Reject" calls `claim.resolve({approve:false})` alone. 2 new tests (approve-and-pay, reject) plus the existing "renders every section" test extended to assert the new heading. |

---

## 6. NFR Hardening & Native App Evaluation

| # | Story | Deps | Layer | Acceptance |
|---|---|---|---|---|
| NFR3-1 ✅ | Extend `lighthouserc.json`'s URL list with every Customer Portal route added since Phase 1 (`/subscription`, `/refer`, `/track/[bookingId]`) — still infra-blocked on an actual run (needs a built portal + Postgres + staging, same gap as NFR-2), but the config itself must be current | NFR-2 | config | **done** — went beyond the ticket's named 3 routes: the actual route-tree gap was 7 routes (`/address`, `/garage`, `/profile`, `/sign-in`, `/subscription`, `/refer`, `/track/[bookingId]`), not just the 3 named examples, so all 7 were added. `/track/[bookingId]`'s dynamic segment is represented by a literal placeholder id (`/track/lhci-placeholder-booking`) — LHCI needs a concrete URL to crawl; it'll 404 without a seeded booking, which is fine since this whole config is already documented as infra-blocked (no staging environment in this sandbox). New `scripts/check-lighthouse-routes.mjs` walks `apps/customer/app` for every `page.tsx`, treats a `[bracket]` folder as a wildcard segment, and fails with the exact missing route(s) if `lighthouserc.json`'s URL list doesn't cover one — wired into `scripts/quality-checks.sh` as a 5th gate (mirrors `pii-registry-check.mjs`'s pattern: a plain Node script, no dedicated test file, run by `pnpm check:quality`). |
| NFR3-2 ✅ | Audit which Phase 2 components lack an `expectNoA11yViolations` axe-core test (the Phase 1 NFR-1 convention) — `BookingFlow`'s wallet/subscription controls, `SubscriptionClient`, `ReferClient`, `LiveTrackingMap`, admin console's new sections — and close every gap found | NFR-1 | test-only | **done** — the audit found `BookingFlow` itself was already covered, but 6 real gaps existed: `SubscriptionClient`, `ReferClient`, `LiveTrackingMap`, `BookClient` (the page wrapper that actually renders `BookingFlow` with live wallet/subscription data — the named ticket's component was covered but its live-data host wasn't), Manager Portal's `ConsumablesClient` (not named in the ticket but found during the audit — an INV2-era Phase 2 component with zero a11y coverage), and — the largest gap — `admin-console.test.tsx` had **zero** axe checks of any kind across its entire single-file, dozens-of-sections page, despite being explicitly named. Closed all 6: one `expectNoA11yViolations` test added per customer/manager component, and one console-wide check added to admin (asserting no violations with every section — Phase 1 through Phase 3, including the new `ClaimsSection` — rendered together), since the admin console has no per-section test files to split coverage across. All passed on the first run with zero violations found. |
| NFR3-3 ✅ | Native app ROI evaluation (PRD §15/§3, Flutter addendum) — a written evaluation, not a build: current PWA install/retention metrics (or "not yet measurable, no production traffic" if genuinely true), the ROI criteria from the build prompt's Flutter addendum, and an explicit go/no-go recommendation | — | doc | **done** — [`NATIVE-APP-ROI-EVALUATION.md`](./NATIVE-APP-ROI-EVALUATION.md). Two findings worth flagging: (1) Worker Portal has a real installable PWA (manifest + service worker, JOB-6) but Customer Portal has **none at all** — the original roadmap's "PWA installability polish" line was scoped in this backlog as NFR3-1's Lighthouse perf-budget gate only, so Customer Portal installability itself was never built; the doc calls this out as a real, independent gap. (2) Install/retention metrics are genuinely "not yet measurable, no production traffic" — no deployed staging/production environment or analytics pipeline exists in this codebase, so no numbers are invented. Recommendation: **no-go on Flutter now** — proposes a concrete re-evaluation trigger (≥500 bookings/day across ≥5 zones for a full quarter, derived from PRD §13's own 8–8,000 daily-booking scale band) plus two earlier-firing signal-based triggers, and four concrete next actions (Customer Portal PWA installability first, since it's low-cost and would itself generate the missing telemetry) rather than leaving the question open-ended. |

---

## Suggested execution order

Foundational/pure work first, so nothing is blocked waiting on a UI decision:

```
CITY-1 → CITY-2 → CITY-3
→ NPS-1 → NPS-2 → NPS-3 → NPS-4
→ FCT-1 → FCT-2 → FCT-3
→ PRICE-1 → PRICE-2
→ CLAIM-1 → CLAIM-2 → CLAIM-3 → CLAIM-4 → CLAIM-5 → CLAIM-6 → CLAIM-7 → CLAIM-8
→ NFR3-1 → NFR3-2 → NFR3-3
```

**Phase 3 acceptance criteria (from the build prompt, adapted):** a new
city's zone can be created and immediately booked correctly with zero code
deploy; demand forecasting and dynamic pricing are real, tested engines
(even if simple ones) rather than roadmap placeholders; damage claims have
a genuine, audited resolution path ending in real wallet compensation, not
just a support-ticket label; NPS is tracked per PRD §11.7's own KPI list.
