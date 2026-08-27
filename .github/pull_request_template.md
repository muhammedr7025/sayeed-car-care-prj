<!-- Sayyed Car Care — every box must be genuinely true before merge. -->

## What & why

<!-- Short description + link to the PRD section / epic. -->

## Non-negotiables checklist

- [ ] **TDD**: this change started as a FAILING test (unit → integration → e2e).
      The red test and its sign-off are visible in the commit history.
- [ ] **Before-photo gate**: if this touches job execution, there is a test proving
      a job cannot progress past `ARRIVED` without a complete before-photo set,
      enforced **server-side** (not just in the UI). (PRD §9.2, §13)
- [ ] **Pricing**: no ad-hoc price math. Every customer-facing price comes from
      `@sayyed/pricing-engine`, and its unit tests were written before any UI used it. (PRD §12)
- [ ] **Portal separation**: no portal was collapsed into a role-gated app;
      shared logic lives in `packages/`. (PRD §7.3)
- [ ] **Worker data masking**: no raw customer phone number can appear in any
      Worker Portal API response; the contract test still passes. (PRD §13, §9.2)

## Test evidence

<!-- Paste the failing-then-passing test output, or link the CI run. -->
