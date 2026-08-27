import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { createTRPCClient, TRPCClientError, type TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import type { AppRouter } from "@sayyed/api";
import { Providers } from "../../lib/providers";
import { CheckInClient } from "./check-in-client";
import { browserGeolocator } from "../../lib/geolocation";

vi.mock("../../lib/geolocation", () => ({
  browserGeolocator: { getCurrentPosition: vi.fn().mockResolvedValue({ lat: 12.9716, lng: 77.5946 }) },
}));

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

function renderCheckIn(responder: (path: string, input: unknown) => unknown) {
  const client = createTRPCClient<AppRouter>({ links: [mockLink(responder)] });
  return render(
    <Providers client={client}>
      <CheckInClient />
    </Providers>
  );
}

function selfieFile() {
  return new File(["selfie"], "selfie.jpg", { type: "image/jpeg" });
}

describe("CheckInClient", () => {
  it("checks in through the real shift.checkIn mutation", async () => {
    renderCheckIn((path, input) => {
      if (path === "shift.checkIn") {
        return { id: "shift_1", ...(input as Record<string, unknown>), checkedInAt: "2026-08-27T05:30:00Z", createdAt: "2026-08-27T05:30:00Z" };
      }
      throw new Error(`unexpected path: ${path}`);
    });

    fireEvent.change(screen.getByLabelText(/hub/i), { target: { value: "hub_1" } });
    fireEvent.click(screen.getByRole("button", { name: /get my location/i }));
    await waitFor(() => expect(screen.getByLabelText(/selfie/i)).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText(/selfie/i), { target: { files: [selfieFile()] } });
    await waitFor(() => expect(screen.getByRole("button", { name: /^check in$/i })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: /^check in$/i }));

    expect(await screen.findByRole("status")).toHaveTextContent(/great shift/i);
    expect(vi.mocked(browserGeolocator.getCurrentPosition)).toHaveBeenCalled();
  });

  it("surfaces a server-side geofence rejection as an alert", async () => {
    renderCheckIn((path) => {
      if (path === "shift.checkIn") {
        throw new Error("OUT_OF_RANGE: you must be within 200m of the hub to check in");
      }
      throw new Error(`unexpected path: ${path}`);
    });

    fireEvent.change(screen.getByLabelText(/hub/i), { target: { value: "hub_1" } });
    fireEvent.click(screen.getByRole("button", { name: /get my location/i }));
    await waitFor(() => expect(screen.getByLabelText(/selfie/i)).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText(/selfie/i), { target: { files: [selfieFile()] } });
    await waitFor(() => expect(screen.getByRole("button", { name: /^check in$/i })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: /^check in$/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/out_of_range/i);
  });
});
