# Native App (Flutter) ROI Evaluation — Phase 3 / NFR3-3

This is a written evaluation, not a build. It answers PRD §17's open item 6
("Native app investment threshold — at what booking volume do we justify
iOS/Android over PWA?") and the build prompt's optional Flutter addendum
(§7), both of which the PRD explicitly frames as a **Phase 3, ROI-gated
decision** rather than a default. It does not implement any Flutter code.

---

## 1. Current PWA state (as built, not aspirational)

The two portals are in materially different states, and that asymmetry
matters for the recommendation below:

- **Worker Portal** has a real installable PWA: `apps/worker/public/manifest.webmanifest`,
  a service worker at `apps/worker/public/sw.js`, and `RegisterServiceWorker`
  (`apps/worker/lib/register-sw.tsx`) registers it in production. Job data and
  checklists are designed to be cache-tolerant for low-connectivity basements
  (PRD §7.3), and photo capture/upload already has offline-queue-and-retry
  behavior. This is the portal PRD §7.3 and the Flutter addendum both call
  out as the highest native-value target — camera-heavy, offline-heavy,
  benefits most from native APIs (background upload reliability, native
  camera controls, more dependable push delivery than iOS web push).
- **Customer Portal has no PWA infrastructure at all** — no
  `manifest.json`/`manifest.webmanifest`, no service worker, nothing under
  `apps/customer/public`. The original Phase 3 roadmap line ("PWA
  installability polish") was scoped in this backlog's NFR3-1 as a Lighthouse
  performance-budget CI gate (interactive <2.5s on 4G, PRD §13), not as
  installability plumbing — so if "PWA polish" was expected to mean "make the
  Customer Portal actually installable," that work was never done and isn't
  covered by NFR3-1. This is worth flagging as a real gap independent of the
  native-app question: today, the Customer Portal is a responsive web app,
  not a PWA a customer could add to their home screen.

## 2. Current install/retention metrics

**Not yet measurable — no production traffic.** This codebase has no
deployed staging or production environment, no real users, and no analytics
pipeline wired to a PWA install event or a retention cohort. Any number
offered here would be invented. The honest baseline is: zero install data,
zero retention data, because there is nothing yet to measure against.

This absence is itself a finding: before a volume-based trigger (§4) can
ever fire, the org needs basic install/engagement telemetry in place — see
§5.

## 3. Cost side of the ROI question (from the Flutter addendum)

The build prompt's addendum is explicit that Flutter is not a parallel-track
default; it names concrete, real costs of building it now rather than later:

- **Two codebases in TDD lockstep.** Every acceptance criterion validated in
  the Next.js Worker Portal (JOB-1 through JOB-6, checklist/QC enforcement,
  before/after photo gating) would need an equivalent Flutter widget/
  integration test, re-verified against the same server-side rules rather
  than re-implemented client-side. This is ongoing engineering cost, not a
  one-time port.
- **A transport-agnostic contract has to exist first.** Flutter cannot
  consume tRPC directly. Every router in `packages/api/src/routers/` would
  need an OpenAPI spec (or a parallel typed REST layer) generated as the
  single source of truth for both the Next.js apps and Flutter — real
  up-front infrastructure work with no functional payoff on its own, only
  unlocking the native track.
- **Design system must serve three paradigms instead of one.** `packages/ui`
  currently backs four Next.js/Tailwind portals. Flutter would need
  `ThemeData` derived from the same tokens plus a golden-test suite to catch
  visual drift against the Worker PWA — an ongoing tax on every future
  design-system change, not a one-time cost.
- **Sequencing risk if done out of order.** The addendum is explicit:
  Flutter should port against a *working, tested* Worker Portal reference,
  not invent business logic in parallel. That precondition is now satisfied
  (Worker Portal is feature-complete through Phase 2), which removes one
  argument for waiting, but doesn't by itself justify starting — it only
  removes a reason it would go badly if started.

## 4. The volume threshold (PRD §17 Q6)

The PRD leaves this number open. Grounding it in the architecture's own
stated scale target (§13: "comfortably support 8–8,000 daily bookings
without redesign") and the phased roadmap (5–8 zones by end of Phase 2,
multi-city readiness by Phase 3):

**Proposed re-evaluation trigger: sustained ≥500 bookings/day across ≥5
active zones for at least one full quarter**, i.e. the upper-middle of the
platform's own designed scale band, corresponding to the point where the
Worker Portal's daily-active-worker count is large enough that small
per-job PWA friction (a failed background photo upload, a missed push
notification on iOS Safari, a flaky offline-sync retry) compounds into a
measurable operations cost — redone jobs, delayed dispatch, worker
complaints — rather than being noise.

This is a volume proxy, not the only valid signal. Two alternative,
earlier-firing triggers should independently justify pulling this forward
regardless of booking volume:
- Measured Worker Portal photo-upload failure/retry rate crossing an
  operations-defined threshold (no such metric exists yet — see §5).
- A specific stakeholder or worker-training team requirement (e.g., a
  hardware/OS constraint the PWA genuinely cannot meet), matching the
  addendum's own "or because a specific stakeholder requires it" carve-out.

## 5. What should exist before the threshold can even be checked

Independent of the go/no-go below, two things are missing that block ever
evaluating this properly later:
1. **Install/engagement telemetry** for both portals — currently absent
   (§2). Without it, "sustained volume" in §4 can be measured from booking
   data alone, but PWA-specific friction (the earlier-firing signal) cannot.
2. **Customer Portal PWA installability** (§1) is arguably a smaller, safer
   near-term investment than any native track, and would itself generate
   the install-rate data this evaluation currently lacks.

## 6. Recommendation

**No-go on Flutter now.** The volume/signal threshold in §4 is not met (no
production traffic at all, let alone 500 bookings/day across 5 zones), and
the addendum's own precondition for starting is necessary-but-not-sufficient
justification on its own.

**Concrete next actions instead of a native build:**
1. Ship Customer Portal PWA installability (manifest + service worker) as a
   low-cost, reversible step — it both closes the gap in §1 and starts
   producing the install/engagement data §5 identifies as missing.
2. Instrument the metrics named in §5 (photo-upload retry/failure rate,
   PWA install rate, push-delivery success by platform) so the §4 threshold
   is actually checkable when volume grows, not just a proxy number.
3. Re-run this evaluation once either the §4 volume threshold is met, or
   the friction-signal metrics from §5 exist and show a measurable ops
   cost — whichever comes first.
4. If and when a native build is greenlit, follow the addendum's own
   sequencing exactly: Worker Portal only, ported against the (still)
   working Next.js reference, OpenAPI contract extracted first, Customer
   Portal Flutter not considered until Worker Portal Flutter is stable and
   the volume threshold is independently re-confirmed at that later date.
