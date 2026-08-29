#!/usr/bin/env bash
# Static quality gates that don't fit ESLint (build prompt §4, non-negotiable #4).
# Run by `pnpm check:quality` and in CI.
set -uo pipefail

fail=0

check() {
  local name="$1"
  shift
  local hits
  hits="$("$@" 2>/dev/null || true)"
  if [ -n "$hits" ]; then
    echo "✗ ${name}"
    echo "${hits}" | sed 's/^/    /'
    fail=1
  else
    echo "✓ ${name}"
  fi
}

# Non-negotiable #4 — portals are separate apps; none may import another.
check "no cross-portal imports" \
  grep -REn --include='*.ts' --include='*.tsx' \
  '@sayyed/(customer|worker|manager|admin)-portal' apps

# Build prompt §4 — PCI-DSS is Razorpay's; no card-number-shaped literal in source.
check "no card-number-shaped literals" \
  grep -REn --include='*.ts' --include='*.tsx' --include='*.mjs' \
  -e '\b[0-9]{13,19}\b' -e '([0-9]{4}[ -]){3}[0-9]{1,4}' apps packages

# Build prompt §4 — the pure engines must hold no module-level mutable state.
check "pure engines: no module-level let/var" \
  grep -REn --include='*.ts' '^(export )?(let|var) ' \
  packages/pricing-engine/src packages/slot-availability/src \
  packages/dispatch-engine/src packages/booking-engine/src packages/geo/src \
  packages/forecasting-engine/src

# NFR-4 — every PII column in schema.prisma is registered with a disposition.
check "PII-at-rest: schema columns registered" \
  node scripts/pii-registry-check.mjs

# NFR3-1 — lighthouserc.json's URL list must cover every Customer Portal route.
check "lighthouserc.json covers every customer-portal route" \
  node scripts/check-lighthouse-routes.mjs

exit $fail
