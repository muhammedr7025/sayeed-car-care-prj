import { describe, it, expect } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { createTRPCClient, TRPCClientError, type TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import { SessionProvider } from "next-auth/react";
import type { AppRouter } from "@sayyed/api";
import { QueryClientProvider, QueryClient } from "@tanstack/react-query";
import { TRPCProvider } from "../../lib/trpc";
import { ConsumablesClient } from "./consumables-client";
import { expectNoA11yViolations } from "../../test/axe";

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

  it("does not query zoneUsage until both dates are set", () => {
    let zoneUsageCalled = false;
    renderConsumables((path) => {
      if (path === "consumable.zoneUsage") zoneUsageCalled = true;
      if (path === "consumable.hubLevels") return [];
      if (path === "dispatch.zoneRoster") return [];
      return null;
    });
    expect(zoneUsageCalled).toBe(false);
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
      if (path === "consumable.hubLevels") return [];
      if (path === "dispatch.zoneRoster") return [];
      throw new Error(`unexpected path: ${path}`);
    });

    fireEvent.change(screen.getByLabelText(/^from$/i), { target: { value: "2026-08-01" } });
    fireEvent.change(screen.getByLabelText(/^to$/i), { target: { value: "2026-08-28" } });

    expect(await screen.findByRole("cell", { name: /microfiber cloth/i })).toBeInTheDocument();
    expect(screen.getByText(/restock needed/i)).toBeInTheDocument();
    expect(screen.getByText("OK")).toBeInTheDocument();
  });

  it("shows an empty state for a window with no usage", async () => {
    renderConsumables((path) => {
      if (path === "consumable.zoneUsage") return [];
      if (path === "consumable.hubLevels") return [];
      if (path === "dispatch.zoneRoster") return [];
      throw new Error(`unexpected path: ${path}`);
    });
    fireEvent.change(screen.getByLabelText(/^from$/i), { target: { value: "2026-08-01" } });
    fireEvent.change(screen.getByLabelText(/^to$/i), { target: { value: "2026-08-28" } });
    expect(await screen.findByText(/no consumable usage logged/i)).toBeInTheDocument();
  });

  it("surfaces a load error", async () => {
    renderConsumables((path) => {
      if (path === "consumable.hubLevels") return [];
      if (path === "dispatch.zoneRoster") return [];
      throw new Error("boom");
    });
    fireEvent.change(screen.getByLabelText(/^from$/i), { target: { value: "2026-08-01" } });
    fireEvent.change(screen.getByLabelText(/^to$/i), { target: { value: "2026-08-28" } });
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/could not load consumable usage/i));
  });

  describe("stock levels + restock (INV2-4)", () => {
    it("shows current stock levels for the zone's hub", async () => {
      renderConsumables((path) => {
        if (path === "consumable.hubLevels") return [{ hubId: "hub_1", item: "WAX_ML", quantityOnHand: 200 }];
        if (path === "dispatch.zoneRoster") return [];
        throw new Error(`unexpected path: ${path}`);
      });
      expect(await screen.findByRole("cell", { name: /wax ml/i })).toBeInTheDocument();
      expect(screen.getByText("200")).toBeInTheDocument();
    });

    it("restocks an item and the displayed level updates immediately", async () => {
      let onHand = 0;
      renderConsumables((path, input) => {
        if (path === "consumable.hubLevels") return onHand > 0 ? [{ hubId: "hub_1", item: "WAX_ML", quantityOnHand: onHand }] : [];
        if (path === "consumable.restock") {
          const { quantity } = input as { quantity: number };
          onHand += quantity;
          return { hubId: "hub_1", item: "WAX_ML", quantityOnHand: onHand };
        }
        throw new Error(`unexpected path: ${path}`);
      });

      await screen.findByText(/no stock tracked yet/i);
      fireEvent.change(screen.getByLabelText(/^item$/i), { target: { value: "WAX_ML" } });
      fireEvent.change(screen.getByLabelText(/^quantity$/i), { target: { value: "200" } });
      fireEvent.click(screen.getByRole("button", { name: /^restock$/i }));

      expect(await screen.findByText("200")).toBeInTheDocument();
    });
  });

  describe("usage anomalies (INV2-3/4)", () => {
    it("flags a worker's usage once an item and range are chosen", async () => {
      renderConsumables((path, input) => {
        if (path === "consumable.usageAnomalies") {
          expect(input).toMatchObject({ zoneId: "zone_koramangala", item: "WAX_ML" });
          return [
            { workerId: "u_heavy", usagePerJob: 1000, medianUsagePerJob: 100, ratioToMedian: 10, flagged: true },
          ];
        }
        throw new Error(`unexpected path: ${path}`);
      });

      fireEvent.change(screen.getByLabelText(/anomaly item/i), { target: { value: "WAX_ML" } });
      fireEvent.change(screen.getByLabelText(/anomaly from/i), { target: { value: "2026-08-01" } });
      fireEvent.change(screen.getByLabelText(/anomaly to/i), { target: { value: "2026-08-28" } });

      expect(await screen.findByText(/u_heavy/)).toBeInTheDocument();
      expect(screen.getByText(/flagged/i)).toBeInTheDocument();
    });
  });

  it("has no accessibility violations", async () => {
    const { container } = renderConsumables((path) => {
      if (path === "consumable.zoneUsage") return [];
      if (path === "consumable.hubLevels") return [];
      if (path === "dispatch.zoneRoster") return [];
      throw new Error(`unexpected path: ${path}`);
    });
    await screen.findByLabelText(/^from$/i);
    await expectNoA11yViolations(container);
  });
});
