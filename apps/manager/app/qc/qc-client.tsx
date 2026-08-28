"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@sayyed/ui";
import { useTRPC } from "../../lib/trpc";

/**
 * QC review queue (MGR-3) — flagged, not-yet-reviewed jobs in the manager's
 * own zone with their before/after photos and checklist status.
 * `session.user.zoneIds[0]` picks the zone; `qc.queue` re-checks zone access
 * server-side regardless.
 */
export function QcClient() {
  const { data: session } = useSession();
  const zoneId = session?.user?.zoneIds?.[0];
  const trpc = useTRPC();
  const queue = useQuery({
    ...trpc.qc.queue.queryOptions({ zoneId: zoneId ?? "" }),
    enabled: Boolean(zoneId),
  });
  const markReviewed = useMutation(trpc.qc.markReviewed.mutationOptions());
  const addNote = useMutation(trpc.qc.addNote.mutationOptions());

  if (!zoneId) {
    return (
      <main className="portal">
        <h1>QC review queue</h1>
        <p role="alert">Your account isn&apos;t assigned to a zone yet. Contact an admin.</p>
      </main>
    );
  }

  if (queue.isLoading) {
    return (
      <main className="portal">
        <p role="status">Loading the QC queue…</p>
      </main>
    );
  }
  if (queue.error) {
    return (
      <main className="portal">
        <p role="alert">Could not load the QC queue. Please try again.</p>
      </main>
    );
  }

  const cards = queue.data ?? [];

  return (
    <main className="portal">
      <h1>QC review queue</h1>
      {cards.length === 0 ? (
        <p>Nothing flagged for review right now.</p>
      ) : (
        <ul aria-label="Flagged jobs">
          {cards.map((card) => (
            <li key={card.jobId}>
              <p>
                <strong>Job {card.jobId}</strong> · flagged: {card.flagReason} ·{" "}
                checklist {card.checklistComplete ? "complete" : "incomplete"}
              </p>

              <div aria-label="Before photos">
                {card.beforePhotoUrls.map((url) => (
                  <img key={url} src={url} alt="Before" width={120} />
                ))}
              </div>
              <div aria-label="After photos">
                {card.afterPhotoUrls.map((url) => (
                  <img key={url} src={url} alt="After" width={120} />
                ))}
              </div>

              <NoteBox
                disabled={!card.workerId}
                onAdd={async (note) => {
                  await addNote.mutateAsync({ jobId: card.jobId, note });
                }}
              />

              <Button
                type="button"
                onClick={async () => {
                  await markReviewed.mutateAsync({ jobId: card.jobId });
                  await queue.refetch();
                }}
              >
                Mark reviewed
              </Button>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

function NoteBox({ disabled, onAdd }: { disabled: boolean; onAdd: (note: string) => Promise<void> }) {
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  return (
    <div>
      <label htmlFor="coach-note">Coaching note</label>
      <textarea
        id="coach-note"
        value={note}
        disabled={disabled}
        onChange={(e) => {
          setNote(e.target.value);
          setSaved(false);
        }}
      />
      <Button
        type="button"
        disabled={disabled || busy || note.trim() === ""}
        onClick={async () => {
          setBusy(true);
          try {
            await onAdd(note.trim());
            setNote("");
            setSaved(true);
          } finally {
            setBusy(false);
          }
        }}
      >
        Add note
      </Button>
      {saved ? <p role="status">Coaching note saved.</p> : null}
    </div>
  );
}
