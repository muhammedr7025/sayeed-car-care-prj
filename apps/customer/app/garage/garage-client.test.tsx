import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { createTRPCClient, TRPCClientError, type TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import type { AppRouter } from "@sayyed/api";
import type { Vehicle } from "@sayyed/types";
import { Providers } from "../../lib/providers";
import { GarageClient } from "./garage-client";

const bmw: Vehicle = {
  id: "v1",
  ownerId: "u1",
  segment: "LUXURY",
  make: "BMW",
  model: "X5",
  photoStorageKeys: [],
  createdAt: "2026-08-01T00:00:00Z",
};

/** Terminating link that resolves each procedure via `responder`, no network. */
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

function renderGarage(responder: (path: string, input: unknown) => unknown) {
  const client = createTRPCClient<AppRouter>({ links: [mockLink(responder)] });
  return render(
    <Providers client={client}>
      <GarageClient />
    </Providers>
  );
}

describe("GarageClient", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("loads and lists the signed-in customer's vehicles", async () => {
    renderGarage((path) => {
      if (path === "vehicle.list") return [bmw];
      throw new Error(`unexpected path: ${path}`);
    });

    expect(screen.getByRole("status")).toHaveTextContent(/loading/i);
    expect(await screen.findByText(/BMW X5/)).toBeInTheDocument();
  });

  it("adds a vehicle and refreshes the list", async () => {
    let vehicles: Vehicle[] = [];
    renderGarage((path, input) => {
      if (path === "vehicle.list") return vehicles;
      if (path === "vehicle.add") {
        const added: Vehicle = { ...(input as Omit<Vehicle, "id" | "ownerId" | "createdAt">), id: "v2", ownerId: "u1", createdAt: "2026-08-02T00:00:00Z" };
        vehicles = [...vehicles, added];
        return added;
      }
      throw new Error(`unexpected path: ${path}`);
    });

    await screen.findByText(/garage is empty/i);
    fireEvent.change(screen.getByLabelText(/^make$/i), { target: { value: "Audi" } });
    fireEvent.change(screen.getByLabelText(/^model$/i), { target: { value: "Q7" } });
    fireEvent.click(screen.getByRole("button", { name: /add vehicle/i }));

    expect(await screen.findByText(/Audi Q7/)).toBeInTheDocument();
  });

  it("removes a vehicle after the two-step confirm and refreshes the list", async () => {
    let vehicles: Vehicle[] = [bmw];
    renderGarage((path, input) => {
      if (path === "vehicle.list") return vehicles;
      if (path === "vehicle.remove") {
        const { id } = input as { id: string };
        vehicles = vehicles.filter((v) => v.id !== id);
        return { id };
      }
      throw new Error(`unexpected path: ${path}`);
    });

    await screen.findByText(/BMW X5/);
    fireEvent.click(screen.getByRole("button", { name: /^remove$/i }));
    fireEvent.click(screen.getByRole("button", { name: /confirm remove/i }));

    await waitFor(() => expect(screen.queryByText(/BMW X5/)).not.toBeInTheDocument());
    expect(await screen.findByText(/garage is empty/i)).toBeInTheDocument();
  });

  it("surfaces a load failure as an alert", async () => {
    renderGarage(() => {
      throw new Error("boom");
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not load your vehicles/i);
  });

  it("uploads a vehicle photo and refreshes the list (VEH-1)", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 200 })));
    let vehicles: Vehicle[] = [bmw];
    renderGarage((path, input) => {
      if (path === "vehicle.list") return vehicles;
      if (path === "media.createUploadUrl") {
        expect(input).toMatchObject({ purpose: "VEHICLE_PHOTO", vehicleId: "v1" });
        return { uploadUrl: "https://media.test/upload", storageKey: "vehicles/v1/test" };
      }
      if (path === "vehicle.addPhoto") {
        const { vehicleId, storageKey } = input as { vehicleId: string; storageKey: string };
        vehicles = vehicles.map((v) =>
          v.id === vehicleId ? { ...v, photoStorageKeys: [...v.photoStorageKeys, storageKey] } : v
        );
        return vehicles.find((v) => v.id === vehicleId);
      }
      throw new Error(`unexpected path: ${path}`);
    });

    await screen.findByText(/BMW X5/);
    fireEvent.change(screen.getByLabelText(/add photo/i), {
      target: { files: [new File(["photo"], "front.jpg", { type: "image/jpeg" })] },
    });

    expect(await screen.findByText(/1 of 6 photos/i)).toBeInTheDocument();
  });
});
