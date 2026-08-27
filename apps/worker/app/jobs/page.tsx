import { redirect } from "next/navigation";
import { auth } from "../../auth";
import { JobsClient } from "./jobs-client";

/** `/jobs` (JOB-1) — server-gated on a real session, same pattern as
 *  `/check-in`. No session redirects to `/sign-in`. */
export default async function JobsPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/sign-in");
  }
  return <JobsClient />;
}
