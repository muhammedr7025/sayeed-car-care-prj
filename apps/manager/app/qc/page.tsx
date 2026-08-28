import { redirect } from "next/navigation";
import { auth } from "../../auth";
import { QcClient } from "./qc-client";

/** `/qc` (MGR-3) — server-gated on a real session (INF-3); no session
 *  redirects to `/sign-in` before any QC data is fetched. */
export default async function QcPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/sign-in");
  }
  return <QcClient />;
}
