import { describe, it, expect } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { createTRPCClient, TRPCClientError, type TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import { SessionProvider } from "next-auth/react";
import type { AppRouter } from "@sayyed/api";
import { QueryClientProvider, QueryClient } from "@tanstack/react-query";
import { TRPCProvider } from "../../lib/trpc";
import { DispatchClient } from "./dispatch-client";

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

function renderDispatch(responder: (path: string, input: unknown) => unknown, zoneIds: string[] = ["zone_koramangala"]) {
  const client = createTRPCClient<AppRouter>({ links: [mockLink(responder)] });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <SessionProvider
      session={{ user: { id: "u1", role: "manager", zoneIds, phone: "+919886100000" }, expires: "2099-01-01T00:00:00.000Z" }}
    >
      <QueryClientProvider client={queryClient}>
        <TRPCProvider trpcClient={client} queryClient={queryClient}>
          <DispatchClient />
        </TRPCProvider>
      </QueryClientProvider>
    </SessionProvider>,
  );
}

describe("DispatchClient", () => {
  it("tells a manager with no zone to contact an admin", () => {
    renderDispatch(() => {
      throw new Error("should not be called");
    }, []);
    expect(screen.getByRole("alert")).toHaveTextContent(/isn.t assigned to a zone/i);
  });

  it("loads the zone roster into the worker dropdown", async () => {
    renderDispatch((path) => {
      if (path === "dispatch.zoneRoster") return [{ workerId: "u_worker", fullName: "Asha Rao" }];
      throw new Error(`unexpected path: ${path}`);
    });
    expect(await screen.findByRole("option", { name: "Asha Rao" })).toBeInTheDocument();
  });

  it("assigns a worker to a booking", async () => {
    let assigned: unknown = null;
    renderDispatch((path, input) => {
      if (path === "dispatch.zoneRoster") return [{ workerId: "u_worker", fullName: "Asha Rao" }];
      if (path === "dispatch.assign") {
        assigned = input;
        return { id: "job_1", bookingId: "bk_1", workerId: "u_worker", status: "ASSIGNED", addressGeo: { lat: 1, lng: 1 }, addressLine: "x", serviceItemId: "svc", startedAt: null, durationMinutes: null, signedOffAt: null };
      }
      throw new Error(`unexpected path: ${path}`);
    });

    fireEvent.change(screen.getByLabelText(/booking id/i), { target: { value: "bk_1" } });
    await screen.findByRole("option", { name: "Asha Rao" });
    fireEvent.change(screen.getByLabelText(/worker/i), { target: { value: "u_worker" } });
    fireEvent.click(screen.getByRole("button", { name: /^assign$/i }));

    await waitFor(() => expect(assigned).toEqual({ bookingId: "bk_1", workerId: "u_worker" }));
    expect(await screen.findByRole("status")).toHaveTextContent(/job_1 is now ASSIGNED/i);
  });

  it("surfaces a dispatch error", async () => {
    renderDispatch((path) => {
      if (path === "dispatch.zoneRoster") return [{ workerId: "u_worker", fullName: "Asha Rao" }];
      if (path === "dispatch.assign") throw new Error("booking is not CONFIRMED");
      throw new Error(`unexpected path: ${path}`);
    });
    fireEvent.change(screen.getByLabelText(/booking id/i), { target: { value: "bk_1" } });
    await screen.findByRole("option", { name: "Asha Rao" });
    fireEvent.change(screen.getByLabelText(/worker/i), { target: { value: "u_worker" } });
    fireEvent.click(screen.getByRole("button", { name: /^assign$/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/not CONFIRMED/i);
  });
});
