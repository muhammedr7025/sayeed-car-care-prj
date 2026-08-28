import { describe, it, expect } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { createTRPCClient, TRPCClientError, type TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import { SessionProvider } from "next-auth/react";
import type { AppRouter } from "@sayyed/api";
import { QueryClientProvider, QueryClient } from "@tanstack/react-query";
import { TRPCProvider } from "../../lib/trpc";
import { QcClient } from "./qc-client";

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
            },
          );
        return () => {};
      });
}

function renderQc(
  responder: (path: string, input: unknown) => unknown,
  zoneIds: string[] = ["zone_koramangala"],
) {
  const client = createTRPCClient<AppRouter>({ links: [mockLink(responder)] });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <SessionProvider
      session={{ user: { id: "u1", role: "manager", zoneIds, phone: "+919886100000" }, expires: "2099-01-01T00:00:00.000Z" }}
    >
      <QueryClientProvider client={queryClient}>
        <TRPCProvider trpcClient={client} queryClient={queryClient}>
          <QcClient />
        </TRPCProvider>
      </QueryClientProvider>
    </SessionProvider>,
  );
}

const card = {
  jobId: "job_1",
  bookingId: "bk_1",
  workerId: "u_worker",
  status: "COMPLETED",
  flagReason: "LOW_RATING",
  beforePhotoUrls: ["https://storage.example/before-front.jpg"],
  afterPhotoUrls: ["https://storage.example/after-front.jpg"],
  checklistComplete: true,
  reviewedAt: null,
};

describe("QcClient", () => {
  it("tells a manager with no zone to contact an admin", () => {
    renderQc(() => {
      throw new Error("should not be called");
    }, []);
    expect(screen.getByRole("alert")).toHaveTextContent(/isn.t assigned to a zone/i);
  });

  it("lists flagged jobs with their photos and checklist status", async () => {
    renderQc((path, input) => {
      if (path === "qc.queue") {
        expect(input).toMatchObject({ zoneId: "zone_koramangala" });
        return [card];
      }
      throw new Error(`unexpected path: ${path}`);
    });
    expect(await screen.findByText(/Job job_1/)).toBeInTheDocument();
    expect(screen.getByText(/flagged: LOW_RATING/)).toBeInTheDocument();
    expect(screen.getByText(/checklist complete/i)).toBeInTheDocument();
    expect(screen.getAllByRole("img")).toHaveLength(2);
  });

  it("marks a job reviewed and refetches", async () => {
    let reviewed = false;
    renderQc((path) => {
      if (path === "qc.queue") return reviewed ? [] : [card];
      if (path === "qc.markReviewed") {
        reviewed = true;
        return { jobId: "job_1", reviewed: true };
      }
      throw new Error(`unexpected path: ${path}`);
    });
    fireEvent.click(await screen.findByRole("button", { name: /mark reviewed/i }));
    expect(await screen.findByText(/nothing flagged/i)).toBeInTheDocument();
  });

  it("adds a coaching note", async () => {
    let noted: unknown = null;
    renderQc((path, input) => {
      if (path === "qc.queue") return [card];
      if (path === "qc.addNote") {
        noted = input;
        return { id: "cn_1", workerId: "u_worker", jobId: "job_1", managerId: "u1", note: "Missed the wheel wells", createdAt: "2026-08-28T00:00:00Z" };
      }
      throw new Error(`unexpected path: ${path}`);
    });
    fireEvent.change(await screen.findByLabelText(/coaching note/i), {
      target: { value: "Missed the wheel wells" },
    });
    fireEvent.click(screen.getByRole("button", { name: /add note/i }));
    await waitFor(() => expect(noted).toEqual({ jobId: "job_1", note: "Missed the wheel wells" }));
    expect(await screen.findByRole("status")).toHaveTextContent(/coaching note saved/i);
  });

  it("surfaces a load failure as an alert", async () => {
    renderQc(() => {
      throw new Error("boom");
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not load the qc queue/i);
  });
});
