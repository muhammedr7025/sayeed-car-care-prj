"use client";

import { useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { Button } from "@sayyed/ui";
import { useTRPC } from "../../lib/trpc";
import { OtpSignIn } from "../../components/auth/OtpSignIn";

/**
 * Phone-OTP sign-in route (PRD §8.1). `auth.verifyOtp` consumes the code and
 * hands back a short-lived `verifiedToken`; that token — not the code again —
 * is what signs the session in via Auth.js's Credentials provider (AUTH-3).
 */
export default function SignInPage() {
  const trpc = useTRPC();
  const router = useRouter();
  const requestOtp = useMutation(trpc.auth.requestOtp.mutationOptions());
  const verifyOtp = useMutation(trpc.auth.verifyOtp.mutationOptions());
  const verifiedTokenRef = useRef<string | null>(null);

  return (
    <main className="portal">
      <h1>Sign in</h1>
      <p>We will text you a one-time code.</p>
      <OtpSignIn
        api={{
          requestOtp: (phone) => requestOtp.mutateAsync({ phone }),
          verifyOtp: async (args) => {
            const result = await verifyOtp.mutateAsync(args);
            verifiedTokenRef.current = "verifiedToken" in result ? (result.verifiedToken ?? null) : null;
            return result;
          },
        }}
        onVerified={async () => {
          if (verifiedTokenRef.current) {
            await signIn("verified-phone", { verifiedToken: verifiedTokenRef.current, redirect: false });
          }
          router.push("/");
        }}
      />

      <p>Already have an account with an email on file?</p>
      <Button type="button" variant="ghost" onClick={() => void signIn("google", { redirectTo: "/" })}>
        Continue with Google
      </Button>
    </main>
  );
}
