"use client";

import { useState } from "react";
import { PhoneForm } from "./PhoneForm";
import { OtpForm } from "./OtpForm";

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

/**
 * Phone-OTP sign-in flow (INF-3): phone step → code step → verified. `api`
 * is injected so the flow is testable without a network; the connected
 * version binds it to `auth.requestOtp` / `auth.verifyOtp`. Whether the
 * phone is actually a provisioned manager account is decided by the
 * Credentials provider (`authorizeVerifiedPhone`), one layer up, never
 * here — no public signup.
 */
export function OtpSignIn({ api, onVerified }: OtpSignInProps) {
  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [phone, setPhone] = useState("");
  const [challengeId, setChallengeId] = useState("");

  if (step === "otp") {
    return (
      <OtpForm
        phone={phone}
        onSubmit={async (code) => {
          const result = await api.verifyOtp({ challengeId, code });
          onVerified(result);
        }}
        onResend={async () => {
          const { challengeId: next } = await api.requestOtp(phone);
          setChallengeId(next);
        }}
      />
    );
  }

  return (
    <PhoneForm
      onSubmit={async (phoneE164) => {
        const { challengeId: id } = await api.requestOtp(phoneE164);
        setPhone(phoneE164);
        setChallengeId(id);
        setStep("otp");
      }}
    />
  );
}
