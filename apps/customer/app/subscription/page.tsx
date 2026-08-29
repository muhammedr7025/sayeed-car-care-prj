import { redirect } from "next/navigation";
import { auth } from "../../auth";
import { SubscriptionClient } from "./subscription-client";

/** `/subscription` (SUB-7) — server-gated on a real session (AUTH-3), same
 *  pattern as `/garage`: no session redirects to `/sign-in` before any
 *  subscription data is ever fetched. */
export default async function SubscriptionPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/sign-in");
  }
  return <SubscriptionClient />;
}
