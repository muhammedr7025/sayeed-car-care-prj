"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { useTRPC } from "../../lib/trpc";
import { OtpSignIn } from "../../components/auth/OtpSignIn";
import { getTranslations } from "@/i18n";

/**
 * Worker Portal sign-in route (PRD §9.1; WKR-1). `auth.verifyOtp` is the same
 * shared procedure the Customer Portal uses — the "no public signup"
 * boundary lives entirely in this portal's own Credentials provider
 * (`authorizeVerifiedPhone`), which never auto-creates a `worker` account. A
 * correct OTP from an unprovisioned phone still fails to sign in here.
 */
export default function SignInPage() {
  const t = getTranslations();
  const trpc = useTRPC();
  const router = useRouter();
  const requestOtp = useMutation(trpc.auth.requestOtp.mutationOptions());
  const verifyOtp = useMutation(trpc.auth.verifyOtp.mutationOptions());
  const [signInError, setSignInError] = useState<string | null>(null);

  return (
    <main className="portal">
      {signInError ? <p role="alert">{signInError}</p> : null}
      <OtpSignIn
        api={{
          requestOtp: (phone) => requestOtp.mutateAsync({ phone }),
          verifyOtp: (args) => verifyOtp.mutateAsync(args),
        }}
        onVerified={async (result) => {
          setSignInError(null);
          if (!("verifiedToken" in result) || !result.verifiedToken) {
            setSignInError(t("signIn.genericError"));
            return;
          }
          const signInResult = await signIn("verified-phone", {
            verifiedToken: result.verifiedToken,
            redirect: false,
          });
          if (signInResult?.error) {
            setSignInError(t("signIn.notProvisioned"));
            return;
          }
          router.push("/");
        }}
      />
    </main>
  );
}
