import { redirect } from "next/navigation";
import { auth } from "../../auth";
import { DispatchClient } from "./dispatch-client";

/** `/dispatch` (MGR-2) — server-gated on a real session (INF-3); no session
 *  redirects to `/sign-in` before any dispatch data is fetched. */
export default async function DispatchPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/sign-in");
  }
  return <DispatchClient />;
}
