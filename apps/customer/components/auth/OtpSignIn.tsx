"use client";

import { useState } from "react";
import { PhoneForm } from "./PhoneForm";
import { OtpForm } from "./OtpForm";

export interface OtpSignInApi {
  requestOtp: (phoneE164: string) => Promise<{ challengeId: string }>;
  verifyOtp: (args: { challengeId: string; code: string }) => Promise<{ phone: string }>;
}

export interface OtpSignInProps {
  api: OtpSignInApi;
  /** Called with the confirmed E.164 phone once verification succeeds. */
  onVerified: (phoneE164: string) => void;
}

/**
 * Phone-OTP sign-in flow (PRD §8.1): phone step → code step → verified.
 * `api` is injected so the flow is testable without a network; the connected
 * version binds it to `auth.requestOtp` / `auth.verifyOtp`.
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
          onVerified(result.phone);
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
