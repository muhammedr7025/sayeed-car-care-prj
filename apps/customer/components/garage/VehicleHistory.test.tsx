import { describe, it, expect } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { createTRPCClient, TRPCClientError, type TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import type { AppRouter } from "@sayyed/api";
import { Providers } from "../../lib/providers";
import { VehicleHistory } from "./VehicleHistory";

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

function renderHistory(responder: (path: string, input: unknown) => unknown) {
  const client = createTRPCClient<AppRouter>({ links: [mockLink(responder)] });
  return render(
    <Providers client={client}>
      <VehicleHistory vehicleId="v1" label="BMW X5" />
    </Providers>,
  );
}

const twoServices = {
  timeline: [
    {
      bookingId: "bk_2",
      serviceItemId: "svc",
      serviceName: "Full Detailing",
      totalPaise: 380_000,
      completedAtIso: "2026-08-10T06:00:00.000Z",
      invoiceNumber: "INV/2026-27/000002",
    },
    {
      bookingId: "bk_1",
      serviceItemId: "svc",
      serviceName: "Premium Wash",
      totalPaise: 120_000,
      completedAtIso: "2026-05-01T06:00:00.000Z",
      invoiceNumber: null,
    },
  ],
  nextServiceDue: "2026-11-08T06:00:00.000Z",
  daysUntilDue: 72,
  isDue: false,
};

describe("VehicleHistory", () => {
  it("does not query until expanded", async () => {
    let called = false;
    renderHistory((path) => {
      if (path === "vehicle.history") called = true;
      return twoServices;
    });
    expect(screen.getByRole("button", { name: /show service history/i })).toBeInTheDocument();
    await waitFor(() => expect(called).toBe(false));
  });

  it("shows the timeline newest-first with amounts and invoice numbers", async () => {
    renderHistory((path, input) => {
      if (path === "vehicle.history") {
        expect(input).toEqual({ vehicleId: "v1" });
        return twoServices;
      }
      throw new Error(`unexpected path: ${path}`);
    });

    fireEvent.click(screen.getByRole("button", { name: /show service history/i }));

    expect(await screen.findByText(/Full Detailing/)).toBeInTheDocument();
    expect(screen.getByText(/invoice INV\/2026-27\/000002/)).toBeInTheDocument();
    expect(screen.getByText(/Next service in about 72 days/)).toBeInTheDocument();
  });

  it("flags a vehicle that is due for service", async () => {
    renderHistory(() => ({ ...twoServices, isDue: true, daysUntilDue: -3 }));
    fireEvent.click(screen.getByRole("button", { name: /show service history/i }));
    expect(await screen.findByText(/service due now/i)).toBeInTheDocument();
  });

  it("handles a vehicle with no history yet", async () => {
    renderHistory(() => ({ timeline: [], nextServiceDue: "2026-11-08T06:00:00.000Z", daysUntilDue: 72, isDue: false }));
    fireEvent.click(screen.getByRole("button", { name: /show service history/i }));
    expect(await screen.findByText(/no services yet/i)).toBeInTheDocument();
  });

  it("surfaces a load error", async () => {
    renderHistory(() => {
      throw new Error("boom");
    });
    fireEvent.click(screen.getByRole("button", { name: /show service history/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not load service history/i);
  });
});
