import NextAuth, { type Session } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import type { JWT } from "next-auth/jwt";
import type { Role } from "@sayyed/types";
import { authorizeVerifiedPhone } from "./lib/verified-phone-login";
import { resolveGoogleAccountLink, type GoogleProfile } from "./lib/google-account-link";

declare module "next-auth" {
  interface Session {
    user: { id: string; role: Role; zoneIds: string[]; phone: string };
  }
  interface User {
    role: Role;
    zoneIds: string[];
    phone: string;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    userId?: string;
    role?: Role;
    zoneIds?: string[];
    phone?: string;
  }
}

// Referenced so the import above isn't elided before the augmentation below
// is applied by some bundler/TS configurations.
export type { JWT };

/**
 * Customer Portal session issuance (PRD §8.1, §9.1; AUTH-3). The Credentials
 * provider never re-checks the OTP code — `auth.verifyOtp` already consumed
 * it — it trusts the short-lived `verifiedToken` that mutation minted
 * instead (see `authorizeVerifiedPhone`). A verified phone with no existing
 * account is auto-provisioned as a `customer` — the only self-service role
 * (non-negotiable-adjacent: staff accounts are admin-provisioned, WKR-1).
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt" },
  pages: { signIn: "/sign-in" },
  providers: [
    Credentials({
      id: "verified-phone",
      name: "Phone",
      credentials: { verifiedToken: { label: "Verified token", type: "text" } },
      authorize: (credentials) => authorizeVerifiedPhone(credentials),
    }),
    // AUTH-4 — optional social login. Never a signup path: it only ever
    // links to an existing phone-verified customer, matched by verified
    // email (see `signIn` below). Rendered as a "Continue with Google"
    // button; inert until GOOGLE_CLIENT_ID/SECRET are actually configured.
    Google({
      clientId: process.env["GOOGLE_CLIENT_ID"] ?? "",
      clientSecret: process.env["GOOGLE_CLIENT_SECRET"] ?? "",
    }),
  ],
  callbacks: {
    async signIn({ user, account, profile }) {
      if (account?.provider !== "google") return true;
      const linked = await resolveGoogleAccountLink(profile as GoogleProfile | undefined);
      if (!linked) return false;
      // No adapter is configured (JWT strategy) — Auth.js passes this same
      // `user` object straight through to the `jwt` callback below, so
      // stamping our domain fields here is how `jwt` picks them up.
      Object.assign(user, linked);
      return true;
    },
    jwt({ token, user }) {
      if (user) {
        token.userId = user.id;
        token.role = user.role;
        token.zoneIds = user.zoneIds;
        token.phone = user.phone;
      }
      return token;
    },
    session(params) {
      // The core callback param type intersects the JWT- and database-strategy
      // shapes (rather than a discriminated union), which widens `session.user`
      // to include `AdapterUser`'s fields even though we only ever use the JWT
      // strategy. Re-typing `session` against our clean augmentation avoids that.
      const session = params.session as Session;
      const { token } = params;
      if (token.userId && token.role) {
        session.user = {
          id: token.userId,
          role: token.role,
          zoneIds: token.zoneIds ?? [],
          phone: token.phone ?? "",
        };
      }
      return session;
    },
  },
});
