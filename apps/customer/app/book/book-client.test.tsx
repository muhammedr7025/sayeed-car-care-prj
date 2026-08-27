import { describe, it, expect } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { createTRPCClient, TRPCClientError, type TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import type { AppRouter } from "@sayyed/api";
import type { Vehicle, Address } from "@sayyed/types";
import { Providers } from "../../lib/providers";
import { BookClient } from "./book-client";

const car: Vehicle = {
  id: "v1",
  ownerId: "u1",
  segment: "SUV",
  make: "Toyota",
  model: "Fortuner",
  photoStorageKeys: [],
  createdAt: "2026-08-01T00:00:00Z",
};

const serviceableAddress: Address = {
  id: "addr1",
  ownerId: "u1",
  line: "Prestige Lakeside Habitat",
  pincode: "560087",
  geo: { lat: 12.95, lng: 77.75 },
  zoneId: "z1",
  createdAt: "2026-08-01T00:00:00Z",
};

const unserviceableAddress: Address = { ...serviceableAddress, id: "addr2", zoneId: null, line: "Faraway Layout" };

const service = {
  id: "svc_1",
  name: "Full Detailing",
  tier: "FULL_DETAILING",
  description: "",
  durationMinutes: 180,
  inclusions: [],
  samplePhotoStorageKeys: [],
  basePriceBySegment: { HATCHBACK: 250_000, SEDAN: 300_000, SUV: 380_000, LUXURY: 500_000 },
  active: true,
  createdAt: "2026-08-01T00:00:00Z",
  priceForSegment: null,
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

function renderBook(responder: (path: string, input: unknown) => unknown) {
  const client = createTRPCClient<AppRouter>({ links: [mockLink(responder)] });
  return render(
    <Providers client={client}>
      <BookClient />
    </Providers>
  );
}

function baseResponder(over: Partial<Record<string, unknown>> = {}) {
  const defaults: Record<string, unknown> = {
    "vehicle.list": [car],
    "address.list": [serviceableAddress],
    "catalog.list": [service],
    "catalog.addOns": [],
  };
  return (path: string, input: unknown) => {
    if (path in { ...defaults, ...over }) return { ...defaults, ...over }[path];
    throw new Error(`unexpected path: ${path} ${JSON.stringify(input)}`);
  };
}

describe("BookClient", () => {
  it("shows a loading state then the vehicle and address pickers", async () => {
    renderBook(baseResponder());
    expect(screen.getByRole("status")).toHaveTextContent(/loading/i);
    expect(await screen.findByLabelText(/vehicle/i)).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /Toyota Fortuner/ })).toBeInTheDocument();
    expect(screen.getByLabelText(/^address$/i)).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Prestige Lakeside Habitat" })).toBeInTheDocument();
  });

  it("reveals the booking flow once a vehicle and a serviceable address are chosen", async () => {
    renderBook(baseResponder());
    await screen.findByLabelText(/vehicle/i);

    fireEvent.change(screen.getByLabelText(/vehicle/i), { target: { value: "v1" } });
    fireEvent.change(screen.getByLabelText(/^address$/i), { target: { value: "addr1" } });

    expect(await screen.findByRole("heading", { name: "Full Detailing" })).toBeInTheDocument();
  });

  it("warns instead of showing the booking flow when the address isn't serviceable yet", async () => {
    renderBook(baseResponder({ "address.list": [unserviceableAddress] }));
    await screen.findByLabelText(/vehicle/i);

    fireEvent.change(screen.getByLabelText(/vehicle/i), { target: { value: "v1" } });
    fireEvent.change(screen.getByLabelText(/^address$/i), { target: { value: "addr2" } });

    expect(await screen.findByRole("alert")).toHaveTextContent(/not.*serviceable/i);
    expect(screen.queryByRole("heading", { name: "Full Detailing" })).not.toBeInTheDocument();
  });

  it("prompts to add a vehicle first when the garage is empty", async () => {
    renderBook(baseResponder({ "vehicle.list": [] }));
    expect(await screen.findByRole("link", { name: /add one to your garage/i })).toHaveAttribute(
      "href",
      "/garage"
    );
  });

  it("adding a new address creates it, refetches the list, and selects it", async () => {
    let addresses = [serviceableAddress];
    const newAddress: Address = { ...serviceableAddress, id: "addr3", line: "New Layout Address" };

    renderBook((path, input) => {
      if (path === "vehicle.list") return [car];
      if (path === "address.list") return addresses;
      if (path === "catalog.list") return [service];
      if (path === "catalog.addOns") return [];
      if (path === "address.create") {
        addresses = [...addresses, newAddress];
        return { address: newAddress, serviceable: true };
      }
      throw new Error(`unexpected path: ${path} ${JSON.stringify(input)}`);
    });

    await screen.findByLabelText(/vehicle/i);
    fireEvent.click(screen.getByRole("button", { name: /add a new address/i }));

    fireEvent.change(screen.getByLabelText(/address line/i), { target: { value: "New Layout Address" } });
    fireEvent.change(screen.getByLabelText(/pincode/i), { target: { value: "560087" } });
    fireEvent.change(screen.getByLabelText(/latitude/i), { target: { value: "12.95" } });
    fireEvent.change(screen.getByLabelText(/longitude/i), { target: { value: "77.75" } });
    fireEvent.click(screen.getByRole("button", { name: /^save address$/i }));

    await waitFor(() =>
      expect(screen.getByLabelText(/^address$/i)).toHaveValue("addr3")
    );
  });
});
