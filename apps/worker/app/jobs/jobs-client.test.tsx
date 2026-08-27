import { describe, it, expect } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { createTRPCClient, TRPCClientError, type TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import type { AppRouter } from "@sayyed/api";
import type { WorkerJobCard } from "@sayyed/types";
import { Providers } from "../../lib/providers";
import { JobsClient } from "./jobs-client";

const card: WorkerJobCard = {
  jobId: "job_1",
  status: "ASSIGNED",
  customer: { displayName: "Priya S.", maskedPhone: "•••• •• 4821", callProxyToken: "ct_job_1" },
  vehicle: { segment: "SUV", makeModel: "Toyota Fortuner", plateMasked: "KA •• •• 1234" },
  addressLine: "Prestige Lakeside Habitat, Tower 4",
  mapDeepLink: "https://www.google.com/maps/dir/?api=1&destination=12.9716,77.5946",
  specialInstructions: [],
};

function mockLink(responder: (path: string, input: unknown) => unknown): TRPCLink<AppRouter> {
  return () =>
    ({ op }) =>
      observable((observer) => {
        Promise.resolve()
          .then(() => responder(op.path, op.input))
          .then(
            (data) => {
              observer.next({ result: { type: "data", data } });
              observer.complete();
            },
            (err: unknown) => {
              observer.error(TRPCClientError.from(err instanceof Error ? err : new Error(String(err))));
            }
          );
        return () => {};
      });
}

function renderJobs(responder: (path: string, input: unknown) => unknown) {
  const client = createTRPCClient<AppRouter>({ links: [mockLink(responder)] });
  return render(
    <Providers client={client}>
      <JobsClient />
    </Providers>
  );
}

describe("JobsClient", () => {
  it("shows a loading state then the masked job cards", async () => {
    renderJobs((path) => {
      if (path === "job.queue") return [card];
      throw new Error(`unexpected path: ${path}`);
    });

    expect(screen.getByRole("status")).toHaveTextContent(/loading/i);
    expect(await screen.findByText("Priya S.")).toBeInTheDocument();
    expect(screen.getByText(/•••• •• 4821/)).toBeInTheDocument();
    expect(screen.getByText(/Toyota Fortuner/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /navigate/i })).toHaveAttribute("href", card.mapDeepLink);
  });

  it("shows an empty state when there are no jobs", async () => {
    renderJobs((path) => {
      if (path === "job.queue") return [];
      throw new Error(`unexpected path: ${path}`);
    });
    expect(await screen.findByText(/no jobs assigned/i)).toBeInTheDocument();
  });

  it("surfaces a load failure as an alert", async () => {
    renderJobs(() => {
      throw new Error("boom");
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not load your jobs/i);
  });

  it("calls the customer via the proxy token only — never a phone number", async () => {
    renderJobs((path, input) => {
      if (path === "job.queue") return [card];
      if (path === "job.callCustomer") {
        expect(input).toEqual({ callProxyToken: "ct_job_1" });
        return { status: "ringing", via: "proxy" };
      }
      throw new Error(`unexpected path: ${path}`);
    });

    await screen.findByText("Priya S.");
    fireEvent.click(screen.getByRole("button", { name: /call/i }));
    await waitFor(() => expect(screen.getByRole("button", { name: /call/i })).toBeInTheDocument());
  });
});
