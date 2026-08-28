"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@sayyed/ui";

export interface ProfileFormValues {
  fullName: string;
  email: string | null;
}

export interface ProfileFormProps {
  initial: ProfileFormValues;
  onSave: (patch: { fullName?: string; email?: string | null }) => Promise<void> | void;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** PROF-1 — edit the signed-in customer's name / email. Save is disabled until
 *  a field actually differs from the last-saved value (dirty state) and every
 *  field is valid; a server error (e.g. email already taken) is surfaced inline
 *  and leaves the form dirty so the user can retry. */
export function ProfileForm({ initial, onSave }: ProfileFormProps) {
  const [baseline, setBaseline] = useState(initial);
  const [name, setName] = useState(initial.fullName);
  const [email, setEmail] = useState(initial.email ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const nameTrimmed = name.trim();
  const emailTrimmed = email.trim();
  const baselineEmail = baseline.email ?? "";

  const nameChanged = nameTrimmed !== baseline.fullName;
  const emailChanged = emailTrimmed !== baselineEmail;
  const dirty = nameChanged || emailChanged;

  const nameValid = nameTrimmed !== "";
  const emailValid = emailTrimmed === "" || EMAIL_RE.test(emailTrimmed);
  const emailFormatError = emailTrimmed !== "" && !emailValid;

  const canSave = dirty && nameValid && emailValid && !busy;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave) return;
    const patch: { fullName?: string; email?: string | null } = {};
    if (nameChanged) patch.fullName = nameTrimmed;
    if (emailChanged) patch.email = emailTrimmed === "" ? null : emailTrimmed;

    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await onSave(patch);
      setBaseline({ fullName: nameChanged ? nameTrimmed : baseline.fullName, email: emailChanged ? (emailTrimmed === "" ? null : emailTrimmed) : baseline.email });
      setName(nameChanged ? nameTrimmed : name);
      setEmail(emailChanged ? emailTrimmed : email);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your profile. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <label htmlFor="pf-name">Full name</label>
      <input
        id="pf-name"
        value={name}
        onChange={(event) => {
          setName(event.target.value);
          setSaved(false);
        }}
      />

      <label htmlFor="pf-email">Email (optional)</label>
      <input
        id="pf-email"
        type="email"
        value={email}
        onChange={(event) => {
          setEmail(event.target.value);
          setSaved(false);
        }}
      />

      {emailFormatError ? <p role="alert">Enter a valid email address, or leave it blank.</p> : null}
      {error ? <p role="alert">{error}</p> : null}
      {saved && !dirty ? <p role="status">Profile saved.</p> : null}

      <Button type="submit" disabled={!canSave}>
        {busy ? "Saving…" : "Save changes"}
      </Button>
    </form>
  );
}
