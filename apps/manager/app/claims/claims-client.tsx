"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@sayyed/ui";
import { useTRPC } from "../../lib/trpc";

/**
 * Manager claims review queue (CLAIM-7) — every OPEN/UNDER_REVIEW damage
 * claim in the manager's own zone. `session.user.zoneIds[0]` picks the zone;
 * `claim.managerQueue` re-checks zone access server-side regardless, mirrors
 * `/qc`'s existing shape.
 */
export function ClaimsClient() {
  const { data: session } = useSession();
  const zoneId = session?.user?.zoneIds?.[0];
  const trpc = useTRPC();
  const queue = useQuery({
    ...trpc.claim.managerQueue.queryOptions({ zoneId: zoneId ?? "" }),
    enabled: Boolean(zoneId),
  });
  const review = useMutation(trpc.claim.managerReview.mutationOptions());

  if (!zoneId) {
    return (
      <main className="portal">
        <h1>Claims review queue</h1>
        <p role="alert">Your account isn&apos;t assigned to a zone yet. Contact an admin.</p>
      </main>
    );
  }

  if (queue.isLoading) {
    return (
      <main className="portal">
        <p role="status">Loading the claims queue…</p>
      </main>
    );
  }
  if (queue.error) {
    return (
      <main className="portal">
        <p role="alert">Could not load the claims queue. Please try again.</p>
      </main>
    );
  }

  const claims = (queue.data ?? []).filter((c) => c.status === "OPEN");

  return (
    <main className="portal">
      <h1>Claims review queue</h1>
      {claims.length === 0 ? (
        <p>Nothing to review right now.</p>
      ) : (
        <ul aria-label="Open claims">
          {claims.map((claim) => (
            <li key={claim.id}>
              <p>
                <strong>Claim {claim.id}</strong> · booking {claim.bookingId}
              </p>
              <p>{claim.description}</p>
              <RecommendationButtons
                onDecide={async (recommendApprove) => {
                  await review.mutateAsync({ claimId: claim.id, recommendApprove });
                  await queue.refetch();
                }}
              />
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

function RecommendationButtons({ onDecide }: { onDecide: (recommendApprove: boolean) => Promise<void> }) {
  const [busy, setBusy] = useState(false);

  async function decide(recommendApprove: boolean) {
    setBusy(true);
    try {
      await onDecide(recommendApprove);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <Button type="button" disabled={busy} onClick={() => void decide(true)}>
        Recommend approve
      </Button>
      <Button type="button" disabled={busy} onClick={() => void decide(false)}>
        Recommend reject
      </Button>
    </div>
  );
}
