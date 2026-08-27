import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { appRouter } from "@sayyed/api";
import { createBaseContext } from "@sayyed/api/context";

export const runtime = "nodejs";

// TODO(WKR-1): resolve this portal's own admin-provisioned-OTP session (no
// public signup) and pass it to `createBaseContext`, same as AUTH-3 did for
// the Customer Portal.
function handler(req: Request) {
  return fetchRequestHandler({
    endpoint: "/api/trpc",
    req,
    router: appRouter,
    createContext: () => createBaseContext(),
  });
}

export { handler as GET, handler as POST };
