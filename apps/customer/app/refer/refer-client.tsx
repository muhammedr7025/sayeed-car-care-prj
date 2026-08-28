"use client";

import { useQuery } from "@tanstack/react-query";
import { formatPaiseINR } from "@sayyed/ui";
import { useTRPC } from "../../lib/trpc";

const onDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/** The connected "invite & earn" view (REF-3) — `/refer` renders this once
 *  `auth()` has confirmed a session. The code is generated server-side on
 *  first request (REF-1) and stable after; redemptions are read-only here —
 *  redeeming a friend's code is a separate flow, not this screen's job. */
export function ReferClient() {
  const trpc = useTRPC();
  const code = useQuery(trpc.referral.myCode.queryOptions());
  const redemptions = useQuery(trpc.referral.myRedemptions.queryOptions());

  const loading = code.isLoading || redemptions.isLoading;
  const loadError = code.error ?? redemptions.error;

  return (
    <main className="portal">
      <h1>Invite & earn</h1>

      {loading ? <p role="status">Loading your referral code…</p> : null}
      {loadError ? <p role="alert">Could not load your referral details. Please try again.</p> : null}

      {code.data ? (
        <section>
          <p>Share your code with friends — you both earn wallet credit once they book.</p>
          <p className="scc-referral-code">{code.data.code}</p>
        </section>
      ) : null}

      {redemptions.data ? (
        <section>
          <h2>Redemption history</h2>
          {redemptions.data.length === 0 ? (
            <p>No redemptions yet — invite a friend to get started.</p>
          ) : (
            <ul>
              {redemptions.data.map((redemption) => (
                <li key={redemption.id}>
                  You earned {formatPaiseINR(redemption.referrerCreditPaise)} on {onDate(redemption.createdAt)}
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </main>
  );
}
