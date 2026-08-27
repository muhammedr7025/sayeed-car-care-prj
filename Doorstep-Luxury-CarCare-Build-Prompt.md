# Master Engineering Prompt — Doorstep Luxury Car Care (Bengaluru)
### Source: PRD v1.0 · Stack: Next.js Monorepo (4 Portals) · Methodology: TDD

> This prompt is derived directly from the PRD. Architecture, entities, and phase boundaries below match Sections 7, 8–12, 15, and 18 of the PRD exactly. **Native mobile (Flutter) is explicitly a non-goal for Phase 1 per Section 3** — see the optional Flutter addendum at the end if you want to override that sequencing.

---

## 0. Non-Negotiable Ground Rules (apply to every phase)

```
1. TDD is mandatory, not aspirational: for every feature, write a FAILING test first
   (unit → integration → e2e), get sign-off that the test correctly encodes the
   acceptance criteria, THEN implement, THEN refactor. No PR merges with implementation
   code that didn't start as a red test.

2. Before-photo capture is a hard product rule (PRD §13, §9.2) — the job-execution
   flow must be architected so it is IMPOSSIBLE to progress a job past "Arrived" without
   multi-angle before-photos. Write a test that asserts this is enforced server-side
   (not just hidden in the UI), since server-side enforcement is what protects the
   liability/trust guarantee.

3. Every price shown to a customer must be traceable to the Pricing Engine
   (base × segment × add-ons × surcharge − discounts) — no ad-hoc price calculation
   in any component. Write pricing engine unit tests BEFORE any UI consumes it.

4. Every portal is a separate Next.js app in the monorepo (Turborepo/Nx) — do not
   collapse them into one role-gated app, per PRD §7.3 rationale (bundle weight,
   offline-tolerance for Worker Portal, security posture differences).

5. Data masking for workers (PRD §13, §9.2) — workers must never receive raw
   customer phone numbers in any API response. Write a contract test on the
   Worker Portal API client that fails if a raw phone field is ever present.
```

---

## 1. Monorepo & Shared Packages Setup Prompt

```
Set up a Turborepo (or Nx) monorepo:

apps/
  customer-portal/     — Next.js, mobile-first responsive, public-facing
  worker-portal/       — Next.js PWA, mobile-only, offline-tolerant
  manager-portal/      — Next.js, desktop-first (tablet-responsive)
  admin-portal/        — Next.js, desktop-first

packages/
  ui/                  — shared component library (design-token driven, see §6)
  types/                — shared TypeScript types/Zod schemas (single source of truth
                          for Booking, Job, User, Vehicle, etc. per PRD §18 entities)
  api-client/           — typed tRPC client (or typed REST/GraphQL client) consumed
                          by all 4 apps
  auth/                 — RBAC utilities: role = customer|worker|manager|admin|super_admin,
                          zone/hub scoping for manager tokens
  pricing-engine/        — pure, framework-agnostic pricing calculation module
  slot-availability/     — pure module for booking-engine slot/capacity logic
  dispatch-engine/       — worker-assignment algorithm (zone/capacity/route match)

Backend: tRPC routers (or typed REST) backed by PostgreSQL + Prisma. Real-time via
Pusher/Ably/Supabase Realtime for live worker tracking + dispatch status.
Media: S3-compatible storage (Cloudflare R2 / AWS S3), signed uploads from Worker Portal.
Payments: Razorpay (UPI/cards/netbanking/wallets/subscriptions).
Notifications: WhatsApp Business API (primary) + SMS fallback + web push + email.
Background jobs: BullMQ + Redis (Upstash) — dispatch matching, reminders, subscription
renewals, invoice generation.
Auth: NextAuth.js/Auth.js or Clerk, phone-OTP primary + Google/Apple social login for
Customer Portal; admin-provisioned (not self-signup) accounts for Worker/Manager/Admin.
Observability: Sentry (errors) + PostHog/Mixpanel (product analytics, esp. Admin Portal).

Testing infrastructure (set up BEFORE any feature work):
  - Vitest + React Testing Library — unit/component tests, all 4 apps
  - Playwright — e2e, per-app test suites
  - MSW — API mocking for frontend tests
  - Prisma test database (dockerized Postgres) + transaction-rollback test isolation
  - Contract tests on packages/api-client to catch role-based data-leakage
    (e.g., worker-portal client must fail a snapshot test if raw phone appears)
  - GitHub Actions: lint + typecheck + full test suite gating every PR; each app's
    e2e suite runs against a preview deployment

Deliverable: green CI on an empty-but-scaffolded monorepo, README + CONTRIBUTING.md
documenting the TDD loop above, and a docker-compose for local Postgres + Redis.
```

---

## 2. Design System Prompt (Shared `packages/ui`)

```
Build a token-driven design system serving all 4 portals with genuinely different
density needs (Customer = conversion-optimized/premium; Worker = large-touch-target/
outdoor-legible; Manager/Admin = data-dense):

- Define design tokens (color, spacing, radius, shadow, typography, motion) as CSS
  variables — "Apple Store for car detailing" visual identity (PRD §3): premium,
  restrained, dark/matte or light/premium-metal palette options, confident typography.
- Tailwind CSS theme extended from tokens; components consume tokens only, never
  hardcoded values, so Admin can reskin without touching component code.
- Build with Storybook: every shared component gets a story + a Vitest/RTL test
  BEFORE it's wired into a real portal.
- Worker Portal variant: larger tap targets, higher contrast, minimal-copy labels
  (glove/wet-hand/outdoor-use per PRD §9), tested for legibility under simulated
  bright-light conditions if a visual regression tool is available.
- WCAG AA baseline enforced via automated axe-core tests on Customer Portal components
  (PRD §13 accessibility requirement).
- English + Kannada + Hindi string externalization from day one for Worker Portal
  (i18next or next-intl) — write a test that fails CI if any hardcoded English string
  ships in a worker-portal component outside the i18n layer.
```

---

## 3. Phase-Wise Development (mapped to PRD §15 roadmap)

---

### **PHASE 0 — Foundation (PRD Weeks 1–6)**
**Goal:** Backend skeleton, RBAC, pricing/booking engine cores, design system live.

```
TDD sequence:

1. packages/types — write Zod schema tests for all PRD §18 entities first:
   User, Vehicle, Address/Society, Zone/Hub, ServiceCatalogItem, AddOn, PriceRule,
   Booking, Job, ChecklistTemplate, ChecklistCompletion, PhotoAsset,
   AdditionalWorkRequest, Payment, Invoice, SubscriptionPlan, SubscriptionInstance,
   WalletLedgerEntry, Rating/Review, InventoryItem, InventoryUsageLog,
   Shift/Attendance, Notification, Society/RWAPartnership, PromoCode/Referral,
   SupportTicket/DamageClaim.
   → Then write the Prisma schema + migration to satisfy those types.

2. packages/auth (RBAC) — failing tests first for:
   - Role assignment (customer/worker/manager/admin/super_admin)
   - Zone-scoping on manager tokens (a manager JWT must carry hub/zone claims and
     API calls must reject cross-zone data access)
   - Admin-provisioned account creation for worker/manager (no public signup route
     exists for these roles — test that the endpoint 404s/403s for public callers)
   Implement until green.

3. packages/pricing-engine — this is a pure function module, ideal for TDD:
   - Failing tests: base price by vehicle segment (hatchback/sedan/SUV/luxury) ×
     service tier; add-on summation; zone surcharge application; peak-slot surcharge;
     promo/discount application; final total = base + addons + surcharge − discounts
   - Edge cases to test: stacking multiple discounts, promo code expiry, negative-price
     guard, surcharge transparency (surcharge must always be a separately-itemized
     line, never folded silently into base — test the output shape enforces this)
   Implement until green.

4. packages/slot-availability — failing tests for:
   - Zone worker-capacity check against requested date/time
   - Blackout/high-demand slot flagging (feeds pricing engine's peak surcharge)
   - Double-booking prevention at the data layer (not just UI)
   Implement until green.

5. Design system (Section 2 above) — build core primitives (Button, Card, Input,
   StatusStepper, PhotoUploadTile, DataTable) with stories + tests before Phase 1
   consumes them.

Acceptance criteria: All shared engines have passing unit test suites with meaningful
coverage of business rules (not just happy path); RBAC blocks cross-role access in
integration tests; design system Storybook is browsable with at least the primitives
listed above.
```

---

### **PHASE 1 — MVP Launch (PRD Weeks 6–14)**
**Goal:** Pilot-ready in 2–3 gated communities. Per PRD §15: Customer account/booking/
payment/tracking-stepper/invoice; Worker login/queue/photos/checklist/completion;
Manager manual dispatch/zone dashboard/QC photo review; Admin catalog/pricing/zone
setup/basic revenue dashboard.

#### 1A — Customer Portal (PRD §8)

```
Build in this TDD order, one integration test file per PRD sub-section:

§8.1 Onboarding & Account
  - Failing tests: phone-OTP signup/login, optional Google/Apple social login,
    profile creation, multi-vehicle garage CRUD (make/model/variant, plate,
    photos, fuel type — flag EV vehicles per PRD §8.1 for future EV add-on gating)
  - Implement, then e2e: "new customer signs up and adds first vehicle"

§8.2 Location & Serviceability
  - Failing tests: Google Places autocomplete integration (mocked in tests),
    geofence check against active zones, "notify me" waitlist capture for
    unserviceable addresses, society/gated-community selector with
    tower/flat/parking/gate-contact fields
  - Implement, then e2e covering both serviceable and unserviceable address paths

§8.3 Service Catalog & Booking
  - Failing tests: catalog browsing filtered by tier (Express/Premium/Interior
    Detailing/Full Detailing/Ceramic Coating/PPF lead-gen/Maintenance Plans),
    add-on selection, slot picker consuming packages/slot-availability, price
    breakdown consuming packages/pricing-engine (assert UI never computes price
    itself — it only renders the engine's output), promo code entry/validation
  - Implement, then e2e: full booking flow from catalog to confirmed booking

§8.4 Payments
  - Failing tests: Razorpay checkout integration (test-mode), pay-now vs.
    pay-after-service toggle (admin-configurable — test both paths), saved/
    tokenized payment methods, wallet balance application at checkout
  - Implement, then e2e including a simulated payment failure + retry

§8.6 Live Tracking & Service Execution (basic stepper for MVP — PRD says "no
live map yet" in Phase 1)
  - Failing tests: status stepper renders correct state for each booking status
    (Assigned → En Route → Arrived → In Progress → Additional Work → Completed),
    before-photo set becomes visible to customer in real time once uploaded
  - Implement, then e2e simulating a backend status-change event updating the UI

§8.7 On-Site Additional Work Approval
  - Failing tests: additional-work-request notification renders with photo
    evidence + price quote, approve/decline actions correctly gate job
    continuation server-side, auto-decline-on-timeout logic (configurable)
  - Implement, then e2e for both approve and decline/timeout paths

§8.8 Payment Completion, Tipping, Invoicing
  - Failing tests: balance/upsell payment capture, tip selection (preset +
    custom), GST-compliant invoice PDF generation with correct tax line items
  - Implement, then e2e verifying invoice PDF is downloadable and emailed

§8.9 Service History
  - Failing tests: per-vehicle timeline aggregation query, "next service due"
    reminder logic
  - Implement

§8.10/8.11 Ratings & Notifications (MVP subset)
  - Failing tests: post-service rating submission, booking-confirmation and
    completion notification triggers (WhatsApp/email — SMS/push can stub in
    Phase 1 if not fully wired, but write the trigger tests regardless so
    Phase 2 wiring is drop-in)
```

#### 1B — Worker Portal (PRD §9)

```
§9.1 Login & Shift Management
  - Failing tests: admin-provisioned phone-OTP login (assert no public signup
    route), geofenced shift check-in/out with selfie capture, job queue fetch
    for today

§9.2 Job Execution Flow — the trust-critical section, test thoroughly:
  - Failing tests: job card renders MASKED customer contact (contract test
    against packages/api-client, per Ground Rule 5), map deep-link generation,
    Start Navigation → Arrived (geofence-confirmed) → Start Job state
    transitions ARE SERVER-ENFORCED IN ORDER (cannot skip to Start Job without
    Arrived confirmation — write this as a negative test: assert the API
    rejects an out-of-order transition)
  - Mandatory before-photo capture: write a test asserting the checklist/job
    cannot progress without multi-angle photos present server-side (not just a
    disabled button client-side — an attacker/bug bypassing the UI must still
    be blocked by the API)
  - Digital checklist per service type: failing tests for checklist template
    fetch + completion persistence + partial-completion guard
  - Implement all of the above, then integration_test-equivalent e2e (Playwright)
    covering full job execution as a worker persona

§9.3 Upsell / Additional Work Requests
  - Failing tests: pre-approved upsell catalog selection with price bands,
    custom-quote-above-threshold requiring Manager approval (test the threshold
    branch explicitly), photo evidence attachment, job pause/continue tied to
    customer approval status from §8.7
  - Implement, then e2e

§9.4 Completion & Handover
  - Failing tests: mandatory after-photo capture mirrored to before-photo angles
    (server-enforced, same pattern as before-photos), customer sign-off
    (signature OR OTP confirmation if customer absent), payment-link/QR
    generation trigger for pay-after-service jobs, auto-submission triggering
    downstream notification + invoice generation
  - Implement, then e2e

§9.5 Inventory (MVP-light)
  - Failing tests: consumable usage logging per job
  - Implement

§9.7 Offline Resilience — critical for Worker Portal per PRD §7.3/§13
  - Failing tests: job data/checklist caches locally (service worker), actions
    taken offline queue and replay on reconnect, photo uploads specifically
    retry-safe (idempotent — a retried upload must not create duplicate
    PhotoAssets)
  - Implement with a service worker test harness (Playwright can simulate
    offline via network throttling/`context.setOffline`)
```

#### 1C — Manager Portal (PRD §10, MVP subset)

```
§10.1 Dashboard — failing tests for zone-overview aggregation query
  (today's bookings, jobs in progress, completed vs pending, SLA breaches)
§10.2 Dispatch — failing tests for MANUAL job assignment/reassignment
  (auto-dispatch algorithm itself can be Phase 1-stubbed or basic; PRD explicitly
  scopes Phase 1 dispatch as "manual assignment"), cancellation/no-show reassignment
  triggering refund flow
§10.4 Quality Control — failing tests for flagged-job photo/checklist review queue,
  coaching-note attachment to worker profile
Implement each, then e2e: "manager reassigns a job and reviews a flagged job's photos"
```

#### 1D — Admin Portal (PRD §11, MVP subset)

```
§11.1 Catalog & Pricing CRUD — failing tests for service tier/add-on/price-matrix
  CRUD, feeding directly into packages/pricing-engine (assert admin changes are
  immediately reflected in a pricing-engine calculation test — no caching bug
  where old prices persist)
§11.2 Zone/Hub setup — failing tests for geofenced zone creation, manager-to-hub
  assignment
§11.7 Basic revenue dashboard — failing tests for revenue aggregation query
  (by zone, service type)
Implement each, then e2e covering catalog edit → customer-facing price change
```

**Phase 1 Acceptance Criteria (from PRD §15):**
A customer can complete a full booking + payment on Customer Portal; a worker can
execute a complete job (arrival → before-photos → checklist → after-photos →
completion) on Worker Portal, fully blocked from skipping mandatory steps; a manager
can manually dispatch and review QC; an admin can edit catalog/pricing and see it
reflected live; the whole flow is demonstrable in 2–3 pilot gated communities.
```

---

### **PHASE 2 — Scale & Retention (PRD Months 4–6)**
**Goal:** Live GPS tracking, WhatsApp suite, subscriptions, referrals, wallet, route
optimization, staff analytics, inventory tracking, marketing tools, payroll integration.
Expand to 5–8 zones.

```
1. Live GPS Tracking (PRD §8.6 full version)
   - Failing tests: real-time location channel (Pusher/Ably) delivers worker
     position updates to subscribed customer sessions, ETA recalculation on
     location update, map component renders live position
   - Implement, then e2e with a mocked real-time event stream

2. WhatsApp Notification Suite (PRD §8.11 full version)
   - Failing tests: every trigger listed in §8.11 (confirmation, T-1 day/T-1 hour
     reminders, en route, arrival, additional-work approval, completion, invoice,
     subscription renewal, win-back) fires exactly once per triggering event —
     write idempotency tests since duplicate WhatsApp messages are a real risk
     with retry-prone webhook/queue systems
   - Implement against WhatsApp Business API (sandbox in tests)

3. Subscription Engine (PRD §8.5, §12)
   - Failing tests: plan creation/lifecycle, Razorpay Subscriptions/UPI Autopay
     mandate setup, pause (not just cancel — PRD §16 risk mitigation explicitly
     calls this out), upgrade, cancel, usage/credit-remaining calculation,
     auto-renewal billing cycle
   - Implement, then e2e for subscribe → use credit → pause → resume

4. Wallet System
   - Failing tests: ledger entry creation for referral credit/cancellation
     credit/subscription top-up, balance calculation from ledger (never a
     mutable balance field — test that balance is always derived, to prevent
     drift bugs), wallet application at checkout
   - Implement

5. Referral Program
   - Failing tests: code generation, redemption crediting both parties, fraud
     guard (self-referral rejection test)
   - Implement

6. Manager: Route Optimization & Staff Performance Analytics (PRD §10.2/10.3)
   - Failing tests: geographic clustering algorithm for daily job assignment,
     performance metric aggregation (jobs completed, avg rating, punctuality,
     upsell conversion)
   - Implement

7. Manager/Admin: Inventory Tracking (PRD §10.5/§12 Inventory Engine)
   - Failing tests: consumable stock decrement on usage log, restock-alert
     threshold trigger, usage-vs-job-count anomaly flagging (pilferage/wastage
     signal)
   - Implement

8. Admin: Marketing Campaign Tools & Cohort Analytics (PRD §11.5)
   - Failing tests: segment builder query logic (by zone/vehicle type/churn
     risk/subscription status), campaign send trigger, cohort retention curve
     calculation
   - Implement

Phase 2 acceptance criteria: subscriptions and wallet are fully functional revenue
paths; WhatsApp is the primary notification channel and verified duplicate-free;
managers have route optimization and performance visibility across 5–8 zones.
```

---

### **PHASE 3 — Optimization & Expansion Readiness (PRD Months 6–9)**

```
1. Demand Forecasting for capacity planning — failing tests for the forecasting
   input/output contract (even if the model itself is a simple moving-average
   to start; the test locks the interface for later model swaps)
2. Dynamic Pricing Refinement — extend packages/pricing-engine tests for
   demand-responsive surcharge tuning; regression-test that existing pricing
   rules from Phase 0 still pass unchanged
3. Damage-Claim / Insurance Workflow (PRD §11.8, §16 risk mitigation)
   - Failing tests: claim creation linked to before/after PhotoAssets, evidence
     review workflow states, resolution/compensation approval with audit log
     entry (PRD §11.6 mandates audit logging for sensitive actions)
   - Implement, then e2e for a full claim lifecycle
4. NPS Program — failing tests for survey trigger timing, score aggregation
5. PWA installability polish — Lighthouse CI budget tests (PRD §13: Customer
   Portal interactive <2.5s on 4G) as a CI gate, not just a manual check
6. Native app ROI evaluation — see Flutter addendum below; PRD explicitly frames
   this as a Phase 3 evaluation, not a build commitment
7. Multi-city playbook — not a code deliverable; ensure zone/society onboarding
   in Admin Portal (§11.2) is genuinely config-driven (test that a new city's
   zone can be created without a code deploy)
```

---

## 4. Non-Functional Requirements as Test Gates (PRD §13)

```
Bake these into CI as hard gates, not aspirational docs:

- Performance: Playwright + Lighthouse CI assertion that Customer Portal booking
  flow is interactive in <2.5s on simulated 4G throttling.
- Availability: synthetic uptime monitoring on booking/payment paths (post-launch,
  not a unit test, but document the 99.9% target with alerting thresholds).
- Security/Privacy: automated test verifying PII fields are encrypted at rest
  (schema-level check), and the worker-facing API contract test from Ground Rule 5.
  DPDP Act compliance — data retention policy should be enforced by a scheduled
  job with a test verifying old PII is purged per policy.
- Payments: PCI-DSS via Razorpay means no raw card data test should ever appear
  in your codebase — add a CI grep/lint rule that fails the build if card-number-
  shaped strings appear in source (defense in depth).
- Financial: GST invoice line-item calculation has explicit unit tests per tax
  category.
- Accessibility: axe-core automated pass on Customer Portal, WCAG AA threshold,
  as a CI gate.
- Scalability: pricing-engine and dispatch-engine are pure/stateless modules by
  construction (per Phase 0 design) — write a test asserting no module-level
  mutable state exists (this is what keeps them horizontally scalable later).
- Localization: CI test failing the build if a hardcoded English string ships in
  worker-portal outside the i18n layer (Ground Rule / Section 2 above).
```

---

## 5. Shared Core Engines Reference (PRD §12) — Build/Test Ownership Map

| Module | Primary TDD Owner Phase | Consumed By |
|---|---|---|
| Booking Engine | Phase 0 (core) / Phase 1 (full flow) | Customer, Manager |
| Pricing Engine | Phase 0 | Customer, Admin |
| Dispatch Engine | Phase 0 (skeleton) / Phase 1 (manual) / Phase 2 (auto+route) | Manager, Worker |
| Payments Engine | Phase 1 | Customer, Worker, Admin |
| Notification Engine | Phase 1 (basic) / Phase 2 (full WhatsApp suite) | All portals |
| Media/Photo Engine | Phase 1 | Worker, Customer, Manager |
| Service History/CRM | Phase 1 | Customer, Admin |
| Subscription Engine | Phase 2 | Customer, Admin |
| QC/Checklist Engine | Phase 1 | Worker, Manager, Admin |
| Inventory Engine | Phase 1 (basic) / Phase 2 (full) | Worker, Manager, Admin |
| RBAC/Identity | Phase 0 | All portals |

---

## 6. Open Items to Resolve Before Sprint Planning (from PRD §17)

Do not let engineering silently assume answers to these — they materially change
schema/flow design:

1. Owned-staff only vs. hybrid model confirmed?
2. Pay-before vs. pay-after default?
3. EV-specific care protocols in Phase 1 or deferred to Phase 2?
4. Pilot society list — already secured, or is Phase 0 partly a BD motion?
5. Insurance partner identified, or Admin Portal needs manual-claims-only for Phase 1?
6. Native app investment threshold (booking volume) — directly informs whether
   Phase 3's "evaluate native app ROI" becomes a real Flutter build (see below).

---

## 7. Addendum — Optional Flutter Track (Only If Overriding PRD §3/§7.3 Sequencing)

> The PRD is explicit that native apps are **out of scope for Phase 1** and treats
> native evaluation as a **Phase 3, ROI-gated decision** — largely because the
> Worker Portal's offline-tolerant PWA approach was a deliberate architectural
> choice (§7.3), not a placeholder. Building Flutter in parallel from day one adds
> real cost: two codebases to keep in TDD lockstep, duplicated business logic
> unless carefully extracted, and a design system that must serve three paradigms
> instead of one.
>
> If you still want Flutter now (e.g., to de-risk it early, or because a specific
> stakeholder requires it), the cleanest approach given this PRD is:

```
Scope Flutter ONLY to the Worker Portal first (highest native-value target: camera-
heavy, offline-heavy, benefits most from native APIs), not Customer Portal, and only
after Phase 1 Worker Portal (Next.js PWA) is feature-complete and tested — so the
Flutter build has a working, tested reference implementation to port against rather
than inventing business logic in parallel.

1. Extract ALL business logic already covered by packages/pricing-engine,
   packages/slot-availability, packages/dispatch-engine into a transport-agnostic
   API contract (OpenAPI spec generated from the tRPC routers, or a parallel typed
   REST layer) — Flutter cannot consume tRPC directly, so this contract becomes the
   single source of truth for BOTH the Next.js apps and Flutter.

2. Flutter app structure:
   apps/worker_app_flutter/
     - Riverpod for state management (best testability fit)
     - Dio + Retrofit generated from the OpenAPI contract above
     - flutter_test for widget tests, integration_test for e2e

3. TDD port sequence — mirror the Phase 1 Worker Portal test list (§9.1–§9.7 above)
   exactly, writing Flutter widget/integration tests against the SAME acceptance
   criteria already validated in the Next.js PWA version:
   - Failing widget test → implement → refactor, one PRD sub-section at a time
   - Re-verify the two hard server-side enforcement rules (in-order job-state
     transitions, mandatory before/after photos) via integration_test hitting the
     REAL backend test environment — these are backend-enforced already from Phase 1,
     so the Flutter tests should assert the API rejects bypass attempts, not
     re-implement the enforcement client-side

4. Design system parity: derive Flutter ThemeData from the SAME design tokens
   (packages/ui tokens) used by Tailwind — write a golden-test suite that flags
   visual drift between the Next.js Worker PWA and Flutter Worker app for shared
   components (buttons, status stepper, photo capture tile).

5. Only after Worker Portal Flutter is stable should Customer Portal Flutter be
   considered, following the same "port against a working, tested reference"
   principle — and only per PRD §17 Q6's volume threshold being met.
```

---

## 8. How to Use This Prompt

Hand each numbered phase section to your engineering team or coding agent in order.
Do not begin the next phase until the current phase's acceptance criteria are
demonstrably met and its test suite is green in CI. Sections 4–6 apply continuously
across all phases, not as a one-time checklist.
