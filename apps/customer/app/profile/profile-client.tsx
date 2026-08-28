"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useTRPC } from "../../lib/trpc";
import { ProfileForm } from "../../components/profile/ProfileForm";

/** The connected profile view (PROF-1) — `/profile` renders this once `auth()`
 *  has confirmed a session. A successful save refetches `profile.get` so the
 *  form's baseline is always the server's own view. */
export function ProfileClient() {
  const trpc = useTRPC();
  const profile = useQuery(trpc.profile.get.queryOptions());
  const updateProfile = useMutation(trpc.profile.update.mutationOptions());

  return (
    <main className="portal">
      <h1>Your profile</h1>

      {profile.isLoading ? <p role="status">Loading your profile…</p> : null}
      {profile.error ? <p role="alert">Could not load your profile. Please try again.</p> : null}
      {profile.data ? (
        <>
          <dl>
            <dt>Phone</dt>
            <dd>{profile.data.phone}</dd>
          </dl>
          <ProfileForm
            initial={{ fullName: profile.data.fullName, email: profile.data.email ?? null }}
            onSave={async (patch) => {
              await updateProfile.mutateAsync(patch);
              await profile.refetch();
            }}
          />
        </>
      ) : null}
    </main>
  );
}
