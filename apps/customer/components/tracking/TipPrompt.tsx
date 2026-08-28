"use client";

import { useState } from "react";
import { Button } from "@sayyed/ui";

export interface TipPromptProps {
  /** Suggested amounts in paise (TIP-1, from the Pricing Engine). */
  presets: number[];
  /** Cap in paise. */
  maxPaise: number;
  /** `0` means "no tip" — a valid choice, not an error. */
  onSubmit: (amountPaise: number) => Promise<unknown>;
}

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN")}`;

/** Offer a tip after a completed service (TIP-1). Preset amounts + a custom
 *  rupee input + a "no tip" path. The parent hides this once
 *  `tip.forBooking` reports a tip. */
export function TipPrompt({ presets, maxPaise, onSubmit }: TipPromptProps) {
  const [selected, setSelected] = useState<number | null>(null);
  const [custom, setCustom] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<"tipped" | "skipped" | null>(null);

  const customRupees = Number(custom);
  const customPaise =
    custom.trim() !== "" && Number.isFinite(customRupees) ? Math.round(customRupees * 100) : null;

  const amountPaise = customPaise != null ? customPaise : selected;
  const customInvalid = customPaise != null && (customPaise <= 0 || customPaise > maxPaise);
  const canAdd = !busy && amountPaise != null && amountPaise > 0 && amountPaise <= maxPaise;

  async function send(paise: number) {
    setBusy(true);
    setError(null);
    try {
      await onSubmit(paise);
      setDone(paise > 0 ? "tipped" : "skipped");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add your tip. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (done === "tipped") return <p role="status">Thank you — your detailer will appreciate it.</p>;
  if (done === "skipped") return <p role="status">No problem. Thanks for choosing us.</p>;

  return (
    <section aria-label="Add a tip" className="scc-tip-prompt">
      <h2>Add a tip for your detailer?</h2>

      <div role="group" aria-label="Suggested tip">
        {presets.map((paise) => (
          <button
            key={paise}
            type="button"
            aria-pressed={selected === paise && customPaise == null}
            onClick={() => {
              setSelected(paise);
              setCustom("");
            }}
          >
            {rupees(paise)}
          </button>
        ))}
      </div>

      <label htmlFor="tip-custom">Custom amount (₹)</label>
      <input
        id="tip-custom"
        inputMode="numeric"
        value={custom}
        onChange={(e) => {
          setCustom(e.target.value.replace(/[^\d]/g, ""));
          setSelected(null);
        }}
      />

      {customInvalid ? (
        <p role="alert">Enter an amount between ₹1 and {rupees(maxPaise)}.</p>
      ) : null}
      {error ? <p role="alert">{error}</p> : null}

      <Button type="button" onClick={() => void send(amountPaise ?? 0)} disabled={!canAdd}>
        {busy ? "Adding…" : amountPaise && amountPaise > 0 ? `Add ${rupees(amountPaise)} tip` : "Add tip"}
      </Button>
      <button type="button" onClick={() => void send(0)} disabled={busy}>
        No tip, thanks
      </button>
    </section>
  );
}
