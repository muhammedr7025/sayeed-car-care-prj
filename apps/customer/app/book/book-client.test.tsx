import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { createTRPCClient, TRPCClientError, type TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import type { AppRouter } from "@sayyed/api";
import type { Vehicle, Address } from "@sayyed/types";
import { Providers } from "../../lib/providers";
import { BookClient } from "./book-client";
import { razorpayCheckoutLauncher } from "../../lib/razorpay-checkout";
import { expectNoA11yViolations } from "../../test/axe";

vi.mock("../../lib/razorpay-checkout", () => ({ razorpayCheckoutLauncher: { open: vi.fn() } }));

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

  it("takes a booking all the way through confirm to a paid checkout (PAY-3)", async () => {
    const launcherOpen = vi.mocked(razorpayCheckoutLauncher.open);
    launcherOpen.mockImplementation(async (options) => {
      options.onSuccess({ razorpay_payment_id: "pay_1", razorpay_order_id: "order_1", razorpay_signature: "sig" });
    });

    renderBook((path, input) => {
      switch (path) {
        case "vehicle.list":
          return [car];
        case "address.list":
          return [serviceableAddress];
        case "catalog.list":
          return [service];
        case "catalog.addOns":
          return [];
        case "slots.available":
          return [
            {
              startsAt: "2026-09-01T09:00:00+05:30",
              endsAt: "2026-09-01T12:00:00+05:30",
              peakSlot: false,
              surchargeApplies: false,
            },
          ];
        case "booking.createDraft":
          return {
            booking: { id: "bk_1" },
            breakdown: {
              base: { code: "BASE", label: "Full Detailing (SUV)", amountPaise: 380_000 },
              addOns: [],
              surcharges: [],
              discounts: [],
              totalPaise: 380_000,
              traceId: "pt_x",
            },
          };
        case "booking.confirm":
          return { status: "PENDING_PAYMENT" };
        case "payment.createOrder":
          return { orderId: "order_1", amountPaise: 380_000, currency: "INR", keyId: "rzp_test_key" };
        default:
          throw new Error(`unexpected path: ${path} ${JSON.stringify(input)}`);
      }
    });

    await screen.findByLabelText(/vehicle/i);
    fireEvent.change(screen.getByLabelText(/vehicle/i), { target: { value: "v1" } });
    fireEvent.change(screen.getByLabelText(/^address$/i), { target: { value: "addr1" } });

    await screen.findByRole("heading", { name: "Full Detailing" });
    fireEvent.click(screen.getByRole("button", { name: /^select$/i }));
    fireEvent.change(screen.getByLabelText(/date/i), { target: { value: "2026-09-01" } });
    fireEvent.click(screen.getByRole("button", { name: /find available slots/i }));

    fireEvent.click(await screen.findByRole("button", { name: /9:00 AM/ }));
    fireEvent.click(screen.getByRole("button", { name: /^continue$/i }));

    fireEvent.click(await screen.findByRole("button", { name: /confirm booking/i }));

    fireEvent.click(await screen.findByRole("button", { name: /^pay ₹\s?3,800$/i }));

    expect(await screen.findByText(/payment received/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /track your booking/i })).toHaveAttribute("href", "/track/bk_1");
    expect(launcherOpen).toHaveBeenCalledWith(
      expect.objectContaining({ keyId: "rzp_test_key", orderId: "order_1", amountPaise: 380_000 })
    );
  });

  it("surfaces the wallet balance at review and applies it in the draft (WAL-5)", async () => {
    let lastDraftInput: unknown;
    renderBook((path, input) => {
      switch (path) {
        case "vehicle.list":
          return [car];
        case "address.list":
          return [serviceableAddress];
        case "catalog.list":
          return [service];
        case "catalog.addOns":
          return [];
        case "wallet.balance":
          return { balancePaise: 15_000 };
        case "slots.available":
          return [
            {
              startsAt: "2026-09-01T09:00:00+05:30",
              endsAt: "2026-09-01T12:00:00+05:30",
              peakSlot: false,
              surchargeApplies: false,
            },
          ];
        case "booking.createDraft":
          lastDraftInput = input;
          return {
            booking: { id: "bk_1" },
            breakdown: {
              base: { code: "BASE", label: "Full Detailing (SUV)", amountPaise: 380_000 },
              addOns: [],
              surcharges: [],
              discounts: (input as { walletApplyPaise?: number }).walletApplyPaise
                ? [{ code: "WALLET_CREDIT", label: "Wallet credit", amountPaise: -15_000 }]
                : [],
              totalPaise: (input as { walletApplyPaise?: number }).walletApplyPaise ? 365_000 : 380_000,
              traceId: "pt_x",
            },
          };
        default:
          throw new Error(`unexpected path: ${path} ${JSON.stringify(input)}`);
      }
    });

    await screen.findByLabelText(/vehicle/i);
    fireEvent.change(screen.getByLabelText(/vehicle/i), { target: { value: "v1" } });
    fireEvent.change(screen.getByLabelText(/^address$/i), { target: { value: "addr1" } });

    await screen.findByRole("heading", { name: "Full Detailing" });
    fireEvent.click(screen.getByRole("button", { name: /^select$/i }));
    fireEvent.change(screen.getByLabelText(/date/i), { target: { value: "2026-09-01" } });
    fireEvent.click(screen.getByRole("button", { name: /find available slots/i }));
    fireEvent.click(await screen.findByRole("button", { name: /9:00 AM/ }));
    fireEvent.click(screen.getByRole("button", { name: /^continue$/i }));

    expect(await screen.findByText(/wallet balance.*₹\s?150/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: /use wallet balance/i }));

    await waitFor(() => expect((lastDraftInput as { walletApplyPaise?: number }).walletApplyPaise).toBe(15_000));
    expect(await screen.findByText(/₹\s?3,650/)).toBeInTheDocument();
  });

  it("surfaces the active subscription's remaining credits and applies one in the draft (SUB-7)", async () => {
    let lastDraftInput: unknown;
    renderBook((path, input) => {
      switch (path) {
        case "vehicle.list":
          return [car];
        case "address.list":
          return [serviceableAddress];
        case "catalog.list":
          return [service];
        case "catalog.addOns":
          return [];
        case "subscription.mine":
          return { id: "sub_1", customerId: "u1", planId: "plan_1", status: "ACTIVE", currentPeriodEnd: "2026-10-01T00:00:00Z", creditsRemaining: 2, pausedAt: null, createdAt: "2026-08-01T00:00:00Z" };
        case "slots.available":
          return [
            {
              startsAt: "2026-09-01T09:00:00+05:30",
              endsAt: "2026-09-01T12:00:00+05:30",
              peakSlot: false,
              surchargeApplies: false,
            },
          ];
        case "booking.createDraft":
          lastDraftInput = input;
          return {
            booking: { id: "bk_1" },
            breakdown: {
              base: { code: "BASE", label: "Full Detailing (SUV)", amountPaise: 380_000 },
              addOns: [],
              surcharges: [],
              discounts: (input as { useSubscriptionCredit?: boolean }).useSubscriptionCredit
                ? [{ code: "SUBSCRIPTION", label: "Subscription credit", amountPaise: -380_000 }]
                : [],
              totalPaise: (input as { useSubscriptionCredit?: boolean }).useSubscriptionCredit ? 0 : 380_000,
              traceId: "pt_x",
            },
          };
        default:
          throw new Error(`unexpected path: ${path} ${JSON.stringify(input)}`);
      }
    });

    await screen.findByLabelText(/vehicle/i);
    fireEvent.change(screen.getByLabelText(/vehicle/i), { target: { value: "v1" } });
    fireEvent.change(screen.getByLabelText(/^address$/i), { target: { value: "addr1" } });

    await screen.findByRole("heading", { name: "Full Detailing" });
    fireEvent.click(screen.getByRole("button", { name: /^select$/i }));
    fireEvent.change(screen.getByLabelText(/date/i), { target: { value: "2026-09-01" } });
    fireEvent.click(screen.getByRole("button", { name: /find available slots/i }));
    fireEvent.click(await screen.findByRole("button", { name: /9:00 AM/ }));
    fireEvent.click(screen.getByRole("button", { name: /^continue$/i }));

    expect(await screen.findByText(/2.*credit/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: /use a subscription credit/i }));

    await waitFor(() => expect((lastDraftInput as { useSubscriptionCredit?: boolean }).useSubscriptionCredit).toBe(true));
  });

  it("has no accessibility violations once the vehicle/address pickers are shown", async () => {
    const { container } = renderBook(baseResponder());
    await screen.findByLabelText(/vehicle/i);
    await expectNoA11yViolations(container);
  });
});
