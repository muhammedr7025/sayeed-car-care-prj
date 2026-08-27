import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { appRouter } from "@sayyed/api";
import { createBaseContext } from "@sayyed/api/context";

export const runtime = "nodejs";

function handler(req: Request) {
  return fetchRequestHandler({
    endpoint: "/api/trpc",
    req,
    router: appRouter,
    createContext: () => createBaseContext(req),
  });
}

export { handler as GET, handler as POST };
