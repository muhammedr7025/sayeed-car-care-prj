import { redirect } from "next/navigation";
import { auth } from "../../auth";
import { RoutePlanClient } from "./route-plan-client";

/** `/routes` (RTE-2) — server-gated on a real session (INF-3), same pattern
 *  as `/dispatch`: no session redirects to `/sign-in` before any route data
 *  is fetched. */
export default async function RoutesPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/sign-in");
  }
  return <RoutePlanClient />;
}
