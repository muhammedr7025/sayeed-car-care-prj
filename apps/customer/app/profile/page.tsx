import { redirect } from "next/navigation";
import { auth } from "../../auth";
import { ProfileClient } from "./profile-client";

/** `/profile` (PROF-1) — server-gated on a real session (AUTH-3); no session
 *  redirects to `/sign-in` before any profile data is fetched. */
export default async function ProfilePage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/sign-in");
  }
  return <ProfileClient />;
}
