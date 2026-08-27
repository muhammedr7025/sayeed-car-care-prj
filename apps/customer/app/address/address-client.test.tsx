import { describe, it, expect } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { createTRPCClient, TRPCClientError, type TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import type { AppRouter } from "@sayyed/api";
import type { Address } from "@sayyed/types";
import { Providers } from "../../lib/providers";
import { AddressClient } from "./address-client";

const home: Address = {
  id: "addr_1",
  ownerId: "u1",
  line: "Prestige Lakeside Habitat, Tower 4",
  pincode: "560103",
  geo: { lat: 12.9716, lng: 77.5946 },
  zoneId: "zone_koramangala",
  createdAt: "2026-08-01T00:00:00Z",
};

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

function renderAddresses(responder: (path: string, input: unknown) => unknown) {
  const client = createTRPCClient<AppRouter>({ links: [mockLink(responder)] });
  return render(
    <Providers client={client}>
      <AddressClient />
    </Providers>
  );
}

describe("AddressClient", () => {
  it("loads and lists the signed-in customer's addresses", async () => {
    renderAddresses((path) => {
      if (path === "address.list") return [home];
      throw new Error(`unexpected path: ${path}`);
    });

    expect(screen.getByRole("status")).toHaveTextContent(/loading/i);
    expect(await screen.findByText(/Prestige Lakeside Habitat/)).toBeInTheDocument();
  });

  it("shows an empty state with no saved addresses", async () => {
    renderAddresses((path) => {
      if (path === "address.list") return [];
      throw new Error(`unexpected path: ${path}`);
    });
    expect(await screen.findByText(/no addresses saved yet/i)).toBeInTheDocument();
  });

  it("adds an address via QuickAddressForm (manual entry) and shows the serviceability result", async () => {
    let addresses: Address[] = [];
    renderAddresses((path, input) => {
      if (path === "address.list") return addresses;
      if (path === "address.create") {
        const values = input as { line: string; pincode: string; geo: { lat: number; lng: number } };
        const added: Address = { ...home, id: "addr_2", ...values };
        addresses = [...addresses, added];
        return { address: added, serviceable: true };
      }
      throw new Error(`unexpected path: ${path}`);
    });

    await screen.findByText(/no addresses saved yet/i);
    fireEvent.click(screen.getByRole("button", { name: /add a new address/i }));
    fireEvent.click(await screen.findByRole("button", { name: /isn't listed.*manually/i }));

    fireEvent.change(screen.getByLabelText(/address line/i), { target: { value: "12 MG Road" } });
    fireEvent.change(screen.getByLabelText(/pincode/i), { target: { value: "560001" } });
    fireEvent.change(screen.getByLabelText(/latitude/i), { target: { value: "12.97" } });
    fireEvent.change(screen.getByLabelText(/longitude/i), { target: { value: "77.59" } });
    fireEvent.click(screen.getByRole("button", { name: /save address/i }));

    expect(await screen.findByText(/we are live in your area/i)).toBeInTheDocument();
    expect(await screen.findByText(/12 MG Road/)).toBeInTheDocument();
  });

  it("shows the waitlist message for an unserviceable address", async () => {
    renderAddresses((path) => {
      if (path === "address.list") return [];
      if (path === "address.create") return { address: { ...home, zoneId: null }, serviceable: false };
      throw new Error(`unexpected path: ${path}`);
    });

    await screen.findByText(/no addresses saved yet/i);
    fireEvent.click(screen.getByRole("button", { name: /add a new address/i }));
    fireEvent.click(await screen.findByRole("button", { name: /isn't listed.*manually/i }));
    fireEvent.change(screen.getByLabelText(/address line/i), { target: { value: "Far away" } });
    fireEvent.change(screen.getByLabelText(/pincode/i), { target: { value: "560001" } });
    fireEvent.change(screen.getByLabelText(/latitude/i), { target: { value: "12.97" } });
    fireEvent.change(screen.getByLabelText(/longitude/i), { target: { value: "77.59" } });
    fireEvent.click(screen.getByRole("button", { name: /save address/i }));

    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(/waitlist/i));
  });

  it("finds a partnered society by name, geocodes to it, and saves the address (LOC-3)", async () => {
    const society = {
      id: "soc_1",
      name: "Prestige Lakeside Habitat",
      zoneId: "zone_koramangala",
      line: "Prestige Lakeside Habitat, Varthur Road",
      pincode: "560103",
      geo: { lat: 12.9716, lng: 77.5946 },
      createdAt: "2026-08-01T00:00:00Z",
    };
    let addresses: Address[] = [];
    renderAddresses((path, input) => {
      if (path === "address.list") return addresses;
      if (path === "society.search") {
        expect(input).toEqual({ query: "prestige" });
        return [society];
      }
      if (path === "society.getById") {
        expect(input).toEqual({ id: "soc_1" });
        return society;
      }
      if (path === "society.list") return [society];
      if (path === "address.create") {
        const added: Address = { ...home, id: "addr_2" };
        addresses = [...addresses, added];
        return { address: added, serviceable: true };
      }
      throw new Error(`unexpected path: ${path}`);
    });

    await screen.findByText(/no addresses saved yet/i);
    fireEvent.click(screen.getByRole("button", { name: /add a new address/i }));

    fireEvent.change(screen.getByLabelText(/search for your address/i), { target: { value: "prestige" } });
    fireEvent.click(screen.getByRole("button", { name: /^search$/i }));
    fireEvent.click(await screen.findByRole("button", { name: /Prestige Lakeside Habitat · 560103/i }));

    await screen.findByRole("img", { name: /pinned location/i });
    fireEvent.click(screen.getByRole("button", { name: /save address/i }));

    expect(await screen.findByText(/we are live in your area/i)).toBeInTheDocument();
  });

  it("surfaces a load failure as an alert", async () => {
    renderAddresses(() => {
      throw new Error("boom");
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not load your addresses/i);
  });
});
