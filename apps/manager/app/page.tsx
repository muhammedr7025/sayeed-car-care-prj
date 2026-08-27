import { redirect } from "next/navigation";
import { auth } from "../auth";
import { DashboardClient } from "./dashboard-client";

/** `/` (MGR-1) — server-gated on a real session (INF-3); no session
 *  redirects to `/sign-in` before any dashboard data is ever fetched. */
export default async function HomePage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/sign-in");
  }
  return <DashboardClient />;
}
