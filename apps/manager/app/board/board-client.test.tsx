import { describe, it, expect } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { createTRPCClient, TRPCClientError, type TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import { SessionProvider } from "next-auth/react";
import type { AppRouter } from "@sayyed/api";
import { QueryClientProvider, QueryClient } from "@tanstack/react-query";
import { TRPCProvider } from "../../lib/trpc";
import { BoardClient } from "./board-client";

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

function renderBoard(responder: (path: string, input: unknown) => unknown, zoneIds: string[] = ["zone_koramangala"]) {
  const client = createTRPCClient<AppRouter>({ links: [mockLink(responder)] });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <SessionProvider
      session={{ user: { id: "u1", role: "manager", zoneIds, phone: "+919886100000" }, expires: "2099-01-01T00:00:00.000Z" }}
    >
      <QueryClientProvider client={queryClient}>
        <TRPCProvider trpcClient={client} queryClient={queryClient}>
          <BoardClient />
        </TRPCProvider>
      </QueryClientProvider>
    </SessionProvider>,
  );
}

const card = {
  jobId: "job_1",
  bookingId: "bk_1",
  status: "IN_PROGRESS",
  workerId: "u_worker",
  workerName: "Asha Rao",
  vehicleMakeModel: "BMW X5",
  slotStartsAt: "2026-08-27T09:00:00+05:30",
};
const roster = [
  { workerId: "u_worker", fullName: "Asha Rao" },
  { workerId: "u_other", fullName: "Ravi Kumar" },
];

function fakeDataTransfer() {
  const store: Record<string, string> = {};
  return {
    setData: (type: string, value: string) => {
      store[type] = value;
    },
    getData: (type: string) => store[type] ?? "",
  };
}

describe("BoardClient", () => {
  it("tells a manager with no zone to contact an admin", () => {
    renderBoard(() => {
      throw new Error("should not be called");
    }, []);
    expect(screen.getByRole("alert")).toHaveTextContent(/isn.t assigned to a zone/i);
  });

  it("renders a column per job status and places cards in the right column", async () => {
    renderBoard((path) => {
      if (path === "manager.jobBoard") return [card];
      if (path === "dispatch.zoneRoster") return roster;
      throw new Error(`unexpected path: ${path}`);
    });
    const inProgressColumn = await screen.findByRole("region", { name: "in progress" });
    expect(inProgressColumn).toHaveTextContent(/BMW X5/);
    expect(inProgressColumn).toHaveTextContent(/Asha Rao/);
    expect(screen.getByRole("region", { name: "assigned" })).not.toHaveTextContent(/BMW X5/);
  });

  it("reassigns a job when its card is dropped on a different worker", async () => {
    let reassigned: unknown = null;
    renderBoard((path, input) => {
      if (path === "manager.jobBoard") return [card];
      if (path === "dispatch.zoneRoster") return roster;
      if (path === "dispatch.reassign") {
        reassigned = input;
        return { id: "job_1", bookingId: "bk_1", workerId: "u_other", status: "IN_PROGRESS", addressGeo: { lat: 1, lng: 1 }, addressLine: "x", serviceItemId: "svc", startedAt: null, durationMinutes: null, signedOffAt: null };
      }
      throw new Error(`unexpected path: ${path}`);
    });

    const cardEl = await screen.findByText(/BMW X5/);
    const dt = fakeDataTransfer();
    fireEvent.dragStart(cardEl, { dataTransfer: dt });
    fireEvent.drop(screen.getByTestId("worker-u_other"), { dataTransfer: dt });

    await waitFor(() => expect(reassigned).toEqual({ bookingId: "bk_1", workerId: "u_other" }));
  });

  it("surfaces a reassign error without losing the board", async () => {
    renderBoard((path) => {
      if (path === "manager.jobBoard") return [card];
      if (path === "dispatch.zoneRoster") return roster;
      if (path === "dispatch.reassign") throw new Error("booking's address has no serviceable zone");
      throw new Error(`unexpected path: ${path}`);
    });

    const cardEl = await screen.findByText(/BMW X5/);
    const dt = fakeDataTransfer();
    fireEvent.dragStart(cardEl, { dataTransfer: dt });
    fireEvent.drop(screen.getByTestId("worker-u_other"), { dataTransfer: dt });

    expect(await screen.findByRole("alert")).toHaveTextContent(/no serviceable zone/i);
    expect(screen.getByText(/BMW X5/)).toBeInTheDocument();
  });

  it("surfaces a load failure as an alert", async () => {
    renderBoard(() => {
      throw new Error("boom");
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not load the job board/i);
  });
});
