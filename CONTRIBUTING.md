# Contributing — Sayyed Car Care

## The five non-negotiables

These are enforced in code review and CI. A PR that violates one does not merge.

1. **TDD is mandatory.** For every feature: write a FAILING test first
   (unit → integration → e2e), get sign-off that it correctly encodes the
   acceptance criteria, THEN implement, THEN refactor. No implementation code
   merges unless it started as a red test.

2. **Before-photo capture is a hard product rule** (PRD §13, §9.2). The job
   execution flow must make it *impossible* to progress a job past `ARRIVED`
   without multi-angle before-photos, enforced **server-side** in
   `@sayyed/booking-engine`, not just hidden in the Worker Portal UI.

3. **All prices trace to the Pricing Engine** (PRD §12). `base × segment × add-ons
   × surcharge − discounts`. No ad-hoc price arithmetic in any component. Pricing
   Engine unit tests come before any UI consumes it.

4. **One Next.js app per portal.** `apps/customer`, `apps/worker`, `apps/manager`,
   `apps/admin` stay separate (PRD §7.3: bundle weight, Worker Portal
   offline-tolerance, differing security posture). Shared code goes in `packages/`.

5. **Worker data masking** (PRD §13, §9.2). Workers never receive a raw customer
   phone number in any API response. `@sayyed/api-client`'s
   `assertNoRawCustomerPhone` contract test fails if a raw phone field ever appears.

## Worker Portal localisation (PRD §13)

Every user-facing string in `apps/worker/app` must come from `apps/worker/i18n`
(`en` / `kn` / `hi`). `react/jsx-no-literals` is scoped to `apps/worker/app` and
fails CI on any hardcoded string; the i18n test enforces key parity across all
three locales.

## Workflow

```bash
pnpm install
pnpm test           # turbo run test across all packages/apps (Vitest)
pnpm typecheck
pnpm lint
pnpm build
pnpm test:e2e       # Playwright — spins up each portal's dev server
```

Run one workspace: `pnpm --filter @sayyed/pricing-engine test:watch`
One e2e project: `pnpm test:e2e --project=customer` (first run: `pnpm exec playwright install chromium`)

Shared UI components get an RTL test **and** an axe check
(`expectNoA11yViolations` from `packages/ui/test/axe.ts`) — WCAG A/AA, PRD §13.

## Where things live

| Path | What |
|---|---|
| `apps/customer` | Customer Portal — mobile-first booking (port 3001) |
| `apps/worker` | Worker "Detailer App" — mobile-only, offline-tolerant PWA (port 3002) |
| `apps/manager` | Manager Portal — desktop-first ops console (port 3003) |
| `apps/admin` | Admin Portal — desktop-first control plane (port 3004) |
| `packages/types` | Shared domain vocabulary + Zod schemas — contracts only, no logic |
| `packages/db` | Prisma schema (mirrors the Zod entities) + client singleton |
| `packages/api` | tRPC `appRouter` (health, pricing, job) — the single API surface every portal serves via `app/api/trpc/[trpc]/route.ts` |
| `packages/auth` | RBAC — 5 roles, manager zone-scoping, staff = admin-provisioned |
| `packages/pricing-engine` | Single source of price truth (non-negotiable #3) |
| `packages/slot-availability` | Zone capacity, lead time, double-booking, peak-slot flag (pure) |
| `packages/dispatch-engine` | Worker-assignment: nearest + skill + capacity match (pure) |
| `packages/booking-engine` | Booking lifecycle machine + job execution machine + before-photo gate (non-negotiable #2) |
| `packages/api-client` | Typed API client; `/worker` entry + phone-masking contract (non-negotiable #5) |
| `packages/ui` | Design system — `tokens/design-tokens.json` is the single source; `pnpm --filter @sayyed/ui build:tokens` regenerates `src/tokens.css` + `tailwind-preset.cjs` (a drift test fails if you skip it). Apps import `@sayyed/ui/styles.css`. |

Canonical plan: [`Doorstep-Luxury-CarCare-Build-Prompt.md`](./Doorstep-Luxury-CarCare-Build-Prompt.md);
build status: [`BUILD-PLAN.md`](./BUILD-PLAN.md).

The Phase 0 shared engines — `pricing-engine`, `booking-engine` (both state
machines), `slot-availability`, `dispatch-engine`, `auth` — are implemented and
fully tested. `api-client`'s runtime tRPC client is still a stub (`it.todo`
markers list its Phase 1 acceptance criteria); its phone-masking contract helper
is implemented and tested.

When adding a feature: write the failing test, get sign-off that it encodes the
acceptance criteria, then implement (see the five non-negotiables above).
