# Product Requirements Document
## Project: Luxury Doorstep Car Care Platform — Bengaluru

| Field | Detail |
|---|---|
| Document Owner | Product Management |
| Version | v1.0 (Draft for Build) |
| Status | Ready for Engineering Scoping |
| Market | Bengaluru, India (Phase 1) |
| Platforms | Web (Next.js) — Customer, Admin, Manager, Worker portals |
| Prepared for | Founding team / Engineering |

---

## 1. Executive Summary

We are building a technology-led, premium doorstep car wash and detailing service for Bengaluru. Unlike commodity car-wash apps (UrbanClap-style aggregators or informal local washers), this product is positioned as **automotive concierge care** — reliable, professional, photographically verifiable, and subscription-friendly — targeted at owners of premium/luxury vehicles in gated communities, tech-park adjacent residential belts, and high-income micro-markets (Koramangala, Indiranagar, Whitefield, Sarjapur Road, HSR Layout, Hebbal, JP Nagar).

The system is a **four-sided platform**:

1. **Customer Portal** — booking, tracking, payments, history, subscriptions.
2. **Worker Portal** (Service Professional / "Detailer" app) — job execution, navigation, photo capture, upsell, payment collection.
3. **Manager Portal** — territory/hub operations, dispatch, scheduling, quality control, staff performance.
4. **Admin Portal** — company-wide control: pricing, catalog, finance, HR, marketing, analytics, compliance.

The four portals share a common backend (services, DB, payments, notifications) but are built as **separate Next.js applications** (or a single Next.js monorepo with route-grouped apps) with role-based access, since the workflows, devices, and network conditions for each persona differ significantly (customer = desktop/mobile web; worker = mobile-only, outdoor, low bandwidth; manager/admin = desktop-first, data-dense).

---

## 2. Problem Statement & Market Opportunity

**Customer pain points today:**
- Unreliable, unbranded local car washers — no accountability, inconsistent quality, water wastage, scratches/damage with no recourse.
- No transparent pricing — haggling, "extra" charges sprung on the spot.
- No proof of work — customer often isn't home; no way to verify what was actually done.
- No service history — can't track wax/ceramic coating cycles, interior deep-cleans, etc.
- Booking friction — phone calls, WhatsApp, no real scheduling or reminders.

**Why now / why Bengaluru:**
- High density of premium/luxury vehicle ownership in gated communities and tech-corridor residential clusters.
- High dual-income households with low time availability but high willingness to pay for convenience and trust.
- Water scarcity + RWA restrictions on car washing at home create demand for waterless/low-water professional services with proper equipment (this can also be a sustainability/marketing angle: "90% less water than a bucket wash").
- Gated communities are a natural distribution unit — one security-gate tie-up can unlock 200–2,000 potential customers.

**Opportunity:** Build the trusted, tech-enabled, subscription-based layer that local detailing lacks — similar in spirit to how organized players disrupted home cleaning/salon-at-home categories.

---

## 3. Product Vision & Goals

**Vision:** Become Bengaluru's most trusted premium doorstep vehicle care brand — the "Apple Store experience" for car detailing — before expanding to other metros.

**Phase 1 Goals (0–6 months post-launch):**
- Launch in 5–8 priority micro-markets (gated communities + tech corridors).
- Achieve reliable two-sided marketplace ops: on-time arrival ≥ 95%, job completion photo-proof compliance 100%.
- Convert first-time bookers to monthly subscribers at ≥ 25% rate.
- Build the four-portal platform as a durable operating system for the business, not a one-off booking app.

**Non-goals (explicitly out of scope for Phase 1):**
- Multi-city launch.
- Mechanical repair / non-cosmetic services (engine work, tyres, etc.) — cosmetic & care only.
- Consumer marketplace for third-party detailers (this is an owned-fleet/owned-staff operator model, not an aggregator, to protect quality and brand — see Section 6 assumptions).
- Native iOS/Android apps (Phase 1 is responsive web/PWA on Next.js; native apps are a Phase 2+ consideration once volume justifies app-store distribution cost).

---

## 4. Target Users & Personas

### 4.1 Customer — "Premium Owner Priya / Arjun"
- Age 30–55, owns 1–3 vehicles (sedan/SUV/luxury import), lives in a gated apartment or independent villa community, works in IT/business/consulting, values time over money, active on WhatsApp and Instagram, expects Swiggy/Uber-level UX polish.

### 4.2 Service Professional — "Worker/Detailer"
- Trained staff (company-employed, not gig-aggregated in Phase 1 for quality control), equipped with company kit (waterless wash chemicals, vacuum, microfiber, portable power), navigates via app, follows a checklist, uploads before/after photos, handles on-site upsell within pre-approved bounds.

### 4.3 Manager — "Hub/Territory Manager"
- Owns a cluster of gated communities/zones. Responsible for daily dispatch, staff shift planning, quality audits, escalation handling, local inventory (chemicals, consumables), and performance of 8–15 workers.

### 4.4 Admin — "Founder / Ops Head / Central Team"
- Owns pricing, service catalog, city-wide expansion, finance/reconciliation, marketing campaigns, RWA/society partnerships, compliance (GST, labour, insurance), and platform-wide analytics.

---

## 5. Core Customer Journey (Reference Flow)

1. Open app/website → 2. Add vehicle (make/model/variant, plate, photos) → 3. Select location (society/address, geofenced to serviceable zones) → 4. Choose service (wash tiers, detailing packages, add-ons) → 5. Select date/time slot → 6. See exact price (auto-calculated, no surprises) → 7. Book & pay (or pay-after-service, configurable) → 8. Track assigned professional (live status, ETA) → 9. Receive before photos → 10. Service executed against digital checklist → 11. Receive after photos + condition report → 12. Approve/decline any on-site additional work request (with price shown before approval) → 13. Final payment/tip settlement → 14. Digital invoice + service report auto-saved to vehicle history → 15. Prompt to schedule next service / subscribe.

This flow is the backbone for the Customer Portal functional requirements below.

---

## 6. Business Model Assumptions (to validate with founders)

- **Operating model:** Owned-staff model (not gig marketplace) for Phase 1 — critical for quality, insurance, and brand trust with luxury vehicle owners. Platform should still be architected so a "certified partner" marketplace model could be layered in later (worker entity type is extensible).
- **Coverage model:** Zone/hub-based — each Manager owns a cluster of societies; workers are assigned to zones with home-base kit restocking.
- **Pricing model:** Fixed, transparent pricing by vehicle segment (hatchback/sedan/SUV/luxury) × service tier, with dynamic surcharges only for distance-outside-zone or off-peak-demand (configurable by Admin, always shown to customer before booking).
- **Payment model:** Prepaid-at-booking as default (reduces no-shows/non-payment risk), with wallet/subscription credits as alternative; on-site upsell paid via app instantly (Razorpay/UPI).

---

## 7. Platform Architecture Overview

### 7.1 High-Level Structure

A shared backend/services layer powers four distinct Next.js frontends:

```
                         ┌─────────────────────────────┐
                         │        Shared Backend         │
                         │  (API layer, DB, Auth, Jobs)  │
                         └───────────────┬───────────────┘
        ┌───────────────┬────────────────┼────────────────┬───────────────┐
        │                │                │                │
 ┌──────▼──────┐  ┌──────▼──────┐  ┌──────▼──────┐  ┌──────▼──────┐
 │  Customer   │  │   Worker    │  │  Manager    │  │   Admin     │
 │   Portal    │  │   Portal    │  │   Portal    │  │   Portal    │
 │ (Next.js,   │  │ (Next.js    │  │ (Next.js,   │  │ (Next.js,   │
 │ mobile-first│  │ PWA, mobile │  │ desktop-    │  │ desktop-    │
 │ responsive) │  │ -only)      │  │ first)      │  │ first)      │
 └─────────────┘  └─────────────┘  └─────────────┘  └─────────────┘
```

### 7.2 Recommended Technical Approach

- **Monorepo (Turborepo/Nx) with 4 Next.js apps** sharing a common `packages/` layer: UI component library, TypeScript types/schemas, API client (tRPC or typed REST/GraphQL client), auth utilities, business-logic utilities (pricing engine, slot-availability engine).
- Each app deployed independently (Vercel or self-hosted), allowing independent release cadence — e.g., Worker Portal can ship urgent fixes without redeploying Customer Portal.
- **Auth:** single identity provider (e.g., NextAuth/Auth.js or Clerk) with role-based access control (RBAC) — `customer`, `worker`, `manager`, `admin`, `super_admin` roles; JWT/session includes role + zone/hub scoping for managers.
- **API layer:** tRPC (if all-TypeScript, fastest DX) or a typed REST/GraphQL gateway — single source of truth consumed by all four apps.
- **Database:** PostgreSQL (via Prisma ORM) — relational integrity matters here (bookings, payments, vehicle history, staff shifts).
- **Real-time:** WebSockets or a managed real-time service (Pusher/Ably/Supabase Realtime) for live worker tracking, dispatch status, and notification pushes.
- **Media storage:** S3-compatible object storage (AWS S3 / Cloudflare R2) for before/after photos, signed uploads from Worker Portal.
- **Payments:** Razorpay (India-first, supports UPI/cards/wallets/subscriptions/route-based split payments if needed for worker payouts).
- **Maps/Geolocation:** Google Maps Platform (geocoding, distance matrix for zone/ETA, live location) — budget for API costs at scale.
- **Notifications:** WhatsApp Business API (critical for India — booking confirmations, reminders, tracking links) + SMS fallback + push (web push/PWA) + email (transactional, invoices).
- **Background jobs/queues:** for dispatch matching, reminders, subscription renewals, invoice generation (e.g., BullMQ + Redis, or a managed queue).
- **Hosting/Infra:** Vercel for frontend apps; managed Postgres (Supabase/RDS/Neon); Redis (Upstash) for caching/queues/sessions.
- **Observability:** Sentry (errors), PostHog/Mixpanel (product analytics — especially important for Admin Portal dashboards), structured logging.

### 7.3 Why 4 Separate Apps vs. One App with Role-Gated Routes

Recommendation: **four separate Next.js apps in one monorepo**, not one app with conditional rendering, because:
- Worker Portal must be extremely lightweight/offline-tolerant (technicians in basements/parking lots with poor signal) — cannot carry Admin's dashboard bundle weight.
- Manager/Admin portals are data-dense (tables, charts) — different component needs than Customer's conversion-optimized booking flow.
- Independent deployment reduces blast radius of releases and allows different teams/velocity per portal later.
- Security posture differs — Customer Portal is public-facing (needs hardening against scraping/abuse); internal portals (Manager/Admin) can sit behind stricter access (VPN/IP allowlist optional, mandatory 2FA).

---

## 8. Functional Requirements — Customer Portal

### 8.1 Onboarding & Account
- Sign up/login via mobile OTP (primary, India-standard) + optional Google/Apple social login.
- Profile: name, phone, email (optional), default address(es).
- Multi-vehicle garage: add vehicle by make/model/variant (searchable dropdown + VIN/plate optional), vehicle photos, fuel type (relevant for EV-specific care add-ons later), current condition notes.

### 8.2 Location & Serviceability
- Address entry via Google Places autocomplete, pinned map location.
- Geofence check against active service zones; if unserviceable, capture "notify me when live" lead + waitlist.
- Society/gated-community selector (pre-mapped societies get streamlined flow — tower/flat number, parking slot, gate contact).

### 8.3 Service Catalog & Booking
- Service catalog browsing: categorized by tier (Express Wash, Premium Wash, Interior Detailing, Full Detailing, Ceramic Coating, Paint Protection Film info/lead-gen, Periodic Maintenance Wash Plans).
- Each service shows: duration, inclusions checklist, before/after sample photos, price (auto-computed by vehicle segment).
- Add-ons selection (engine bay clean, headlight restoration, odor treatment, pet-hair removal, etc.).
- Real-time slot availability engine (based on zone worker capacity) — date + time-slot picker; blackout/high-demand slot surcharge shown transparently.
- Transparent price breakdown before payment (base + add-ons + surcharge − discounts = total), no hidden fees.
- Promo code / referral code entry.

### 8.4 Payments
- Razorpay checkout: UPI, cards, netbanking, wallets.
- Option: pay-now (full prepay) or pay-after-service (if enabled for trusted/repeat customers) — configurable by Admin.
- Saved payment methods (tokenized) for fast repeat checkout.
- Wallet system: credits from referrals, cancellations, subscription top-ups.

### 8.5 Subscriptions / Membership Plans
- Monthly/quarterly plans (e.g., "4 washes/month," "Ceramic maintenance quarterly") with locked pricing and priority scheduling.
- Auto-renewal via Razorpay Subscriptions/UPI Autopay mandate.
- Plan management: pause, upgrade, cancel, view usage/credits remaining.

### 8.6 Live Tracking & Service Execution
- Pre-arrival: assigned worker profile (photo, name, rating), live ETA, map tracking (similar to food-delivery tracking UX).
- Arrival check-in notification.
- Before-service photo set uploaded by worker, visible to customer in real time.
- Live status stepper: Assigned → En Route → Arrived → In Progress → Additional Work (if any) → Completed.
- After-service photo set + digital condition/service report (checklist of what was done, any pre-existing damage noted for liability protection — critical for luxury vehicles).

### 8.7 On-Site Additional Work Approval
- Worker can raise an "additional work request" (e.g., heavier stain removal, extra time) with photo evidence and price quote.
- Push notification to customer for real-time approve/decline; job proceeds only after approval (or auto-declines after timeout, configurable).

### 8.8 Payment Completion, Tipping, Invoicing
- Final payment capture (balance/upsell amount) or confirmation if fully prepaid.
- Optional tip (preset amounts + custom).
- Auto-generated GST-compliant invoice (PDF, emailed + in-app).
- Digital service report saved permanently to that vehicle's history.

### 8.9 Service History & Vehicle Health
- Per-vehicle timeline of all services, photos, invoices, notes (e.g., "next ceramic top-up due in 90 days").
- Reminders/nudges for next recommended service based on service type cadence.

### 8.10 Ratings, Feedback & Support
- Post-service rating (worker + overall experience), tags (e.g., "punctual," "thorough," "polite"), free-text feedback.
- In-app support: chat/WhatsApp deep link, complaint/redo-service flow, refund request flow.
- Referral program (share code, both parties get credit).

### 8.11 Notifications
- Booking confirmation, reminder (T-1 day, T-1 hour), worker en route, arrival, additional-work approval, completion, invoice, subscription renewal, win-back campaigns — via WhatsApp (primary), push, SMS fallback, email.

---

## 9. Functional Requirements — Worker Portal ("Detailer App")

Design principle: **mobile-only, offline-tolerant, minimal taps, large touch targets** (used with gloves/wet hands, outdoors, variable network).

### 9.1 Login & Shift Management
- Phone OTP login (company-provisioned accounts, admin-created not self-signup).
- Daily shift check-in/check-out (geofenced, timestamp + selfie for attendance verification).
- View today's job queue (assigned by Manager/auto-dispatch), sequenced by route optimization.

### 9.2 Job Execution Flow
- Job card: customer name (masked/partial per privacy policy), vehicle details, address + map navigation deep-link (Google Maps), service checklist, special instructions (e.g., "call security gate," "vehicle in basement B2").
- "Start Navigation" → "Arrived" (geofenced confirmation) → "Start Job."
- Mandatory before-photo capture (multi-angle guided: front, rear, sides, interior, existing damage) before job can proceed — enforced via UI, not skippable.
- Digital checklist per service type (tick off each step — exterior wash, tyre dressing, interior vacuum, dashboard clean, etc.) — ensures SOP compliance and gives data for QC.
- Timer/duration tracking per job (feeds into future pricing/scheduling optimization).

### 9.3 Upsell / Additional Work Requests
- In-flow "Request Additional Work" — select from pre-approved upsell catalog (with pre-set price ranges set by Admin) or custom quote (requires Manager approval above a threshold), attach photo evidence, send to customer for approval; job pauses/continues per approval status.

### 9.4 Completion & Handover
- Mandatory after-photo capture (mirrored angles to before-photos for direct comparison).
- Digital customer sign-off (optional signature capture on-screen) or OTP-based confirmation if customer not physically present.
- Payment collection trigger (if pay-after-service) — generates payment link/QR for customer.
- Auto-submission of service report to backend → triggers customer notification + invoice generation.

### 9.5 Inventory & Consumables
- Log consumable usage per job (chemical, microfiber count) — feeds Manager's restock alerts.
- Low-stock self-report / restock request to Manager.

### 9.6 Performance & Earnings
- Daily/weekly job count, ratings received, incentive/bonus tracking, attendance summary.
- Payout/salary slip visibility (if applicable) — read-only, sourced from Admin's payroll module.

### 9.7 Offline Resilience
- Job data and checklists cached locally (service worker/PWA) to function in low-connectivity basements; photo uploads queue and auto-retry when connectivity resumes.

---

## 10. Functional Requirements — Manager Portal

Design principle: **operational command center for a zone/hub — desktop-first, but responsive for on-the-go tablet use.**

### 10.1 Dashboard
- Zone overview: today's bookings, jobs in progress (live map view of all workers in zone), completed vs. pending, SLA breaches (late arrivals), escalations open.

### 10.2 Dispatch & Scheduling
- Assign/reassign jobs to workers (manual override of auto-dispatch algorithm), view worker capacity/availability calendar.
- Route optimization view (cluster jobs geographically per worker per day to minimize travel time).
- Handle last-minute cancellations/no-shows — reassign or trigger customer refund flow.

### 10.3 Staff Management
- Worker roster for the zone: attendance, shift schedule, performance metrics (jobs completed, avg rating, punctuality, upsell conversion).
- Onboarding new workers (basic profile creation; full HR record owned by Admin).
- Leave/shift-swap approvals.

### 10.4 Quality Control
- Review before/after photos and checklists for flagged jobs (low rating, customer complaint, random audit sample).
- Issue coaching notes / warnings tied to worker profile.
- Manage service redo/refund requests within approval limits (escalate above threshold to Admin).

### 10.5 Inventory Management
- Track chemical/consumable stock per hub, restock requests to central procurement (Admin), usage-vs-job-count analytics to flag pilferage/wastage.

### 10.6 Local Customer & Society Relations
- Manage RWA/gated-society partnership records for the zone (contact person, access protocols, contracted community-wide discounts if any).
- View zone-level customer feedback trends.

### 10.7 Reporting
- Zone-level revenue, job volume, subscription penetration, SLA compliance — exportable, with drill-down to individual jobs.

---

## 11. Functional Requirements — Admin Portal

Design principle: **central nervous system of the business — pricing, catalog, finance, marketing, compliance, and platform-wide analytics.**

### 11.1 Service Catalog & Pricing Engine
- CRUD for service tiers, add-ons, vehicle-segment price matrices, subscription plans.
- Dynamic pricing rule configuration (zone surcharge, peak-slot surcharge, promo/discount engine, referral credit values).
- Upsell catalog management (what workers are allowed to offer and at what price bands).

### 11.2 Zone & Hub Management
- Define/edit serviceable geofenced zones, assign Managers to hubs, capacity planning (workers needed per zone based on demand forecasting).
- Society/community onboarding (bulk import of gated communities, RWA partnership terms).

### 11.3 Workforce / HR
- Central employee records: hiring, KYC/document verification, training/certification status, payroll integration, insurance records (important for a doorstep service touching customer property).
- Cross-zone workforce analytics (attrition, performance leaderboard).

### 11.4 Finance & Reconciliation
- Revenue dashboards (by zone, service type, subscription vs. one-off).
- Payment gateway reconciliation (Razorpay settlement matching against bookings).
- GST invoicing compliance, tax reports.
- Refund/chargeback management.
- Worker payout processing (if commission-based component exists).

### 11.5 Marketing & Growth Tools
- Promo code creation/management, referral program configuration, push/WhatsApp campaign builder (segment by zone, vehicle type, churn risk, subscription status).
- Society-level acquisition campaign tracking (e.g., "Prestige Lakeside launch offer").
- Cohort/retention analytics, churn prediction flags.

### 11.6 Platform Configuration & Governance
- Role/permission management (RBAC) across all four portals — create Manager/Admin accounts, assign zones.
- Content management: sample photo galleries, checklist templates per service, terms/liability waiver text, insurance/damage-claim policy configuration.
- Audit log of sensitive actions (price changes, refunds above threshold, account role changes).

### 11.7 Analytics & Business Intelligence
- City-wide KPIs (see Section 14), cohort retention curves, NPS tracking, demand heatmaps (for expansion zone prioritization), unit economics per job (cost of consumables + labor time + platform take vs. price).

### 11.8 Customer Support Escalation
- Central complaint/ticket queue (escalations from Manager level), damage-claim investigation workflow (photo evidence review, resolution + compensation approval), refund approval above Manager's threshold.

---

## 12. Shared Core Modules (Cross-Portal Engines)

| Module | Description | Consumed By |
|---|---|---|
| **Booking Engine** | Slot availability, capacity checks, booking state machine | Customer, Manager |
| **Pricing Engine** | Base price × segment × add-ons × surcharge − discounts | Customer, Admin |
| **Dispatch Engine** | Auto-assign workers to jobs by zone/capacity/route, with manual override | Manager, Worker |
| **Payments Engine** | Razorpay integration, subscriptions, wallet, payouts | Customer, Worker, Admin |
| **Notification Engine** | WhatsApp/SMS/Push/Email orchestration, templated + triggered | All portals |
| **Media/Photo Engine** | Signed upload, before/after pairing, compression, storage | Worker, Customer, Manager |
| **Service History/CRM** | Per-vehicle and per-customer timeline, lifetime value | Customer, Admin |
| **Subscription Engine** | Plan lifecycle, auto-renewal, credit ledger | Customer, Admin |
| **QC/Checklist Engine** | Configurable service checklists, compliance scoring | Worker, Manager, Admin |
| **Inventory Engine** | Consumable tracking, restock alerts | Worker, Manager, Admin |
| **RBAC/Identity** | Auth, roles, zone-scoping | All portals |

---

## 13. Non-Functional Requirements

- **Performance:** Customer Portal booking flow must load and be interactive in <2.5s on 4G; Worker Portal must remain usable on 3G/patchy connectivity (offline-first PWA behavior for job cards/checklists).
- **Availability:** 99.9% uptime target for booking/payment-critical paths.
- **Security & Privacy:** PII encryption at rest, role-based data masking (e.g., workers see only masked customer phone via in-app calling/click-to-call, not raw number, to protect customer privacy), compliance with India's **Digital Personal Data Protection (DPDP) Act**.
- **Payments compliance:** PCI-DSS via Razorpay (no raw card data touches our servers), UPI Autopay mandate compliance for subscriptions.
- **Financial compliance:** GST-compliant invoicing, proper tax computation per service category.
- **Liability & Trust:** Mandatory before-photo capture is a hard product rule (not optional) to protect both customer and company in damage disputes — this is a trust-critical feature, not a nice-to-have.
- **Accessibility:** WCAG AA basics for Customer Portal (this is a premium brand; polish matters).
- **Scalability:** Architecture should comfortably support 8–8,000 daily bookings without redesign (start lean, avoid premature over-engineering, but keep pricing/dispatch engines stateless and horizontally scalable).
- **Localization:** English + Kannada + Hindi UI strings minimum for Worker Portal (workforce may be more comfortable in Kannada/Hindi than English); Customer Portal English-first with Kannada as a secondary option.

---

## 14. Success Metrics (North Star + Supporting KPIs)

**North Star Metric:** Monthly Active Subscribing Vehicles (vehicles with an active recurring plan or ≥2 bookings/month).

| Category | Metric |
|---|---|
| Growth | New customers/month, society penetration % (customers per onboarded society) |
| Conversion | Booking completion rate, first-booking → subscription conversion rate |
| Retention | Repeat booking rate (30/60/90-day), subscription churn rate |
| Operations | On-time arrival %, job completion time vs. estimate, photo-compliance rate (100% target) |
| Quality | Average service rating, redo/complaint rate, damage-claim rate |
| Financial | Revenue per zone, contribution margin per job, CAC vs. LTV, worker utilization rate |
| Platform | Portal uptime, dispatch auto-assignment accuracy (% not manually overridden) |

---

## 15. Phased Roadmap

### Phase 0 — Foundation (Weeks 1–6)
- Finalize service catalog, pricing matrix, SOPs/checklists, worker training program (offline business readiness — not just tech).
- Core backend: auth/RBAC, DB schema, pricing engine, booking engine skeleton.
- Design system (shared component library) — premium visual language across all 4 portals (see brand notes below).

### Phase 1 — MVP Launch (Weeks 6–14)
- Customer Portal: account, vehicle add, booking flow, Razorpay payment, basic tracking (status stepper, no live map yet), invoice.
- Worker Portal: login, job queue, before/after photo capture, checklist, job completion.
- Manager Portal: dispatch (manual assignment), zone dashboard, basic QC photo review.
- Admin Portal: catalog/pricing CRUD, zone setup, basic revenue dashboard.
- Launch in 2–3 pilot gated communities to validate operations before scaling.

### Phase 2 — Scale & Retention (Months 4–6)
- Live GPS tracking, WhatsApp notification suite, subscription/membership plans, referral program, wallet.
- Manager: route optimization, staff performance analytics, inventory tracking.
- Admin: marketing campaign tools, cohort/retention analytics, worker payroll integration.
- Expand to 5–8 zones across Bengaluru.

### Phase 3 — Optimization & Expansion Readiness (Months 6–9)
- Demand forecasting for capacity planning, dynamic pricing refinement, damage-claim/insurance workflow, NPS program, PWA installability polish (or evaluate native app ROI).
- Prepare multi-city playbook (society-partnership templates, hub-setup SOPs) for post-Bengaluru expansion.

---

## 16. Risks & Mitigations

| Risk | Mitigation |
|---|---|
| Damage disputes on luxury vehicles erode trust | Mandatory before/after photo protocol + insurance policy + clear liability waiver + fast damage-claim resolution SLA |
| Worker no-shows/quality inconsistency | Owned-staff model (not gig marketplace) in Phase 1, strong QC/checklist enforcement, performance-linked incentives |
| Low booking density per zone → poor worker utilization | Launch zone-by-zone only after pre-booking/demand validation (society partnership + pre-launch waitlist) before deploying staff |
| Water/chemical sustainability concerns from RWAs | Lead with waterless/low-water technology as a core pitch to gated communities (regulatory-friendly angle) |
| Payment/subscription churn | Wallet incentives, easy-pause (not just cancel) on subscriptions, proactive renewal reminders |
| Platform complexity (4 portals) slows early velocity | Shared component/design-system library from day 1; prioritize MVP scope ruthlessly per Section 15 |
| Customer privacy concerns (address, vehicle, presence patterns) | Data masking for workers, DPDP Act compliance, minimal data retention policy, encrypted PII |

---

## 17. Open Questions for Founders (to resolve before final build sign-off)

1. Owned-staff vs. hybrid (owned + certified freelance detailers) — confirmed as owned-only for Phase 1?
2. Pay-before vs. pay-after default — which builds more trust with the target segment at launch?
3. Should EV-specific care (battery-safe cleaning protocols) be a Phase 1 differentiator given Bengaluru's EV adoption, or Phase 2?
4. Target initial society list — do we already have RWA relationships, or does Phase 0 include a BD motion to secure pilot societies?
5. Insurance partner for damage-claim coverage — identified, or does Admin Portal need to support manual claims-handling only for Phase 1?
6. Native app investment threshold — at what booking volume do we justify iOS/Android over PWA?

---

## 18. Appendix — High-Level Data Entities (for engineering schema design)

`User` (role: customer/worker/manager/admin) · `Vehicle` · `Address/Society` · `Zone/Hub` · `ServiceCatalogItem` · `AddOn` · `PriceRule` · `Booking` · `Job` (worker-execution record) · `ChecklistTemplate` · `ChecklistCompletion` · `PhotoAsset` (before/after, linked to Job) · `AdditionalWorkRequest` · `Payment` · `Invoice` · `SubscriptionPlan` · `SubscriptionInstance` · `WalletLedgerEntry` · `Rating/Review` · `InventoryItem` · `InventoryUsageLog` · `Shift/Attendance` · `Notification` · `Society/RWAPartnership` · `PromoCode/Referral` · `SupportTicket/DamageClaim`.

---

*End of PRD v1.0. Recommended next step: engineering breakdown of Phase 1 MVP into epics/sprints, and a parallel design-system sprint to establish the shared Next.js component library referenced in Section 7.3.*
