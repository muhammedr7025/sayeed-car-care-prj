import { redirect } from "next/navigation";
import { auth } from "../../auth";
import { GarageClient } from "./garage-client";

/** `/garage` (VEH-1) — server-gated on a real session (AUTH-3); no session
 *  redirects to `/sign-in` before any garage data is ever fetched. */
export default async function GaragePage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/sign-in");
  }
  return <GarageClient />;
}
