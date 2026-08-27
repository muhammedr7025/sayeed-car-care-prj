import NextAuth, { type Session } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import type { JWT } from "next-auth/jwt";
import type { Role } from "@sayyed/types";
import { authorizeVerifiedPhone } from "./lib/verified-phone-login";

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
 * Admin Portal session issuance (INF-3). No public signup — the Credentials
 * provider only ever resolves an *existing* `admin`/`super_admin` `User`
 * (see `authorizeVerifiedPhone`/`resolveAdminFromVerifiedToken`); a phone
 * with no provisioned account fails to sign in exactly like a wrong code
 * would, never auto-creating one. Session carries `role` — which of the two
 * admin tiers the account is — and `zoneIds` (usually empty; admins aren't
 * zone-scoped the way managers are), same shape as every other portal's
 * session (non-negotiable #4: fully separate Auth.js configs).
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
  ],
  callbacks: {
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
      // The core callback param type intersects the JWT- and
      // database-strategy shapes even though we only ever use the JWT
      // strategy — same cast as every other portal's auth.ts.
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
