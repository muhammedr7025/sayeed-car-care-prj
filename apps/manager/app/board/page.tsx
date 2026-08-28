import { redirect } from "next/navigation";
import { auth } from "../../auth";
import { BoardClient } from "./board-client";

/** `/board` (MGR-4) — server-gated on a real session (INF-3); no session
 *  redirects to `/sign-in` before any board data is fetched. */
export default async function BoardPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/sign-in");
  }
  return <BoardClient />;
}
