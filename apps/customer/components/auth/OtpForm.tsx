"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@sayyed/ui";

const SIX_DIGIT_CODE = /^\d{6}$/;

export interface OtpFormProps {
  /** E.164 phone the code was sent to; only the last 4 digits are displayed. */
  phone: string;
  onSubmit: (code: string) => Promise<void> | void;
  onResend?: () => Promise<void> | void;
}

function maskPhone(phone: string): string {
  return `•••• •• ${phone.replace(/\D/g, "").slice(-4)}`;
}

/** Step 2 of phone-OTP sign-in (PRD §8.1). Presentational — the container wires
 *  `onSubmit` to `auth.verifyOtp` and `onResend` to `auth.requestOtp`. */
export function OtpForm({ phone, onSubmit, onResend }: OtpFormProps) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const valid = SIX_DIGIT_CODE.test(code);
  const shownError = error ?? (code !== "" && !valid ? "Enter the 6-digit code" : null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(code);
    } catch (err) {
      setError(err instanceof Error ? err.message : "That code did not work. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <p>
        We sent a code to <strong>{maskPhone(phone)}</strong>
      </p>
      <label htmlFor="otp">Verification code</label>
      <input
        id="otp"
        name="otp"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        value={code}
        maxLength={6}
        aria-invalid={shownError ? true : undefined}
        aria-describedby={shownError ? "otp-error" : undefined}
        onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
      />
      {shownError ? (
        <p id="otp-error" role="alert">
          {shownError}
        </p>
      ) : null}
      <Button type="submit" disabled={!valid || submitting}>
        {submitting ? "Verifying…" : "Verify"}
      </Button>
      {onResend ? (
        <Button type="button" variant="ghost" onClick={() => void onResend()}>
          Resend code
        </Button>
      ) : null}
    </form>
  );
}
