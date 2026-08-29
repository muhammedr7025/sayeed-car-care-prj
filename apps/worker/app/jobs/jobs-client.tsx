"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@sayyed/ui";
import { useTRPC } from "../../lib/trpc";
import { getTranslations } from "@/i18n";
import { JobActions } from "../../components/job/JobActions";
import { browserGeolocator } from "../../lib/geolocation";
import { browserHasher } from "../../lib/sha256";
import { putObject } from "../../lib/uploader";
import { useOfflineQueue } from "../../lib/use-offline-queue";

/** Today's job queue (PRD §9.1, §9.2; JOB-1) — every card comes straight
 *  from `job.queue`, already masked; this view never sees a raw phone
 *  number. Calling the customer only ever sends `callProxyToken`. "Manage"
 *  opens `JobActions` (JOB-2/JOB-3: navigate, arrive, before-photos, start
 *  job) for that one job. */
export function JobsClient() {
  const t = getTranslations();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const jobs = useQuery(trpc.job.queue.queryOptions({}));
  const call = useMutation(trpc.job.callCustomer.mutationOptions());
  const startNavigation = useMutation(trpc.job.startNavigation.mutationOptions());
  const arrive = useMutation(trpc.job.arrive.mutationOptions());
  const uploadBeforePhoto = useMutation(trpc.job.uploadBeforePhoto.mutationOptions());
  const createUploadUrl = useMutation(trpc.media.createUploadUrl.mutationOptions());
  const startWork = useMutation(trpc.job.startWork.mutationOptions());
  const toggleChecklistStep = useMutation(trpc.checklist.toggleStep.mutationOptions());
  const completeChecklist = useMutation(trpc.checklist.complete.mutationOptions());
  const logConsumableUsage = useMutation(trpc.consumable.logUsage.mutationOptions());
  const raiseAdditionalWork = useMutation(trpc.additionalWork.raise.mutationOptions());
  const uploadAfterPhoto = useMutation(trpc.job.uploadAfterPhoto.mutationOptions());
  const requestSignOffOtp = useMutation(trpc.job.requestSignOffOtp.mutationOptions());
  const signOff = useMutation(trpc.job.signOff.mutationOptions());
  const completeJob = useMutation(trpc.job.complete.mutationOptions());
  const [managingJobId, setManagingJobId] = useState<string | null>(null);

  // JOB-6 — the four job-stepper transitions survive a dead signal: each is
  // idempotent server-side, so on an offline failure it's persisted and
  // replayed on reconnect while the UI advances optimistically.
  const offline = useOfflineQueue({
    "job.startNavigation": (p) => startNavigation.mutateAsync(p as { jobId: string }),
    "job.arrive": (p) => arrive.mutateAsync(p as { jobId: string; geo: { lat: number; lng: number } }),
    "job.startWork": (p) => startWork.mutateAsync(p as { jobId: string }),
    "job.complete": (p) => completeJob.mutateAsync(p as { jobId: string }),
  });

  if (jobs.isLoading) {
    return (
      <main className="portal">
        <p role="status">{t("jobs.loading")}</p>
      </main>
    );
  }
  if (jobs.error) {
    return (
      <main className="portal">
        <p role="alert">{t("jobs.loadError")}</p>
      </main>
    );
  }

  const cards = jobs.data ?? [];

  return (
    <main className="portal">
      <h1>{t("jobs.title")}</h1>
      {offline.pendingCount > 0 ? (
        <p role="status">
          {t("jobs.pendingSync")}{" "}
          <button type="button" onClick={() => void offline.flushNow()}>
            {t("jobs.syncNow")}
          </button>
        </p>
      ) : null}
      {cards.length === 0 ? (
        <p>{t("jobs.empty")}</p>
      ) : (
        <ul aria-label={t("jobs.title")}>
          {cards.map((jobCard) => (
            <li key={jobCard.jobId}>
              <p>
                <strong>{jobCard.customer.displayName}</strong> · {jobCard.customer.maskedPhone}
              </p>
              <p>
                {jobCard.vehicle.makeModel} · {jobCard.vehicle.plateMasked}
              </p>
              <p>{jobCard.addressLine}</p>
              <a href={jobCard.mapDeepLink} target="_blank" rel="noreferrer">
                {t("jobs.navigate")}
              </a>
              <Button
                type="button"
                onClick={() => call.mutate({ callProxyToken: jobCard.customer.callProxyToken })}
              >
                {t("jobs.call")}
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setManagingJobId(managingJobId === jobCard.jobId ? null : jobCard.jobId)}
              >
                {managingJobId === jobCard.jobId ? t("jobs.close") : t("jobs.manage")}
              </Button>

              {managingJobId === jobCard.jobId ? (
                <JobActions
                  status={jobCard.status}
                  geolocator={browserGeolocator}
                  hasher={browserHasher}
                  api={{
                    startNavigation: () =>
                      offline.runOrQueue(
                        { id: `${jobCard.jobId}:job.startNavigation`, path: "job.startNavigation", payload: { jobId: jobCard.jobId }, optimistic: { status: "EN_ROUTE" as const } },
                        async () => ({ status: (await startNavigation.mutateAsync({ jobId: jobCard.jobId })).status }),
                      ),
                    arrive: (geo) =>
                      offline.runOrQueue(
                        { id: `${jobCard.jobId}:job.arrive`, path: "job.arrive", payload: { jobId: jobCard.jobId, geo }, optimistic: { status: "ARRIVED" as const } },
                        async () => ({ status: (await arrive.mutateAsync({ jobId: jobCard.jobId, geo })).status }),
                      ),
                    uploadBeforePhoto: async ({ angle, file, sha256, capturedAt }) => {
                      const { uploadUrl, storageKey } = await createUploadUrl.mutateAsync({
                        purpose: "JOB_PHOTO",
                        jobId: jobCard.jobId,
                        kind: "BEFORE",
                        angle,
                        sha256,
                        contentType: file.type,
                      });
                      await putObject(uploadUrl, file);
                      return uploadBeforePhoto.mutateAsync({ jobId: jobCard.jobId, angle, storageKey, sha256, capturedAt });
                    },
                    startWork: () =>
                      offline.runOrQueue(
                        { id: `${jobCard.jobId}:job.startWork`, path: "job.startWork", payload: { jobId: jobCard.jobId }, optimistic: { status: "IN_PROGRESS" as const } },
                        async () => ({ status: (await startWork.mutateAsync({ jobId: jobCard.jobId })).status }),
                      ),
                  }}
                  onStatusChanged={() => {
                    void jobs.refetch();
                  }}
                  {...(jobCard.startedAt ? { startedAt: jobCard.startedAt } : {})}
                  checklistApi={{
                    getForJob: () =>
                      queryClient.fetchQuery(trpc.checklist.getForJob.queryOptions({ jobId: jobCard.jobId })),
                    toggleStep: (args) => toggleChecklistStep.mutateAsync({ jobId: jobCard.jobId, ...args }),
                    complete: () => completeChecklist.mutateAsync({ jobId: jobCard.jobId }),
                  }}
                  consumableApi={{
                    forJob: () =>
                      queryClient.fetchQuery(trpc.consumable.forJob.queryOptions({ jobId: jobCard.jobId })),
                    logUsage: (args) => logConsumableUsage.mutateAsync({ jobId: jobCard.jobId, ...args }),
                  }}
                  raiseAdditionalWorkApi={{
                    upsellCatalog: () =>
                      queryClient.fetchQuery(trpc.additionalWork.upsellCatalog.queryOptions()),
                    raise: (args) => raiseAdditionalWork.mutateAsync({ jobId: jobCard.jobId, ...args }),
                  }}
                  handoverApi={{
                    uploadAfterPhoto: async ({ angle, file, sha256, capturedAt }) => {
                      const { uploadUrl, storageKey } = await createUploadUrl.mutateAsync({
                        purpose: "JOB_PHOTO",
                        jobId: jobCard.jobId,
                        kind: "AFTER",
                        angle,
                        sha256,
                        contentType: file.type,
                      });
                      await putObject(uploadUrl, file);
                      return uploadAfterPhoto.mutateAsync({ jobId: jobCard.jobId, angle, storageKey, sha256, capturedAt });
                    },
                    requestSignOffOtp: () => requestSignOffOtp.mutateAsync({ jobId: jobCard.jobId }),
                    signOff: async (args) => {
                      if (args.method === "OTP") {
                        return signOff.mutateAsync({
                          jobId: jobCard.jobId,
                          method: "OTP",
                          challengeId: args.challengeId,
                          code: args.code,
                        });
                      }
                      const { uploadUrl, storageKey } = await createUploadUrl.mutateAsync({
                        purpose: "SIGNATURE",
                        jobId: jobCard.jobId,
                        sha256: args.sha256,
                        contentType: args.file.type,
                      });
                      await putObject(uploadUrl, args.file);
                      return signOff.mutateAsync({ jobId: jobCard.jobId, method: "SIGNATURE", storageKey });
                    },
                    complete: () =>
                      offline.runOrQueue(
                        { id: `${jobCard.jobId}:job.complete`, path: "job.complete", payload: { jobId: jobCard.jobId }, optimistic: { status: "COMPLETED" as const } },
                        async () => ({ status: (await completeJob.mutateAsync({ jobId: jobCard.jobId })).status }),
                      ),
                  }}
                />
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
