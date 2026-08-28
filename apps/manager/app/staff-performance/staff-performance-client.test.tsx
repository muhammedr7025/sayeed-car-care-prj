import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { createTRPCClient, TRPCClientError, type TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import { SessionProvider } from "next-auth/react";
import type { AppRouter } from "@sayyed/api";
import { QueryClientProvider, QueryClient } from "@tanstack/react-query";
import { TRPCProvider } from "../../lib/trpc";
import { StaffPerformanceClient } from "./staff-performance-client";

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

function renderPerf(responder: (path: string, input: unknown) => unknown, zoneIds: string[] = ["zone_koramangala"]) {
  const client = createTRPCClient<AppRouter>({ links: [mockLink(responder)] });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <SessionProvider
      session={{ user: { id: "u1", role: "manager", zoneIds, phone: "+919886100000" }, expires: "2099-01-01T00:00:00.000Z" }}
    >
      <QueryClientProvider client={queryClient}>
        <TRPCProvider trpcClient={client} queryClient={queryClient}>
          <StaffPerformanceClient />
        </TRPCProvider>
      </QueryClientProvider>
    </SessionProvider>,
  );
}

describe("StaffPerformanceClient", () => {
  it("tells a manager with no zone to contact an admin", () => {
    renderPerf(() => {
      throw new Error("should not be called");
    }, []);
    expect(screen.getByRole("alert")).toHaveTextContent(/isn.t assigned to a zone/i);
  });

  it("loads the roster into the worker dropdown", async () => {
    renderPerf((path) => {
      if (path === "dispatch.zoneRoster") return [{ workerId: "u_worker", fullName: "Asha Rao" }];
      throw new Error(`unexpected path: ${path}`);
    });
    expect(await screen.findByRole("option", { name: "Asha Rao" })).toBeInTheDocument();
  });

  it("shows a worker's metrics once a worker and date range are chosen", async () => {
    renderPerf((path, input) => {
      if (path === "dispatch.zoneRoster") return [{ workerId: "u_worker", fullName: "Asha Rao" }];
      if (path === "manager.workerPerformance") {
        expect(input).toMatchObject({ workerId: "u_worker" });
        return {
          workerId: "u_worker",
          jobsCompleted: 12,
          punctualityPct: 90,
          upsellConversionPct: 40,
          averageRating: 4.5,
          reviewCount: 8,
        };
      }
      throw new Error(`unexpected path: ${path}`);
    });

    await screen.findByRole("option", { name: "Asha Rao" });
    fireEvent.change(screen.getByLabelText(/worker/i), { target: { value: "u_worker" } });
    fireEvent.change(screen.getByLabelText(/from/i), { target: { value: "2026-08-01" } });
    fireEvent.change(screen.getByLabelText(/to/i), { target: { value: "2026-09-01" } });

    expect(await screen.findByText(/12/)).toBeInTheDocument();
    expect(screen.getByText(/90/)).toBeInTheDocument();
    expect(screen.getByText(/40/)).toBeInTheDocument();
    expect(screen.getByText(/4\.5/)).toBeInTheDocument();
    expect(screen.getByText(/8/)).toBeInTheDocument();
  });

  it("surfaces a load failure as an alert", async () => {
    renderPerf((path) => {
      if (path === "dispatch.zoneRoster") return [{ workerId: "u_worker", fullName: "Asha Rao" }];
      if (path === "manager.workerPerformance") throw new Error("boom");
      throw new Error(`unexpected path: ${path}`);
    });
    await screen.findByRole("option", { name: "Asha Rao" });
    fireEvent.change(screen.getByLabelText(/worker/i), { target: { value: "u_worker" } });
    fireEvent.change(screen.getByLabelText(/from/i), { target: { value: "2026-08-01" } });
    fireEvent.change(screen.getByLabelText(/to/i), { target: { value: "2026-09-01" } });
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not load/i);
  });
});
