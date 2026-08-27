import { redirect } from "next/navigation";
import { auth } from "../../auth";
import { CheckInClient } from "./check-in-client";

/** `/check-in` (WKR-1) — server-gated on a real session; a signed-in session
 *  here is always an admin-provisioned worker (no other role can ever sign
 *  in to this portal). No session redirects to `/sign-in`. */
export default async function CheckInPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/sign-in");
  }
  return <CheckInClient />;
}
