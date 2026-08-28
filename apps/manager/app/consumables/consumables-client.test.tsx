import { describe, it, expect } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { createTRPCClient, TRPCClientError, type TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import { SessionProvider } from "next-auth/react";
import type { AppRouter } from "@sayyed/api";
import { QueryClientProvider, QueryClient } from "@tanstack/react-query";
import { TRPCProvider } from "../../lib/trpc";
import { ConsumablesClient } from "./consumables-client";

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

function renderConsumables(responder: (path: string, input: unknown) => unknown, zoneIds: string[] = ["zone_koramangala"]) {
  const client = createTRPCClient<AppRouter>({ links: [mockLink(responder)] });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <SessionProvider
      session={{ user: { id: "u1", role: "manager", zoneIds, phone: "+919886100000" }, expires: "2099-01-01T00:00:00.000Z" }}
    >
      <QueryClientProvider client={queryClient}>
        <TRPCProvider trpcClient={client} queryClient={queryClient}>
          <ConsumablesClient />
        </TRPCProvider>
      </QueryClientProvider>
    </SessionProvider>,
  );
}

describe("ConsumablesClient", () => {
  it("tells a manager with no zone to contact an admin", () => {
    renderConsumables(() => {
      throw new Error("should not be called");
    }, []);
    expect(screen.getByRole("alert")).toHaveTextContent(/isn.t assigned to a zone/i);
  });

  it("does not query until both dates are set", () => {
    let called = false;
    renderConsumables(() => {
      called = true;
    });
    expect(called).toBe(false);
  });

  it("shows usage totals and flags restock once a range is chosen", async () => {
    renderConsumables((path, input) => {
      if (path === "consumable.zoneUsage") {
        expect(input).toMatchObject({ zoneId: "zone_koramangala" });
        return [
          { item: "MICROFIBER_CLOTH", totalQuantity: 60, restockNeeded: true },
          { item: "WAX_ML", totalQuantity: 10, restockNeeded: false },
        ];
      }
      throw new Error(`unexpected path: ${path}`);
    });

    fireEvent.change(screen.getByLabelText(/^from$/i), { target: { value: "2026-08-01" } });
    fireEvent.change(screen.getByLabelText(/^to$/i), { target: { value: "2026-08-28" } });

    expect(await screen.findByText(/microfiber cloth/i)).toBeInTheDocument();
    expect(screen.getByText(/restock needed/i)).toBeInTheDocument();
    expect(screen.getByText("OK")).toBeInTheDocument();
  });

  it("shows an empty state for a window with no usage", async () => {
    renderConsumables((path) => {
      if (path === "consumable.zoneUsage") return [];
      throw new Error(`unexpected path: ${path}`);
    });
    fireEvent.change(screen.getByLabelText(/^from$/i), { target: { value: "2026-08-01" } });
    fireEvent.change(screen.getByLabelText(/^to$/i), { target: { value: "2026-08-28" } });
    expect(await screen.findByText(/no consumable usage logged/i)).toBeInTheDocument();
  });

  it("surfaces a load error", async () => {
    renderConsumables(() => {
      throw new Error("boom");
    });
    fireEvent.change(screen.getByLabelText(/^from$/i), { target: { value: "2026-08-01" } });
    fireEvent.change(screen.getByLabelText(/^to$/i), { target: { value: "2026-08-28" } });
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/could not load consumable usage/i));
  });
});
