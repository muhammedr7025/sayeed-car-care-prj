import { redirect } from "next/navigation";
import { auth } from "../../auth";
import { ReferClient } from "./refer-client";

/** `/refer` (REF-3) — server-gated on a real session (AUTH-3), same pattern
 *  as `/garage`: no session redirects to `/sign-in` before any referral data
 *  is ever fetched. */
export default async function ReferPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/sign-in");
  }
  return <ReferClient />;
}
