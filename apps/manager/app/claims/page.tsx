import { redirect } from "next/navigation";
import { auth } from "../../auth";
import { ClaimsClient } from "./claims-client";

/** `/claims` (CLAIM-7) — server-gated on a real session (INF-3); no session
 *  redirects to `/sign-in` before any claims data is fetched. */
export default async function ClaimsPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/sign-in");
  }
  return <ClaimsClient />;
}
