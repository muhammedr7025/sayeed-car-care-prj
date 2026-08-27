"use client";

import { useEffect, useState } from "react";
import { Button } from "@sayyed/ui";
import type { ChecklistTemplate } from "@sayyed/types";
import { getTranslations, type MessageKey } from "@/i18n";

export interface ChecklistApi {
  getForJob: () => Promise<{
    template: ChecklistTemplate;
    completedStepKeys: string[];
    complete: boolean;
  }>;
  toggleStep: (args: { stepKey: string; completed: boolean }) => Promise<{
    completedStepKeys: string[];
    complete: boolean;
  }>;
  complete: () => Promise<{ durationMinutes: number }>;
}

export interface ChecklistPanelProps {
  /** `Job.startedAt` (JOB-3) — the timer's start; never client-editable. */
  startedAt: string;
  api: ChecklistApi;
  onCompleted?: (durationMinutes: number) => void;
  /** Injectable clock, defaults to `Date.now` — lets tests drive the ticking
   *  elapsed-time display deterministically. */
  now?: () => number;
}

function formatElapsed(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

function stepLabel(step: ChecklistTemplate["steps"][number], optionalSuffix: string): string {
  return step.required ? step.label : `${step.label} ${optionalSuffix}`;
}

/**
 * Per-job digital checklist + timer (JOB-4; PRD §9.2, §11.6). The timer runs
 * client-side purely for display — the number that actually lands on
 * `Job.durationMinutes` is computed server-side in `checklist.complete` from
 * the job's own `startedAt`, never from what this component ticks up to.
 * "Mark checklist complete" stays disabled until every required step is
 * checked; the server enforces the same rule independently
 * (`missingRequiredSteps`), so a disabled-button bypass still fails.
 */
export function ChecklistPanel({ startedAt, api, onCompleted, now = Date.now }: ChecklistPanelProps) {
  const t = getTranslations();
  const [template, setTemplate] = useState<ChecklistTemplate | null>(null);
  const [completedStepKeys, setCompletedStepKeys] = useState<string[]>([]);
  const [complete, setComplete] = useState(false);
  const [durationMinutes, setDurationMinutes] = useState<number | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(() =>
    Math.max(0, Math.floor((now() - Date.parse(startedAt)) / 1000))
  );
  const [error, setError] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .getForJob()
      .then((result) => {
        if (cancelled) return;
        setTemplate(result.template);
        setCompletedStepKeys(result.completedStepKeys);
        setComplete(result.complete);
      })
      .catch(() => {
        if (!cancelled) setError("checklist.loadError");
      });
    return () => {
      cancelled = true;
    };
  }, [api]);

  useEffect(() => {
    if (durationMinutes !== null) return;
    const interval = setInterval(() => {
      setElapsedSeconds(Math.max(0, Math.floor((now() - Date.parse(startedAt)) / 1000)));
    }, 1000);
    return () => clearInterval(interval);
  }, [startedAt, durationMinutes, now]);

  async function handleToggle(stepKey: string, checked: boolean) {
    setBusy(true);
    setError(null);
    try {
      const result = await api.toggleStep({ stepKey, completed: checked });
      setCompletedStepKeys(result.completedStepKeys);
      setComplete(result.complete);
    } catch {
      setError("checklist.toggleError");
    } finally {
      setBusy(false);
    }
  }

  async function handleComplete() {
    setBusy(true);
    setError(null);
    try {
      const result = await api.complete();
      setDurationMinutes(result.durationMinutes);
      onCompleted?.(result.durationMinutes);
    } catch {
      setError("checklist.completeError");
    } finally {
      setBusy(false);
    }
  }

  if (!template) {
    return error ? <p role="alert">{t(error)}</p> : <p role="status">{t("checklist.loading")}</p>;
  }

  const elapsedLabel = `${t("checklist.elapsed")} ${
    durationMinutes != null ? `${durationMinutes} min` : formatElapsed(elapsedSeconds)
  }`;

  return (
    <div>
      {error ? <p role="alert">{t(error)}</p> : null}
      <h2>{t("job.checklist")}</h2>
      <p aria-live="polite">{elapsedLabel}</p>
      <ul>
        {template.steps.map((step) => {
          const checked = completedStepKeys.includes(step.key);
          return (
            <li key={step.key}>
              <label htmlFor={`step-${step.key}`}>
                <input
                  id={`step-${step.key}`}
                  type="checkbox"
                  checked={checked}
                  disabled={busy || durationMinutes != null}
                  onChange={(event) => void handleToggle(step.key, event.target.checked)}
                />
                {stepLabel(step, t("checklist.optionalSuffix"))}
              </label>
            </li>
          );
        })}
      </ul>
      {durationMinutes != null ? (
        <p>{t("checklist.completedMessage")}</p>
      ) : (
        <Button type="button" onClick={() => void handleComplete()} disabled={busy || !complete}>
          {busy ? t("checklist.completing") : t("checklist.markComplete")}
        </Button>
      )}
    </div>
  );
}
