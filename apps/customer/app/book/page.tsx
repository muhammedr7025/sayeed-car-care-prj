import { redirect } from "next/navigation";
import { auth } from "../../auth";
import { BookClient } from "./book-client";

/** `/book` (BOOK-2) — server-gated on a real session (AUTH-3), same pattern
 *  as `/garage`: no session redirects to `/sign-in` before any booking data
 *  is ever fetched. */
export default async function BookPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/sign-in");
  }
  return <BookClient />;
}
