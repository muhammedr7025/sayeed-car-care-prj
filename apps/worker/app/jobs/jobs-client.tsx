"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@sayyed/ui";
import { useTRPC } from "../../lib/trpc";
import { getTranslations } from "@/i18n";
import { JobActions } from "../../components/job/JobActions";
import { browserGeolocator } from "../../lib/geolocation";
import { browserHasher } from "../../lib/sha256";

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
  const startWork = useMutation(trpc.job.startWork.mutationOptions());
  const toggleChecklistStep = useMutation(trpc.checklist.toggleStep.mutationOptions());
  const completeChecklist = useMutation(trpc.checklist.complete.mutationOptions());
  const uploadAfterPhoto = useMutation(trpc.job.uploadAfterPhoto.mutationOptions());
  const requestSignOffOtp = useMutation(trpc.job.requestSignOffOtp.mutationOptions());
  const signOff = useMutation(trpc.job.signOff.mutationOptions());
  const completeJob = useMutation(trpc.job.complete.mutationOptions());
  const [managingJobId, setManagingJobId] = useState<string | null>(null);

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
                    startNavigation: async () => {
                      const result = await startNavigation.mutateAsync({ jobId: jobCard.jobId });
                      return { status: result.status };
                    },
                    arrive: async (geo) => {
                      const result = await arrive.mutateAsync({ jobId: jobCard.jobId, geo });
                      return { status: result.status };
                    },
                    uploadBeforePhoto: (args) =>
                      uploadBeforePhoto.mutateAsync({ jobId: jobCard.jobId, ...args }),
                    startWork: async () => {
                      const result = await startWork.mutateAsync({ jobId: jobCard.jobId });
                      return { status: result.status };
                    },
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
                  handoverApi={{
                    uploadAfterPhoto: (args) => uploadAfterPhoto.mutateAsync({ jobId: jobCard.jobId, ...args }),
                    requestSignOffOtp: () => requestSignOffOtp.mutateAsync({ jobId: jobCard.jobId }),
                    signOff: (args) => signOff.mutateAsync({ jobId: jobCard.jobId, ...args }),
                    complete: async () => {
                      const result = await completeJob.mutateAsync({ jobId: jobCard.jobId });
                      return { status: result.status };
                    },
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
