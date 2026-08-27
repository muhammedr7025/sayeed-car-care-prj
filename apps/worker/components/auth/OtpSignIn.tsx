"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@sayyed/ui";
import { getTranslations } from "@/i18n";

const TEN_DIGIT_MOBILE = /^[6-9]\d{9}$/;
const SIX_DIGIT_CODE = /^\d{6}$/;

export interface VerifyOtpResult {
  phone: string;
  verified: true;
  verifiedToken?: string;
}

export interface OtpSignInApi {
  requestOtp: (phoneE164: string) => Promise<{ challengeId: string }>;
  verifyOtp: (args: { challengeId: string; code: string }) => Promise<VerifyOtpResult>;
}

export interface OtpSignInProps {
  api: OtpSignInApi;
  /** The full `verifyOtp` result — the connected page needs `verifiedToken`
   *  to sign the session in via Auth.js's Credentials provider. */
  onVerified: (result: VerifyOtpResult) => void;
}

function maskPhone(phone: string): string {
  return `•••• •• ${phone.replace(/\D/g, "").slice(-4)}`;
}

/**
 * Admin-provisioned phone-OTP sign-in (PRD §9.1; WKR-1) — no self-signup:
 * this component only requests/verifies a code, exactly like the Customer
 * Portal's; whether the phone is actually a provisioned worker account is
 * decided by the Credentials provider (`authorizeVerifiedPhone`), one layer
 * up, never here. Every string routes through the i18n layer (en/kn/hi,
 * PRD §13).
 */
export function OtpSignIn({ api, onVerified }: OtpSignInProps) {
  const t = getTranslations();
  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [digits, setDigits] = useState("");
  const [phone, setPhone] = useState("");
  const [challengeId, setChallengeId] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const phoneValid = TEN_DIGIT_MOBILE.test(digits);
  const codeValid = SIX_DIGIT_CODE.test(code);

  async function handlePhoneSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!phoneValid || busy) return;
    setBusy(true);
    setError(null);
    try {
      const e164 = `+91${digits}`;
      const { challengeId: id } = await api.requestOtp(e164);
      setPhone(e164);
      setChallengeId(id);
      setStep("otp");
    } catch (err) {
      setError(err instanceof Error ? err.message : t("signIn.sendError"));
    } finally {
      setBusy(false);
    }
  }

  async function handleCodeSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!codeValid || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api.verifyOtp({ challengeId, code });
      onVerified(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("signIn.verifyError"));
    } finally {
      setBusy(false);
    }
  }

  async function handleResend() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const { challengeId: id } = await api.requestOtp(phone);
      setChallengeId(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("signIn.sendError"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <h1>{t("signIn.title")}</h1>
      <p>{t("signIn.subtitle")}</p>
      {error ? <p role="alert">{error}</p> : null}

      {step === "phone" ? (
        <form onSubmit={handlePhoneSubmit} noValidate>
          <label htmlFor="wk-phone">{t("signIn.phoneLabel")}</label>
          <input
            id="wk-phone"
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            value={digits}
            maxLength={10}
            onChange={(event) => setDigits(event.target.value.replace(/\D/g, "").slice(0, 10))}
          />
          {digits !== "" && !phoneValid ? <p role="alert">{t("signIn.invalidPhone")}</p> : null}
          <Button type="submit" disabled={!phoneValid || busy}>
            {busy ? t("signIn.sendingCode") : t("signIn.sendCode")}
          </Button>
        </form>
      ) : (
        <form onSubmit={handleCodeSubmit} noValidate>
          <p>
            {t("signIn.sentCodeTo")} <strong>{maskPhone(phone)}</strong>
          </p>
          <label htmlFor="wk-code">{t("signIn.codeLabel")}</label>
          <input
            id="wk-code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            maxLength={6}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
          />
          {code !== "" && !codeValid ? <p role="alert">{t("signIn.invalidCode")}</p> : null}
          <Button type="submit" disabled={!codeValid || busy}>
            {busy ? t("signIn.verifying") : t("signIn.verify")}
          </Button>
          <Button type="button" variant="ghost" onClick={() => void handleResend()} disabled={busy}>
            {t("signIn.resend")}
          </Button>
        </form>
      )}
    </div>
  );
}
