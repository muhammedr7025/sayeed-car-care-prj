"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useTRPC } from "../../lib/trpc";
import { OtpSignIn } from "../../components/auth/OtpSignIn";

/** Phone-OTP sign-in route (PRD §8.1). */
export default function SignInPage() {
  const trpc = useTRPC();
  const router = useRouter();
  const requestOtp = useMutation(trpc.auth.requestOtp.mutationOptions());
  const verifyOtp = useMutation(trpc.auth.verifyOtp.mutationOptions());

  return (
    <main className="portal">
      <h1>Sign in</h1>
      <p>We will text you a one-time code.</p>
      <OtpSignIn
        api={{
          requestOtp: (phone) => requestOtp.mutateAsync({ phone }),
          verifyOtp: (args) => verifyOtp.mutateAsync(args),
        }}
        onVerified={() => router.push("/")}
      />
    </main>
  );
}
