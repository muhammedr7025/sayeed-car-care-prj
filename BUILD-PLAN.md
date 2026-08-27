# Build Plan — status & repo map

The canonical engineering plan is
**[`Doorstep-Luxury-CarCare-Build-Prompt.md`](./Doorstep-Luxury-CarCare-Build-Prompt.md)**
(derived directly from the PRD; phase boundaries match PRD §7, §8–12, §15, §18).
This file only tracks **what is built vs. what the prompt asks for**, and records
the reconciliations made along the way.

> An earlier draft, `Doorstep-Luxury-CarCare-Development-Prompt.md`, was written
> before the PRD and assumed a Flutter track + a role-gated 2-app setup. It is
> superseded and kept as a stub.

---

## Repo ↔ build-prompt map

| Build prompt (§) | Repo location | Status |
|---|---|---|
| §1 Turborepo, 4 apps, shared packages | `turbo.json`, `apps/*`, `packages/*` | **done** (scaffold) |
| §1 tRPC router — single source consumed by all 4 apps | `packages/api` (`appRouter`: health, pricing, job), `apps/*/app/api/trpc/[trpc]/route.ts` | **done** — `pricing.quote` is the only price path (NN #3 over the wire); `job.transition` enforces the before-photo gate → PRECONDITION_FAILED (NN #2); 5 tests via `createCallerFactory` |
| §1 typed tRPC client for all 4 apps | `packages/api-client` (`createApiClient`, `createWorkerApiClient`) | **done** — superjson, bearer-token headers; worker variant adds `phoneGuardLink` |
| §1 Vitest + RTL, CI gating PRs | `vitest.config.ts` per workspace, `.github/workflows/ci.yml` | **done** — install → prisma validate → typecheck → lint → test → build |
| §1 docker-compose Postgres + Redis | `docker-compose.yml`, `.env.example` | **done** |
| §1 Playwright e2e — per-portal projects + webServer + CI | `playwright.config.ts`, `apps/*/e2e/home.spec.ts`, `.github/workflows/e2e.yml`, `pnpm test:e2e` | **done** (scaffold) — 4 projects (worker uses a mobile device profile); customer spec verified green against a live `next dev` |
| §1 MSW (customer app) | `apps/customer/test/msw/*` wired into `test/setup.ts` | **done** — empty handlers, `bypass` mode; ready for AUTH-2 |
| §1 Prisma integration-test harness (INF-2) | `packages/db/src/testing.ts` (`withRollback`), `vitest.integration.config.ts`, `*.int.test.ts`, CI `integration` job (postgres:16 + `prisma db push`) | **done** — excluded from `pnpm test`, runs in CI |
| §2 Design system — tokens → CSS vars + Tailwind preset, drift-guarded | `packages/ui/tokens/design-tokens.json`, `tokens/generate.mjs`, `src/tokens.css`, `tailwind-preset.cjs`, `src/tokens.test.ts` | **done** — one JSON source; `build:tokens` regenerates; test fails on drift |
| §2 Design system — token-driven primitives | `packages/ui/src/{button,card,status-stepper}.tsx` + `components.css` + `styles.css` | **done** — consumed by all 4 app layouts via `@sayyed/ui/styles.css`; 10 tests |
| §2 / §4 Worker i18n (en/kn/hi) + hardcoded-string CI gate | `apps/worker/i18n/*`, `eslint.config.mjs` (`react/jsx-no-literals` scoped to `apps/worker/app`) | **done** — 5 tests (key parity, no untranslated copies); lint fails on any literal string in worker JSX |
| §2 React-aware ESLint (`eslint-plugin-react` + `react-hooks`) across apps | `eslint.config.mjs` | **done** |
| §2 / §4 Accessibility gate — axe-core in Vitest (WCAG 2.0/2.1 A+AA) | `packages/ui/test/axe.ts` (`expectNoA11yViolations`), used in every primitive's test | **done** — verified it catches real violations (e.g. `image-alt`); apps copy the pattern for Customer Portal flows in Phase 1 |
| §2 Design system — Storybook | `packages/ui/.storybook/*`, `src/*.stories.tsx`, `build-storybook` in CI | **done** — Storybook 9 (Vite 7), stories for Button/Card/StatusStepper, addon-a11y |
| §0 / NN #1 TDD loop + red-test sign-off | `CONTRIBUTING.md`, `.github/pull_request_template.md` | **done** |
| §0 / NN #2 before-photo gate (server-side) | `packages/booking-engine/src/job-state-machine.ts` | **implemented** — `assertTransitionAllowed` throws `BEFORE_PHOTOS_INCOMPLETE` for ARRIVED→IN_PROGRESS unless every required angle is persisted; no client "photosComplete" param exists; 10 tests green |
| §0 / NN #3 Pricing Engine, test-first | `packages/pricing-engine` | **implemented** — pure `calculatePrice`, 16 tests green (base×segment lookup, itemised add-ons/surcharges/discounts, %-on-pre-discount-total, zero-clamp with reconciliation, deterministic `traceId`) |
| §0 / NN #4 one app per portal | `apps/customer|worker|manager|admin` | **done** (4 independent `next build`) |
| §0 / NN #5 worker phone masking — static + runtime | `packages/api-client` `assertNoRawCustomerPhone` + `phoneGuardLink` (tRPC link) + `createWorkerApiClient` | **done** — the worker client pipes every response through the guard; `callViaProxy(token)` is the only call path, no phone-returning method; 9 tests |
| Phase 0 §1 `packages/types` Zod entities | `packages/types/src/primitives.ts`, `src/schemas/enums.ts`, `src/entities/*` | **done** — 17 PRD §18 entities w/ schema tests (55 passing) |
| Phase 0 §1 Prisma schema | `packages/db/prisma/schema.prisma` | **done** — 17 models + 12 enums, `prisma validate` green in CI; first migration pending a running DB |
| Phase 0 §2 `packages/auth` (RBAC, zone-scoping, no staff self-signup) | `packages/auth` | **done** — `canAccessZone`/`assertZoneAccess` (manager zone-scoped, admin unscoped), `canSelfSignup`/`assertSelfSignupAllowed`; 7 tests |
| Phase 0 §3 `packages/pricing-engine` | `packages/pricing-engine` | **done** — implemented against 16 red tests |
| Phase 0 §4 `packages/slot-availability` | `packages/slot-availability` | **done** — `checkSlotAvailability` (zone → lead time → capacity → double-book, + peak-slot flag) & throwing wrapper; 9 tests |
| §5 Dispatch Engine (Phase 0 skeleton) | `packages/dispatch-engine` | **done** — `eligibleWorkers` + `autoAssign` (zone/skill/capacity filter, nearest wins, deterministic tie-break, `manualOverride:false`); 8 tests |
| Booking state machine (PRD §12; Phase 0 core) | `packages/booking-engine/src/booking-state-machine.ts` | **implemented** — transition table + `PAYMENT_NOT_CAPTURED` prepay gate on PENDING_PAYMENT→CONFIRMED; 8 tests green |
| **Phase 1** §8.1 phone-OTP core (request/verify, rate-limit, expiry, lockout) | `packages/auth/src/otp.ts` (+ `hash.ts`, `createInMemoryOtpStore`) | **done** — pure/injectable (clock + store + generators); 12 tests |
| Phase 1 §8.1 `auth.requestOtp` / `auth.verifyOtp` tRPC procedures | `packages/api/src/routers/auth.ts`; `Context.otp: OtpServices \| null` | **done** — E.164 boundary validation, code via `ctx.otp.sendCode` (never returned to client), `OtpError` → `TOO_MANY_REQUESTS` / `BAD_REQUEST`, `NOT_IMPLEMENTED` when unwired; `verifyOtp` also mints a signed `verifiedToken` when `ctx.otp.authSecret` is set (AUTH-3); 8 tests |
| Phase 1 §8.1 Prisma `OtpChallenge` model + `createPrismaOtpStore` | `packages/db/prisma/schema.prisma`, `packages/db/src/otp-store.ts` | **done** — ms↔`DateTime` mapping; 4 tests against a mock delegate; `prisma validate` green |
| Phase 1 §8.1 shared `createBaseContext(session)` | `packages/api/src/create-context.ts` (`@sayyed/api/context`) | **done, wired for Customer Portal** — takes a resolved Auth.js session (or `null`) and derives `principal` via `principalFromSession`; every route handler (Customer/Worker/Manager/Admin) now calls it. |
| Phase 1 §8.1 Customer Portal OTP UI — `PhoneForm`, `OtpForm`, `OtpSignIn` | `apps/customer/components/auth/*` | **done** — presentational forms + injected-`api` flow container (phone → code → verified; resend; step-preserving error handling); connected at `/sign-in` (AUTH-2); 20 component + 4 page tests. |
| Phase 1 §8.1 AUTH-3 — Auth.js session issuance | `apps/customer/auth.ts`, `lib/verified-phone-login.ts`, `packages/auth/src/verified-phone-token.ts` | **done** — `verifyOtp`'s signed `verifiedToken` (not the consumed OTP code) is what the Credentials provider trusts; auto-provisions a `customer` `User` on first verified login; JWT session carries `userId`/`role`/`zoneIds`/`phone`; `@sayyed/api` stays free of any `next-auth` dependency (non-negotiable #4). 16 new tests across `verified-phone-token`, `verified-phone-login`, `context`/`create-context`. |
| Phase 1 §8.1 Multi-vehicle garage — `vehicle.*` procedures + `VehicleRepo` | `packages/types/src/ports/`, `packages/api/src/{repos.ts,routers/vehicle.ts}`, `packages/db/src/vehicle-repo.ts` | **api + repo done** — port + in-memory & Prisma impls; `Context.repos`; dup-plate / cap-5 / owner-scope / auth rules; 13 tests. `VehicleForm` (segment/make/model/variant/year/plate/fuel, validation, reset) + `VehicleList` (two-step confirm remove, empty state) — 13 RTL + axe tests. Smart container + /garage route next — now unblocked by AUTH-3. |
| Phase 1 Customer / Worker / Manager / Admin portal features | `apps/*/app` (placeholder pages only) | in progress — see above |
| §4 NFR gates — card-number scan, no-mutable-state (pure engines), no cross-portal imports | `scripts/quality-checks.sh`, `pnpm check:quality`, CI step | **done** |
| §4 NFR gates — Lighthouse perf budget, PII-at-rest, DPDP retention, load test | — | TODO — see `PHASE-1-BACKLOG.md` §5 (NFR-2..5) |
| tRPC route handlers wired to `createBaseContext` (Prisma-backed) | `apps/*/app/api/trpc/[trpc]/route.ts` | **done** — all 4 apps build with `ƒ /api/trpc/[trpc]`; needs `docker compose up -d` + `prisma migrate` to serve requests |

---

## Reconciliations made

| Point | Decision |
|---|---|
| Build prompt lists `slot-availability` and `dispatch-engine` as separate pure packages | Split them out. `booking-engine` remains the home for the two **state machines** (booking lifecycle + job execution), which PRD §12 requires but the prompt does not give a package. |
| Prompt package list has no `booking-engine` | Kept it — a state-machine module needs an owner, and `job-state-machine.ts` is where NN #2 is enforced. |
| `BookingStatus` was defined in `booking-engine` | Moved the enum to `@sayyed/types` (`BOOKING_STATUSES`); `booking-engine` re-exports it and keeps only `ALLOWED_BOOKING_TRANSITIONS` + guards. Vocabulary lives in one package. |
| Zod entity coverage | Done for Phase 0/1: User, Vehicle, Address, Society, Zone, Hub, ServiceCatalogItem, AddOn, PriceRule, Booking, Job, ChecklistTemplate, ChecklistCompletion, PhotoAsset, AdditionalWorkRequest, Payment, Invoice. Deferred to Phase 2 (`it.todo`): Subscription*, WalletLedgerEntry, Rating, Inventory*, Shift/Attendance, Notification, PromoCode/Referral, SupportTicket/DamageClaim. |
| Stubs vs. "no feature code" | Every engine is a typed function that throws `"not implemented"` — the intended red state. The `it.todo(...)` list in each `*.test.ts` is the acceptance criteria to convert into failing tests (with sign-off) before implementing. |

---

## Current package layout

```
packages/
  ui/                 design tokens (JSON → CSS vars + Tailwind preset) + primitives
  types/              domain enums + Zod schemas for 17 PRD §18 entities
  db/                 Prisma schema mirroring the Zod entities + client singleton
  api/                tRPC appRouter (health, pricing, job) + Context + caller factory
  auth/               RBAC: 5 roles, manager zone-scoping, staff = admin-provisioned
  api-client/         typed client; /worker entry runs assertNoRawCustomerPhone  (NN #5)
  pricing-engine/     base × segment × add-ons × surcharge − discounts           (NN #3)
  slot-availability/  zone capacity, lead time, double-booking, peak-slot flag
  dispatch-engine/    nearest + skill + capacity match, Manager override wins
  booking-engine/     booking lifecycle machine + job execution machine (before-photo gate, NN #2)
  geo/                point-in-polygon, resolveZone, haversine (serviceability + geofenced arrival)
```

## Verify

```bash
pnpm install
pnpm typecheck && pnpm lint && pnpm test && pnpm build
```
