import { redirect } from "next/navigation";
import { auth } from "../../auth";
import { StaffPerformanceClient } from "./staff-performance-client";

/** `/staff-performance` (PERF-2) — server-gated on a real session (INF-3),
 *  same pattern as `/dispatch`: no session redirects to `/sign-in` before
 *  any performance data is fetched. */
export default async function StaffPerformancePage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/sign-in");
  }
  return <StaffPerformanceClient />;
}
