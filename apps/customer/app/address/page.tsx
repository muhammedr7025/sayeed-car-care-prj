import { redirect } from "next/navigation";
import { auth } from "../../auth";
import { AddressClient } from "./address-client";

/** `/address` (LOC-3) — server-gated on a real session (AUTH-3); no session
 *  redirects to `/sign-in` before any address data is ever fetched. */
export default async function AddressPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/sign-in");
  }
  return <AddressClient />;
}
