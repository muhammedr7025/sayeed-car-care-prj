"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button, formatPaiseINR } from "@sayyed/ui";
import { useTRPC } from "../../lib/trpc";

/**
 * Subscribe / pause / resume / cancel (SUB-7) — `subscription.mine` surfaces
 * an `ACTIVE` or `PAUSED` subscription (never `CANCELLED`, which reads as
 * "no subscription" here); everything below re-quotes the same query on
 * success rather than trusting the mutation's own return shape, so this
 * always reflects the server's own view.
 */
export function SubscriptionClient() {
  const trpc = useTRPC();
  const plans = useQuery(trpc.subscription.plans.queryOptions());
  const mySub = useQuery(trpc.subscription.mine.queryOptions());

  const subscribe = useMutation(trpc.subscription.subscribe.mutationOptions());
  const pause = useMutation(trpc.subscription.pause.mutationOptions());
  const resume = useMutation(trpc.subscription.resume.mutationOptions());
  const cancel = useMutation(trpc.subscription.cancel.mutationOptions());

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      await mySub.refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const loading = plans.isLoading || mySub.isLoading;
  const loadError = plans.error ?? mySub.error;

  if (loading) {
    return (
      <main className="portal">
        <p role="status">Loading your subscription…</p>
      </main>
    );
  }
  if (loadError) {
    return (
      <main className="portal">
        <p role="alert">Could not load your subscription. Please try again.</p>
      </main>
    );
  }

  const sub = mySub.data ?? null;
  const currentPlan = sub ? (plans.data ?? []).find((p) => p.id === sub.planId) ?? null : null;

  return (
    <main className="portal">
      <h1>Subscription</h1>
      {error ? <p role="alert">{error}</p> : null}

      {sub ? (
        <section aria-label="Your subscription">
          <h2>{currentPlan?.name ?? sub.planId}</h2>
          <p>Status: {sub.status}</p>
          <p>
            {sub.creditsRemaining} credit{sub.creditsRemaining === 1 ? "" : "s"} remaining
          </p>
          <p>Renews {new Date(sub.currentPeriodEnd).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}</p>

          {sub.status === "ACTIVE" ? (
            <Button type="button" disabled={busy} onClick={() => run(() => pause.mutateAsync({ subscriptionId: sub.id }))}>
              Pause
            </Button>
          ) : null}
          {sub.status === "PAUSED" ? (
            <Button type="button" disabled={busy} onClick={() => run(() => resume.mutateAsync({ subscriptionId: sub.id }))}>
              Resume
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() => run(() => cancel.mutateAsync({ subscriptionId: sub.id }))}
          >
            Cancel
          </Button>
        </section>
      ) : (
        <section aria-label="Available plans">
          <h2>Choose a plan</h2>
          {(plans.data ?? []).length === 0 ? (
            <p>No subscription plans are available right now.</p>
          ) : (
            <ul>
              {(plans.data ?? []).map((plan) => (
                <li key={plan.id}>
                  {plan.name} — {formatPaiseINR(plan.pricePaise)}/{plan.cadence.toLowerCase()}, {plan.includedCredits}{" "}
                  credits
                  <Button
                    type="button"
                    disabled={busy}
                    onClick={() => run(() => subscribe.mutateAsync({ planId: plan.id }))}
                  >
                    Subscribe
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </main>
  );
}
