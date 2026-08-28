import { redirect } from "next/navigation";
import { auth } from "../../auth";
import { ConsumablesClient } from "./consumables-client";

/** `/consumables` (WKR-2) — server-gated on a real session (INF-3); no
 *  session redirects to `/sign-in` before any usage data is fetched. */
export default async function ConsumablesPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/sign-in");
  }
  return <ConsumablesClient />;
}
