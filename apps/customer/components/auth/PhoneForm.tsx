"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@sayyed/ui";

const TEN_DIGIT_INDIAN_MOBILE = /^[6-9]\d{9}$/;

export interface PhoneFormProps {
  /** Receives the number in E.164 form, e.g. "+919886100000". */
  onSubmit: (phoneE164: string) => Promise<void> | void;
}

/** Step 1 of phone-OTP sign-in (PRD §8.1). Presentational — the container wires
 *  `onSubmit` to `auth.requestOtp`. */
export function PhoneForm({ onSubmit }: PhoneFormProps) {
  const [digits, setDigits] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const valid = TEN_DIGIT_INDIAN_MOBILE.test(digits);
  const shownError =
    error ?? (digits !== "" && !valid ? "Enter a 10-digit Indian mobile number" : null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(`+91${digits}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the code. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <label htmlFor="phone">Mobile number</label>
      <div>
        <span aria-hidden="true">+91</span>
        <input
          id="phone"
          name="phone"
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          value={digits}
          maxLength={10}
          aria-invalid={shownError ? true : undefined}
          aria-describedby={shownError ? "phone-error" : undefined}
          onChange={(event) => setDigits(event.target.value.replace(/\D/g, "").slice(0, 10))}
        />
      </div>
      {shownError ? (
        <p id="phone-error" role="alert">
          {shownError}
        </p>
      ) : null}
      <Button type="submit" disabled={!valid || submitting}>
        {submitting ? "Sending…" : "Send code"}
      </Button>
    </form>
  );
}
