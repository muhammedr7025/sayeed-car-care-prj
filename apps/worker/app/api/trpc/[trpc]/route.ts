import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { appRouter } from "@sayyed/api";
import { createBaseContext } from "@sayyed/api/context";
import { auth } from "../../../../auth";

export const runtime = "nodejs";

function handler(req: Request) {
  return fetchRequestHandler({
    endpoint: "/api/trpc",
    req,
    router: appRouter,
    createContext: async () => createBaseContext(await auth()),
  });
}

export { handler as GET, handler as POST };
