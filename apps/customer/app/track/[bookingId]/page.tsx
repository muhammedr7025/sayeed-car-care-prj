import { redirect } from "next/navigation";
import { auth } from "../../../auth";
import { TrackClient } from "./track-client";

/** `/track/[bookingId]` (TRK-1) — server-gated on a real session, same
 *  pattern as `/garage`/`/book`. No session redirects to `/sign-in`. */
export default async function TrackPage({ params }: { params: Promise<{ bookingId: string }> }) {
  const session = await auth();
  if (!session?.user) {
    redirect("/sign-in");
  }
  const { bookingId } = await params;
  return <TrackClient bookingId={bookingId} />;
}
