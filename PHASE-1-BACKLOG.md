# Phase 1 MVP — Execution Backlog

Every story below is a TDD slice: **write the failing test(s) that encode the
acceptance criteria → get sign-off → implement → refactor**. Order respects
dependencies. "Layer" says where the code lives.

Status legend: ✅ done · 🟡 partial · ⬜ not started

See [`BUILD-PLAN.md`](./BUILD-PLAN.md) for what is already built (Phase 0 + the
first §8.1 slices). Canonical spec: [`PRD-Doorstep-Luxury-CarCare-Bengaluru.md`](./PRD-Doorstep-Luxury-CarCare-Bengaluru.md)
and [`Doorstep-Luxury-CarCare-Build-Prompt.md`](./Doorstep-Luxury-CarCare-Build-Prompt.md).

---

## 0. Infra prerequisites (unblock the DB-backed stories)

| # | Item | Notes |
|---|---|---|
| INF-1 ⬜ | `docker compose up -d` + `pnpm --filter @sayyed/db db:migrate` — first migration from the committed schema | needed by every `*.repo.ts` / DB-backed procedure test that runs against a real DB |
| INF-2 ✅ | `withRollback` harness + `vitest.integration.config.ts` + `*.int.test.ts` + CI `integration` job | | `packages/db` | runs in CI (postgres service + `prisma db push`); not in local `pnpm test` |
| INF-3 🟡 | Auth.js (NextAuth) config per portal — Credentials provider backed by `auth.verifyOtp`; session carries `role` + `zoneIds` | `apps/*/auth.ts`; `createBaseContext` reads the session to set `principal`. **Customer Portal done** (AUTH-3); **Worker Portal done** (WKR-1) — same `verifiedToken` mechanism, but `authorizeVerifiedPhone` never auto-creates an account (no public signup). Manager/Admin still call `createBaseContext()` with no session (`TODO(MGR)`/`TODO(ADM-6)`) — their own RBAC session slices land with MGR-1/ADM-6. |
| INF-4 ⬜ | Razorpay test-mode keys in `.env` + `@sayyed/payments` package skeleton | `RAZORPAY_KEY_ID/SECRET` already stubbed in `.env.example` |
| INF-5 ⬜ | Google Maps Platform key — Places, Geocoding, Distance Matrix | `apps/customer` address entry, zone/ETA |
| INF-6 ⬜ | WhatsApp Business API creds + `@sayyed/notifications` skeleton — replace the dev `sendCode` logger | PRD §7.2, §8.11 |
| INF-7 ⬜ | S3 / Cloudflare R2 bucket + signed-upload helper | `@sayyed/media`; worker before/after photos |
| INF-8 ✅ | MSW setup in `apps/customer` | | `apps/customer/test/msw/*` | empty handlers, `bypass` mode; per-feature handlers added with the connected components |

---

## 1. Customer Portal (PRD §8)

### §8.1 Onboarding & Account

| # | Story | Depends on | Layer | Acceptance criteria (failing tests) |
|---|---|---|---|---|
| AUTH-1 ✅ | Phone-OTP core + `auth.requestOtp`/`verifyOtp` + Prisma `OtpStore` + `PhoneForm`/`OtpForm`/`OtpSignIn` | — | done — 20 component + 6 router + 12 core + 4 store tests |
| AUTH-2 ✅ | Connected `OtpSignIn` + `/sign-in` route | INF-8, tRPC-React provider | ui | `Providers` (`@trpc/tanstack-react-query` + TanStack Query, batched HTTP link to `/api/trpc`, injectable client for tests); `/sign-in` page binds `OtpSignIn` to `auth.requestOtp`/`verifyOtp` and navigates home on success; 3 tests via a mock terminating tRPC link (happy path + TOO_MANY_REQUESTS-style failure); builds (`/sign-in` route, 17.4 kB). Session issuance is AUTH-3. |
| AUTH-3 ✅ | Auth.js session issuance on verify | INF-3 | api/app | done — `auth.verifyOtp` mints a short-lived, server-signed `verifiedToken` (HMAC-SHA256, `@sayyed/auth`) instead of trusting the client or re-running the (already-consumed) OTP code; the Customer Portal's Credentials provider (`apps/customer/auth.ts`) validates that token (`authorizeVerifiedPhone`) and auto-provisions a `customer` `UserRepo` record on first verified login (self-signup is customer-only, `assertSelfSignupAllowed`); JWT session carries `userId`/`role`/`zoneIds`/`phone`; `createBaseContext(session)` derives `principal` via `principalFromSession` — `@sayyed/api` itself never depends on `next-auth` (non-negotiable #4); `/sign-in` calls `signIn("verified-phone", …)` before navigating home. 6 `verified-phone-token` + 7 `verified-phone-login` + 3 `context`/`create-context` + 2 `auth` router + 1 `sign-in` page test. **Pending**: e2e for the full cookie round-trip (needs a running server + Postgres). |
| AUTH-4 ⬜ | Optional Google/Apple social login | INF-3 | app | provider buttons render; a linked account resolves to the same `User` by verified email; test the account-link branch |
| PROF-1 ⬜ | Profile (name, email opt.) — `profile.get` / `profile.update` | AUTH-3 | api+db+ui | `profile.update` validates via `UserSchema` subset; email uniqueness enforced; component: dirty-state, save, error |
| VEH-1 🟡 | Multi-vehicle garage — `vehicle.list` / `vehicle.add` / `vehicle.remove` | AUTH-3, INF-1 | api+db+ui | **api + repo + components + route + searchable catalog done** — `VehicleRepo` port, in-memory + Prisma impls, `Context.repos`; router rules (schema, case-insensitive dup plate → CONFLICT, cap 5 → FORBIDDEN, owner-scope, UNAUTHORIZED / NOT_IMPLEMENTED); `VehicleForm`/`VehicleList` presentational components; make/model backed by a curated `<datalist>` (`vehicle-catalog.ts`, native-HTML search-as-you-type, model suggestions narrow to the typed make) while staying free text — an uncommon car is still addable; `/garage` is a server component gated on a real session (`await auth()`, redirects to `/sign-in` when signed out) rendering `GarageClient`, wiring `vehicle.list`/`add`/`remove` through real tRPC, refetching after every add/remove. 13 api + 21 component (+5 catalog-data) + 2 page + 4 garage-client tests. Builds (`/garage`, 3.53 kB). **Pending**: photo upload (needs `INF-7`, S3/R2 signed uploads); e2e |

### §8.2 Location & Serviceability

| # | Story | Depends on | Layer | Acceptance criteria |
|---|---|---|---|---|
| LOC-1 ✅ | `@sayyed/geo` — `pointInPolygon`, `resolveZone`, `haversineMeters`, `isWithin` | — | pure pkg | ray-cast point-in-polygon (concave OK, degenerate → false); `resolveZone` = first active containing zone or null; haversine + radius check for geofenced check-in; 12 tests |
| LOC-2 ✅ | `address.create` with serviceability check | LOC-1, AUTH-3, INF-1, INF-5 | api+db | done — `AddressSchema.omit(id/ownerId/zoneId/createdAt)` validates the input; `@sayyed/geo`'s `resolveZone` against `ZoneRepo.list()` decides `zoneId`; serviceable → `Address` with the matched `zoneId`; unserviceable → address still saved with `zoneId: null` **and** a `WaitlistRepo.addLead` capture (not double-counted on a serviceable address); inactive zones skipped. `ZoneRepo` + `WaitlistRepo` ports (in-memory + Prisma), `AddressRepo.create`, `WaitlistLead` Prisma model. 6 router + 6 db tests. Client-side geocoding (Google Places, INF-5) still needed for LOC-3. |
| LOC-3 🟡 | Address UI — Google Places autocomplete + pinned map + society selector | LOC-2, INF-5 | ui | **component + tests done** — `AddressForm` (search → geocoded pin → optional society selector → save), Places/geocoding fully injectable via an `api` prop (no live key needed to test); both paths covered (serviceable success / unserviceable → waitlist CTA); selecting a society reveals tower/flat/parking inputs and read-only gate info (`accessProtocol`/`gateContactName` only — never a phone, non-negotiable #5 regression test included); 10 component tests (RTL + axe, 2 a11y checks). **Pending**: connected route + a real Places/geocoding adapter (needs INF-5 live Google Maps key — the component can't be wired to a real backend before then) + e2e |
| SOC-1 🟡 | Society model + `society.list(zoneId)` (admin-onboarded, read here) | INF-1 | api+db | done — `SocietySchema` (name/zoneId/gateContactName/gateContactProxyToken/accessProtocol/communityDiscountPct); `SocietyRepo` port (in-memory + Prisma, ordered by name); `society.list` public procedure filters by zone; phone-masking contract test asserts the response never carries a raw customer phone (non-negotiable #5), plus a regression case proving the assertion actually catches a leaked field. 4 api + 3 db tests. **Pending**: LOC-3's society-selector UI consumes this; admin onboarding UI (ADM phase) |

### §8.3 Service Catalog & Booking

| # | Story | Depends on | Layer | Acceptance criteria |
|---|---|---|---|---|
| CAT-1 ✅ | `catalog.list` (tier + segment filter) + `catalog.get` + `catalog.addOns` | INF-1 | api+db | done — `CatalogRepo` port + in-memory & Prisma impls; `list` returns active items only, optional `tier` filter, optional `segment` adds `priceForSegment` from the matrix; `get` -> item / NOT_FOUND; `addOns` (BOOK-2) returns every active add-on; all public procedures (pre-auth browsing); 6 router + 5 repo tests. `packages/db/prisma/seed.ts` (idempotent, `upsert`-keyed) seeds 5 services + 3 add-ons — run via `pnpm --filter @sayyed/db db:seed` once INF-1's Postgres is up; ADM-1 (an admin CRUD UI for ongoing catalog management) is its own separate, larger backlog item, not a blocker for CAT-1's own procedures being done. |
| CAT-2 ✅ | Catalog UI — `ServiceCard`, `ServiceDetail`, `AddOnPicker`, tiered browse page | CAT-1 | ui | done — token-driven (`.scc-badge`), `@sayyed/ui` gains `formatPaiseINR` / `formatDurationShort`; price is display-only ("from ₹<lowest>" fallback); AddOnPicker is a controlled `<fieldset>` multi-select; `ServiceBrowser` (tier filter + grid + detail panel, server-side re-query on filter change) connected at `/services` via a real `catalog.list` query (public, no sign-in) — first live (non-mocked) tRPC query in the app, using a new `RouterOutputs` inference helper; 15 + 6 component/RTL+axe tests + 3 formatter tests + 3 page tests (mock terminating link, same pattern as `/sign-in`). |
| SLOT-1 ✅ | `slots.available` + `generateDaySlots` + `SchedulingRepo` | INF-1, CAT-1 | api+db | done — day-slot generation, per-slot `checkSlotAvailability` via the repo (NOT_FOUND unknown service, `[]` inactive zone, capacity + min-lead-time exclusion, `surchargeApplies` mirrors `peakSlot`), `Context.now`, `makeTestContext`; 8 + 6 + 3 tests |
| SLOT-2 ✅ | `SlotPicker` component | SLOT-1 | ui | done — consumes `slots.available` output; 12-hour local times parsed from the offset ISO; peak slots labelled (surcharge never a surprise); `aria-pressed` selection; empty state; 6 RTL + axe tests. Wired into the connected `/book` flow via BOOK-2 (was marked partial pending that wiring — done). |
| PRICE-1 ✅ | `PriceBreakdown` consuming `pricing.quote` | CAT-2, SLOT-2 | ui | done — renders base + add-ons + surcharges + discounts + total as `<table>` rows (each via `formatPaiseINR` only); test proves it renders the engine total verbatim even when it disagrees with the visible lines (no client recompute, NN #3); `data-trace-id` for audit (PRD §12); 6 RTL + axe tests. Promo-code entry → re-quote: new `PromoRepo` port (in-memory + Prisma, backed by the existing `PriceRule` table's `PROMO`-kind rows) resolves a code to a real `PricingDiscount` in `booking.createDraft` — an unknown/expired/inactive code is `BAD_REQUEST`, never silently ignored; `BookingFlow`'s review step gained a promo input that re-quotes (calls `createDraft` again with the code) and swaps in the discounted `PriceBreakdown`. 4 booking.createDraft + 3 promo-repo db + 2 BookingFlow tests. **Note**: redemption-count limits (`maxRedemptions`) aren't enforced yet — needs a live count against `Booking.promoCode`; admin promo CRUD is ADM-2's job, same split as CAT-1/ADM-1. |
| BOOK-1 ✅ | `booking.createDraft` + `booking.confirm` | LOC-2, SLOT-1, PRICE-1, INF-1 | api+db | done — `createDraft` prices via `calculatePrice`, stores a DRAFT with the engine `traceId` + `totalPaise`, server-derived `slotEndsAt`; `confirm` re-checks the slot against live capacity via `assertSlotBookable` (CONFLICT if taken / zone inactive / inside lead time), then `assertBookingTransitionAllowed` DRAFT→PENDING_PAYMENT (rejects re-confirm), unserviceable-zone → PRECONDITION_FAILED; `BookingRepo`/`AddressRepo` in-memory + Prisma. 15 router + 9 repo tests. Surcharge/discount `PriceRule` resolution deferred to ADM-2. |
| BOOK-2 ✅ | Booking flow UI (catalog → slot → summary → confirm) | BOOK-1, PAY-1 | ui | done — `BookingFlow` wires `ServiceCard` → `AddOnPicker` → `SlotPicker` → `PriceBreakdown` → `booking.createDraft`/`confirm` via an injectable `api`; connected at `/book` (session-gated like `/garage`): vehicle picker (`vehicle.list`) + address picker (`address.list`, new) + `QuickAddressForm` (manual line/pincode/lat/lng — a stand-in for LOC-3's Places form until `INF-5`) feeding `address.create`; an unserviceable address (`zoneId: null`) blocks the flow with a clear message instead of silently failing later; `catalog.addOns` (new) supplies the add-on list. New: `AddressRepo.listByOwner`, `CatalogRepo.listActiveAddOns` (in-memory + Prisma, 5 db tests), `address.list`/`catalog.addOns` procedures (8 + 6 router tests). 6 flow + 5 book-client + 2 page tests. Builds (`/book`, 5.14 kB). **Pending**: e2e |

### §8.4 Payments

| # | Story | Depends on | Layer | Acceptance criteria |
|---|---|---|---|---|
| PAY-1 ✅ | `@sayyed/payments` — Razorpay signature verification + webhook idempotency | INF-4 | new pkg | done — `verifyCheckoutSignature` / `verifyWebhookSignature` (HMAC-SHA256, timing-safe, false-not-throw on malformed input) + throwing `assertWebhookSignature`; `buildOrderPayload` (paise/INR/receipt mapper, rejects non-positive/fractional); `processWebhookOnce` (`ProcessedEventStore` port — replayed event id -> handler not re-run; handler throw -> not marked, retryable); `ProcessedWebhookEvent` Prisma table (PAY-2); 14 tests. Refund flow still pending. |
| PAY-2 ✅ | `payment.createOrder` + webhook route `/api/webhooks/razorpay` | PAY-1, BOOK-1 | api+app | done — `payment.createOrder` validates the booking is owned + `PENDING_PAYMENT`, builds the order via `buildOrderPayload`, calls the injected `Context.payments.createOrder` (real impl = fetch to Razorpay's Orders API with Basic auth); `handleRazorpayWebhook` verifies the signature, is idempotent per `x-razorpay-event-id` (`processWebhookOnce`), extracts `notes.bookingId` from `payment.captured`, and drives PENDING_PAYMENT → CONFIRMED via `assertBookingTransitionAllowed(..., { paymentCaptured: true })`; tolerant no-ops for unknown booking / irrelevant event / already-CONFIRMED; invalid signature / missing event id / bad JSON → 400. `BookingRepo.getById` added (unscoped, webhook-only). 14 router+webhook tests + 4 db tests; `apps/customer/app/api/webhooks/razorpay/route.ts` builds. |
| PAY-3 🟡 | Checkout UI — Razorpay widget, pay-now vs pay-after toggle (admin-configurable), saved tokenized methods, wallet application | PAY-2 | ui | **Razorpay widget done** — `razorpayCheckoutLauncher` (lazy-loads the Checkout SDK, no live key needed to test: script-load success/failure and an already-loaded shortcut are all unit-tested against the DOM directly) behind a `CheckoutLauncher` interface; `CheckoutButton` (injectable launcher) shows the exact order amount, reports success/dismiss/launch-failure without ever claiming the booking is CONFIRMED (that's still the webhook's job, PAY-2); wired into `/book` via `BookingFlow`'s new optional `onConfirmed` hook → `payment.createOrder` → `CheckoutButton` → "payment received, confirming your booking" once the widget succeeds. 3 launcher + 6 button + 1 `BookingFlow` (`onConfirmed`) + 1 `book-client` full-flow test. **Pending**: pay-now/pay-after toggle, saved tokenized methods, wallet application (all later — wallet/credit ledger is Phase 2 per §6 outline), e2e with a simulated gateway failure |

### §8.6 Live Tracking & Service Execution (MVP: stepper, no map)

| # | Story | Depends on | Layer | Acceptance criteria |
|---|---|---|---|---|
| TRK-1 ✅ | `StatusStepper` wired to a booking's live status | `StatusStepper` ✅ | ui | done — `booking.get` (owner-scoped) returns `{ booking, jobStatus }`; `jobStatus` is `null` until a `Job` exists for the booking (dispatch/MGR-2 doesn't create one yet — no code path does, so this is honestly `null` today, and the wiring is ready the moment dispatch lands) — `BookingTracker` shows a distinct message per `BookingStatus` until then, or the real `StatusStepper` once a job status is present. Connected at `/track/[bookingId]` (session-gated), polling every 15s (`refetchInterval`) for the "realtime" requirement without a websocket; `/book` links there once payment succeeds. 4 booking.get + 2 job-repo (`getStatusByBookingId`) + 4 BookingTracker + 3 track-client + 2 page tests. Builds (`/track/[bookingId]`, 780 B). **Pending**: before-photo set appearing once uploaded — that needs `TRK-2`'s photo URLs, which need `INF-7` |
| TRK-2 ⬜ | `booking.get` returns status + before/after photo URLs (signed, read-only) | BOOK-1, INF-7 | api+db | `booking.get`'s status half is done (TRK-1); photo URLs still need `INF-7` (S3/R2 signed uploads) before there's anything to sign a read URL for. Worker-identity masking is already the established pattern (non-negotiable #5) once this lands. |

### §8.7 On-Site Additional Work Approval

| # | Story | Depends on | Layer | Acceptance criteria |
|---|---|---|---|---|
| AWR-1 ⬜ | `additionalWork.raise` (worker) / `additionalWork.respond` (customer) | JOB-3, INF-1 | api+db | `AdditionalWorkRequestSchema` validation; `respond` gates `ADDITIONAL_WORK → IN_PROGRESS` server-side; auto-decline after configurable timeout; over-threshold custom quote requires manager approval |
| AWR-2 ⬜ | Customer approve/decline UI (push → screen) | AWR-1 | ui | shows photo evidence + price before approval; both paths + timeout as component tests |

### §8.8 Payment Completion, Tipping, Invoicing

| # | Story | Depends on | Layer | Acceptance criteria |
|---|---|---|---|---|
| INV-1 ✅ | GST invoice generator — line-item + CGST/SGST/IGST computation per service category | BOOK-1 | new `@sayyed/invoicing` (pure) | done — `computeInvoice` takes priced line items (`{label, hsnSac?, taxableValuePaise, gstRatePct}`, traceable back to whatever priced them — non-negotiable #3 territory) plus supplier/customer GST state codes, and returns an `Invoice` parsed through the existing `InvoiceSchema` (its own `.refine` already enforces "lines reconcile to total"). Intra-state (same state code) splits each line's rate into CGST+SGST; inter-state charges the full rate as IGST — `splitGst` is the pure, independently-tested tax-math core (rounds each component to the nearest paise; per-tax-rate tests at 0%, 5%, 18%, 28%, plus rounding-boundary cases). Also ships `formatInvoiceNumber`/`financialYearLabel` — the GST-compliant `INV/<FY>/<6-digit sequence>` reference format (India's Apr–Mar financial year), though the sequence counter itself is persistence (`INV-2`'s job). 24 tests (9 gst + 8 compute-invoice + 7 invoice-number), all new. |
| INV-2 ⬜ | `invoice.forBooking` → PDF (stored) + email | INV-1, INF-7 | api | PDF generated on job completion; downloadable + emailed; saved to vehicle history |
| TIP-1 ⬜ | Tip capture (preset + custom) at completion | PAY-2 | api+ui | tip is a separate payment line; optional; test zero-tip and custom-tip |

### §8.9 / §8.10 / §8.11 (MVP subset)

| # | Story | Depends on | Layer | Acceptance criteria |
|---|---|---|---|---|
| HIST-1 ⬜ | Per-vehicle service history timeline + "next service due" | BOOK-1, INV-2 | api+ui | aggregation query; cadence-based reminder logic unit-tested |
| RATE-1 ⬜ | `review.submit` (one per completed booking) + tags | BOOK-1 | api+db+ui | duplicate submission rejected; rating aggregates onto the worker profile |
| NOTIF-1 ⬜ | Notification triggers wired to the booking state machine (confirm + completion for MVP; rest stubbed) | INF-6 | api | each trigger fires **exactly once** per state transition (idempotency test); WhatsApp + email for MVP, SMS/push stubbed but trigger-tested |

---

## 2. Worker Portal (PRD §9)

| # | Story | Depends on | Layer | Acceptance criteria |
|---|---|---|---|---|
| WKR-1 ✅ | Admin-provisioned OTP login + geofenced shift check-in/check-out (selfie) | AUTH-3, INF-3 | api+app | done — **no self-signup**: `apps/worker/auth.ts`'s Credentials provider (`authorizeVerifiedPhone` → `resolveWorkerFromVerifiedToken`) resolves only an *existing* `worker`-role `User`; an unprovisioned or wrong-role phone fails to sign in exactly like a bad code would, never auto-creating one — same shared `auth.verifyOtp`/`verifiedToken` mechanism as AUTH-3, reused via `packages/auth`'s `assertRole`/`workerProcedure` (worker-only, FORBIDDEN not just UNAUTHORIZED). `shift.checkIn` (geofenced via `@sayyed/geo`'s `isWithin`, 200m of the hub) persists a check-in row (rejects a second check-in while one is already open); `shift.status` reports the worker's open shift, if any; `shift.checkOut` re-checks the *same* hub's geofence and closes it — the `/check-in` page queries `shift.status` to show `CheckInForm` or `CheckOutPanel` accordingly. Selfie is a storage key (upload itself is `INF-7`). `OtpSignIn`/`CheckInForm`/`CheckOutPanel` are fully i18n'd (en/kn/hi) — the jsx-no-literals gate now also covers `components/`/`lib/`, not just `app/` (was under-scoped, found while building this). Connected at `/sign-in`, `/check-in`, and `/jobs` (all session-gated). 15 shift-router + 4 hub/shift-repo db + 5 `ShiftCheckIn` entity + 8 worker-login + 7 OtpSignIn + 5 CheckInForm + 4 CheckOutPanel + 3 geolocation + 8 page/client tests. Builds (`/sign-in` 2.21 kB, `/check-in` 1.42 kB, `/jobs` 707 B). **Pending**: e2e |
| JOB-1 ✅ | `job.queue` for today (masked customer data) | INF-1, INF-3 | api+db | done — `job.queue` (`workerProcedure`) joins `Job`→`Booking`→customer/vehicle/address and masks at the source into a `WorkerJobCard` (`WorkerJobCardCustomer` has no phone field, ever — moved to `@sayyed/types` alongside `masking.ts` so `@sayyed/api` and `@sayyed/api-client` share the exact same shape without a dependency cycle); every card checked with `assertNoRawCustomerPhone`, including a regression test proving it actually catches a leak. Sequenced by `slotStartsAt` — an explicit MVP proxy for "route order" (real route optimization is Phase 2). **Found & fixed while building this**: `assertNoRawCustomerPhone`'s regex had a false-positive bug — it stripped "." and "," before testing, so a map deep-link's concatenated lat/lng digits could register as a "raw phone"; fixed by testing the untouched string with boundary lookarounds instead, with a regression test. Connected at `/jobs` (session-gated); calling a customer only ever sends `callProxyToken`; the Worker Portal's own tRPC client now also runs every response through `phoneGuardLink()` (was previously wired only in `@sayyed/api-client`'s factory, never actually plugged into the app's real client — a gap this closes). 7 job-router + 3 job-repo db + 7 masking + 4 jobs-client + 2 page tests. Builds (`/jobs`, 6.56 kB). |
| JOB-2 ✅ | Navigation deep-link + `ARRIVED` via geofence | JOB-1, LOC-1 | api+ui | done — `job.startNavigation` (`ASSIGNED → EN_ROUTE`) and `job.arrive` (`EN_ROUTE → ARRIVED`) both `workerProcedure`s, both owned-job-only (`assertOwnedJob`: `NOT_FOUND` for unknown, `FORBIDDEN` for someone else's job, never conflating the two). `arrive`'s `GeoPoint` is client-supplied but the address it's checked against (`isWithin(geo, job.addressGeo, 200m)` — same radius as WKR-1's hub check-in) is looked up server-side from the job's own booking, so a spoofed geo still has to actually land in range; out-of-range is `FORBIDDEN`, not a UI-only check. Out-of-order transitions (e.g. `ARRIVED` while still `ASSIGNED`) rejected `PRECONDITION_FAILED` via the existing `assertTransitionAllowed` state machine. Worker Portal: `/jobs` cards get a "Manage" toggle opening `JobActions` per job, wired to the real mutations via the injectable `Geolocator` adapter. |
| JOB-3 ✅ | **Mandatory before-photo capture** — cannot pass `ARRIVED` without the full set | JOB-2, INF-7 | api+ui | done — the non-negotiable #2 enforcement point. `job.startWork`'s (`ARRIVED → IN_PROGRESS`) Zod input schema is `{ jobId }` only — there is no field a client could populate to claim "photos complete"; `beforePhotoAnglesCaptured` is computed 100% server-side from `ctx.repos.photo.capturedAngles(jobId, "BEFORE")` and fed into `assertTransitionAllowed`, which throws `PRECONDITION_FAILED` (`BEFORE_PHOTOS_INCOMPLETE`) until every `REQUIRED_BEFORE_PHOTO_ANGLES` angle is persisted. Explicit test smuggles a forged `photosComplete: true` / fake `beforePhotoAnglesCaptured` array via `@ts-expect-error` and confirms zero effect. `job.uploadBeforePhoto` persists one photo at a time, only once `ARRIVED`; idempotent on retry via the DB-level `PhotoAsset.@@unique([jobId, sha256])` constraint (Prisma repo catches `P2002` and returns the existing row rather than throwing) — no pre-check-then-insert race. The SHA-256 itself is real, computed client-side via Web Crypto (`crypto.subtle.digest`) through an injectable `Hasher` adapter; the storage key remains an honest placeholder pending `INF-7` (S3/R2 signed uploads), same pattern as `Vehicle.photoStorageKeys`/`Shift.selfieStorageKey`. Worker Portal: `JobActions`' `ARRIVED` view renders one file input per required angle (guided capture grid), disables "Start job" until every angle is captured, and only then allows the `startWork` call. **Remaining gap**: real binary photo storage is still `INF-7`; e2e (Playwright) coverage is still pending — everything above is unit/integration (api+db+component), consistent with every other slice's current test depth. Backend: 4 new job-router procedures (18 new tests, 25 total in `job.test.ts`), `JobRepo.getById`/`setStatus` + `PhotoRepo` (in-memory + Prisma, 4+4 new db tests). Frontend: `lib/sha256.ts` (2 tests), `components/job/JobActions.tsx` (8 tests), `jobs-client.tsx` wiring (2 new tests, 6 total) — all i18n'd (en/hi/kn, parity test green). |
| JOB-4 ✅ | Digital checklist per service type + per-job timer | JOB-3, INF-1 | api+ui | done — `checklist.getForJob` fetches the active (`@@unique([serviceItemId, version])`, highest-version) `ChecklistTemplate` for a job's service plus the current `ChecklistCompletion`; `checklist.toggleStep` persists one step on/off (owned-job-only, only while `IN_PROGRESS`/`ADDITIONAL_WORK`, rejects an unknown step key). **Partial-completion guard**: `checklist.complete`'s Zod input is `{ jobId }` only — `missingRequiredSteps` (new pure fn in `@sayyed/booking-engine`, mirroring `missingBeforePhotoAngles`) is computed server-side from persisted `completedStepKeys`, so a forged `complete`/`completedStepKeys` field has zero effect (explicit `@ts-expect-error` test), same shape as JOB-3's non-negotiable #2 guard. **Timer**: `computeDurationMinutes(startedAt, now)` (new pure fn, rounds to nearest minute, clamps negative-skew to zero) runs once every required step is checked, persisting to `Job.durationMinutes` via a new `JobRepo.setDurationMinutes` — the number is never client-supplied. Worker Portal: `ChecklistPanel` renders once a job is `IN_PROGRESS` (inside `JobActions`), showing a live client-side elapsed-time ticker (display only — cosmetic, the persisted number always comes from the server calc above), a checkbox per step (optional ones marked distinctly), and "Mark checklist complete" disabled until every required step is checked. 9 checklist-router + 9 booking-engine (`checklist.ts`) + 8 checklist-repo db + 3 job-repo db + 9 `ChecklistPanel` + 2 `JobActions` + 1 `jobs-client` tests, all new. No schema migration needed — `ChecklistTemplate`/`ChecklistCompletion`/`Job.startedAt`/`Job.durationMinutes` already existed. **Remaining**: `ChecklistTemplate` authoring is ADM territory (not built yet) — until a template is configured for a service item, `checklist.getForJob` is `NOT_FOUND`; e2e coverage still pending. |
| JOB-5 ✅ | Completion & handover — mandatory after-photos (mirrored angles), sign-off (signature or OTP), triggers report + invoice + notification | JOB-4, INV-2, NOTIF-1 | api+ui | done — `job.uploadAfterPhoto` mirrors `uploadBeforePhoto` (kind `AFTER`, only while `IN_PROGRESS`/`ADDITIONAL_WORK`, same idempotent-upload guarantee). Sign-off: `job.requestSignOffOtp` sends an OTP to the customer's phone via the existing `@sayyed/auth` OTP core (`getCustomerPhoneForSignOffOtp` is a dedicated repo method whose shape can never be spread into a response — non-negotiable #5); `job.signOff` accepts either `{method:"SIGNATURE", storageKey}` or `{method:"OTP", challengeId, code}` (Zod discriminated union), persisting to new `Job.signOffMethod`/`signOffStorageKey`/`signedOffAt` columns. **The handover-side sibling of non-negotiable #2**: `job.complete`'s (`{IN_PROGRESS,ADDITIONAL_WORK} → COMPLETED`) input schema is `{ jobId }` only — `assertTransitionAllowed` (extended in `@sayyed/booking-engine` with `afterPhotoAnglesCaptured`/`requiredAfterPhotoAngles`/`signedOff` and two new error codes, `AFTER_PHOTOS_INCOMPLETE`/`NOT_SIGNED_OFF`) computes both from persisted server state; forged-field test included, mirroring JOB-3's. `REQUIRED_AFTER_PHOTO_ANGLES` mirrors `REQUIRED_BEFORE_PHOTO_ANGLES` per PRD. Worker Portal: new `HandoverPanel` (after-photo capture grid identical in shape to the before-photo one, sign-off with a "customer signs" file-upload path or a "customer absent" OTP request+verify path, then a "Complete job" button disabled client-side until both are done) renders inside `JobActions` for `IN_PROGRESS`/`ADDITIONAL_WORK`, alongside `ChecklistPanel`; wired end-to-end in `/jobs`. 8 booking-engine + 20 job-router + 6 job-repo db + 7 `HandoverPanel` + 2 `JobActions` + 1 `jobs-client` tests, all new. **Remaining**: invoice generation, the completion report, and the customer notification are explicitly `INV-1`/`INV-2`/`NOTIF-1`'s job — none of those tickets exist yet, so `job.complete` only flips the status, as documented in the procedure's own doc comment; e2e coverage still pending. |
| JOB-6 ⬜ | Offline resilience (PWA) | JOB-1..5 | app | service worker caches job cards + checklists; actions queue offline and replay on reconnect; photo uploads retry-safe (idempotent) — Playwright `context.setOffline` test |
| WKR-2 ⬜ | Inventory-light — consumable usage log per job | JOB-4 | api+ui | usage recorded, feeds manager restock alerts |
| WKR-3 🟡 | All worker-portal strings via i18n (en/kn/hi) | i18n ✅ | app | `react/jsx-no-literals` gate now covers `app/`, `components/`, and `lib/` (was `app/`-only — fixed alongside WKR-1). Every screen built so far is fully i18n'd with the gate enforcing it: sign-in, check-in/check-out, and job queue (JOB-1) all ship en/kn/hi keys, parity test green. Inherently ongoing — screens not yet built (checklist JOB-4, additional-work JOB-… etc.) add their own keys when they land; this can't be "finished" ahead of the Worker Portal itself. |

---

## 3. Manager Portal (PRD §10, MVP subset)

| # | Story | Depends on | Layer | Acceptance criteria |
|---|---|---|---|---|
| MGR-1 ⬜ | Zone dashboard aggregation — `manager.dashboard(zoneId)` | JOB-1, INF-1, INF-3 | api+db | today's bookings, jobs in progress, completed vs pending, SLA breaches (late arrivals), open escalations; **manager scoped to their `zoneIds`** (`assertZoneAccess`) — cross-zone request rejected |
| MGR-2 ⬜ | Manual dispatch — `dispatch.assign` / `dispatch.reassign` (override of `@sayyed/dispatch-engine`) | MGR-1 | api+ui | reassign mid-flow; both worker apps + the customer stepper reflect it near-real-time; cancellation/no-show → reassign or trigger refund |
| MGR-3 ⬜ | QC review queue — flagged jobs' before/after photos + checklist; coaching notes on the worker profile | JOB-5, MGR-1 | api+ui | flag sources: low rating / complaint / random sample; e2e: "manager reviews a flagged job's photos and adds a coaching note" |
| MGR-4 ⬜ | Kanban job board by status | MGR-1 | ui | column per `JobStatus`; drag = `dispatch.reassign`; RTL |

---

## 4. Admin Portal (PRD §11, MVP subset)

| # | Story | Depends on | Layer | Acceptance criteria |
|---|---|---|---|---|
| ADM-1 ⬜ | Service catalog CRUD — tiers, add-ons, **vehicle-segment price matrix** | INF-1, INF-3 | api+ui | `ServiceCatalogItem`/`AddOn` CRUD; admin-only (customer/worker/manager tokens rejected); **a price change is immediately reflected in a `pricing.quote` result** (no stale cache) — integration test |
| ADM-2 ⬜ | Dynamic pricing rules — zone surcharge, peak-slot surcharge, promo/referral values | ADM-1 | api+ui | `PriceRule` CRUD feeding the Pricing Engine; a promo with neither `percentOff` nor `amountOffPaise` rejected; **audit-log entry** for every price change |
| ADM-3 ⬜ | Upsell catalog — what workers may offer, price bands | ADM-1 | api+ui | bands enforced when a worker raises an `AdditionalWorkRequest` (over-band → manager approval) |
| ADM-4 ⬜ | Zone & society setup — define geofenced zones, assign managers to hubs, bulk society import | LOC-1, INF-3 | api+ui | **a new city's zone can be created without a code deploy** (config-driven); e2e: "admin creates a zone + society, a customer in that society can book" |
| ADM-5 ⬜ | Basic revenue dashboard — by zone / service type | BOOK-1, PAY-2 | api+ui | aggregation query tested with fixture data |
| ADM-6 ⬜ | RBAC admin — create manager/admin accounts, assign zones; audit log of role changes + threshold refunds | INF-3 | api+ui | uses `@sayyed/auth`; audit-log entries asserted |

---

## 5. NFR gates still pending (build prompt §4)

| # | Gate | How |
|---|---|---|
| NFR-1 ✅ | TDD loop · a11y (axe) · worker i18n gate · portal separation · pricing single-source · worker phone-masking · card-number scan · no-mutable-state · prisma-validate | in `ci.yml` / `check:quality` / component tests |
| NFR-1a ✅ | Fixed a quality-gate gap: every portal's `lint` script only ran `eslint app`, silently skipping `components/`, `lib/`, `test/`, `e2e/` (found while adding `AddressForm`). Widened to `eslint .` in all 4 apps; all clean at the wider scope, no new violations surfaced. | `apps/*/package.json` |
| NFR-2 ⬜ | Lighthouse CI perf budget — Customer Portal booking flow interactive < 2.5s on simulated 4G | `@lhci/cli` job against a preview deploy |
| NFR-3 ⬜ | Load test — `booking.confirm` + Razorpay webhook; document thresholds; regression test any bottleneck | k6 / Artillery job |
| NFR-4 ⬜ | PII-at-rest — schema-level check that PII columns are encrypted; DPDP retention — scheduled purge job + a test that old PII is removed per policy | `packages/db` + a cron |
| NFR-5 ⬜ | Availability — synthetic uptime monitoring on booking/payment paths (99.9% target), alert thresholds | ops, post-launch |

---

## 6. Phase 2 / Phase 3 (outline only — not scoped here)

**Phase 2:** live GPS tracking · full WhatsApp notification suite (idempotent) ·
subscriptions + UPI Autopay · wallet/credit ledger (derived balance, never a
mutable field) · referral program (self-referral guard) · route optimization ·
staff performance analytics · inventory engine · payroll integration · marketing
campaign tools · cohort/retention analytics · auto-dispatch algorithm.

**Phase 3:** demand forecasting (locked I/O contract) · dynamic-pricing
refinement (Phase 0 rules must still pass) · damage-claim/insurance workflow
(linked to before/after `PhotoAsset`, audit-logged) · NPS · PWA installability ·
multi-city playbook · native Flutter apps (ROI-gated, PRD §17.6 — see the build
prompt's Flutter addendum).

---

## Suggested execution order

INF-1 → INF-3 → AUTH-2 → AUTH-3 → VEH-1 → CAT-1 → CAT-2 → LOC-1 → LOC-2 → LOC-3
→ SLOT-1 → SLOT-2 → PRICE-1 → PAY-1 → PAY-2 → BOOK-1 → BOOK-2 → (pilot-bookable)
→ JOB-1 → JOB-2 → JOB-3 → JOB-4 → JOB-5 → INV-1 → INV-2 → MGR-1 → MGR-2 → MGR-3
→ ADM-1 → ADM-2 → ADM-4 → ADM-5 → JOB-6 → AWR-1/2 → HIST-1 → RATE-1 → NOTIF-1
→ NFR-2/3/4.
