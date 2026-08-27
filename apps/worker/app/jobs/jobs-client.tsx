"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@sayyed/ui";
import { useTRPC } from "../../lib/trpc";
import { getTranslations } from "@/i18n";

/** Today's job queue (PRD §9.1, §9.2; JOB-1) — every card comes straight
 *  from `job.queue`, already masked; this view never sees a raw phone
 *  number. Calling the customer only ever sends `callProxyToken`. */
export function JobsClient() {
  const t = getTranslations();
  const trpc = useTRPC();
  const jobs = useQuery(trpc.job.queue.queryOptions({}));
  const call = useMutation(trpc.job.callCustomer.mutationOptions());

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
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
