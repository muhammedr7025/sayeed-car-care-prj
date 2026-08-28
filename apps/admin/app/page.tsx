import { redirect } from "next/navigation";
import { auth } from "../auth";
import { AdminConsole } from "./admin-console";

/** `/` (ADM-1/2/4/5) — server-gated on a real admin/super_admin session
 *  (INF-3); no session redirects to `/sign-in` before any data is fetched. */
export default async function HomePage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/sign-in");
  }
  return <AdminConsole />;
}
