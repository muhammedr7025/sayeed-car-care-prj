# Sayyed Car Care — Luxury Doorstep Car Care Platform (Bengaluru)

Turborepo monorepo for the four-portal platform described in
[`PRD-Doorstep-Luxury-CarCare-Bengaluru.md`](./PRD-Doorstep-Luxury-CarCare-Bengaluru.md).

```
apps/
  customer/   Customer Portal   — mobile-first booking flow          (:3001)
  worker/     Detailer App      — mobile-only, offline-tolerant PWA  (:3002)
  manager/    Manager Portal    — desktop-first ops command centre   (:3003)
  admin/      Admin Portal      — desktop-first control plane        (:3004)
packages/
  types/             shared domain vocabulary + Zod schemas (contracts only)
  db/                Prisma schema + client singleton (PostgreSQL)
  api/               tRPC appRouter served by every portal's /api/trpc route
  auth/              RBAC — 5 roles, manager zone-scoping, staff = admin-provisioned
  pricing-engine/    single source of price truth
  slot-availability/ zone capacity / lead time / double-booking (pure)
  dispatch-engine/   worker-assignment algorithm (pure)
  booking-engine/    booking lifecycle + job execution state machines; before-photo gate
  api-client/        typed API client + Worker Portal phone-masking contract
  ui/                shared design-system component library
```

## Local services

```bash
docker compose up -d          # Postgres :5432, Redis :6379
pnpm --filter @sayyed/db db:migrate   # apply migrations
pnpm --filter @sayyed/db db:studio    # browse data
```
`packages/db/.env` holds the local-dev `DATABASE_URL` (matches `docker-compose.yml`).
Next.js only reads a `.env` from an app's *own* directory, not the repo root —
each of `apps/{customer,worker,manager,admin}/.env` carries the same
`DATABASE_URL` plus a throwaway local `AUTH_SECRET`, so `pnpm dev` and
`pnpm test:e2e` sign sessions correctly out of the box. Without it, `auth()`
doesn't error — it silently treats every request as unauthenticated, which
reads as "the sign-in redirect works" right up until you need a real session.

Plans: [`Doorstep-Luxury-CarCare-Build-Prompt.md`](./Doorstep-Luxury-CarCare-Build-Prompt.md)
(canonical) · [`BUILD-PLAN.md`](./BUILD-PLAN.md) (what's built) ·
[`PHASE-1-BACKLOG.md`](./PHASE-1-BACKLOG.md) (Phase 1 status: 56/63 ✅) ·
[`PHASE-2-BACKLOG.md`](./PHASE-2-BACKLOG.md) (Phase 2, as TDD slices).

## Getting started

```bash
pnpm install
pnpm dev          # runs all four portals
pnpm test         # turbo run test (Vitest)
pnpm typecheck
pnpm lint
pnpm build
pnpm test:e2e     # Playwright (first run: pnpm exec playwright install chromium)
```

Node is pinned via `.nvmrc` (22); package manager is pnpm 10.

## Non-negotiables

TDD-first · server-enforced before-photo gate · all prices from the Pricing Engine ·
one Next.js app per portal · worker phone-number masking. See
[`CONTRIBUTING.md`](./CONTRIBUTING.md) for the details CI and code review enforce.
