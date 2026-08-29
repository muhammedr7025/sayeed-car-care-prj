import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import type { AddOn } from "@sayyed/types";
import { BookingFlow, type BookingFlowApi } from "./BookingFlow";
import type { CatalogItemView } from "../catalog/catalog-view";
import { expectNoA11yViolations } from "../../test/axe";

const service: CatalogItemView = {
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
  priceForSegment: 380_000,
};

const engineBay: AddOn = {
  id: "ao_engine",
  name: "Engine bay clean",
  description: "",
  pricePaise: 40_000,
  active: true,
  createdAt: "2026-08-01T00:00:00Z",
};

const oneSlot = [
  {
    startsAt: "2026-09-01T09:00:00+05:30",
    endsAt: "2026-09-01T12:00:00+05:30",
    peakSlot: false,
    surchargeApplies: false,
  },
];

function makeApi(over: Partial<BookingFlowApi> = {}): BookingFlowApi {
  return {
    fetchSlots: vi.fn().mockResolvedValue(oneSlot),
    createDraft: vi.fn().mockResolvedValue({
      booking: { id: "bk_1" },
      breakdown: {
        base: { code: "BASE", label: "Full Detailing (SUV)", amountPaise: 380_000 },
        addOns: [],
        surcharges: [],
        discounts: [],
        totalPaise: 380_000,
        traceId: "pt_x",
      },
    }),
    confirm: vi.fn().mockResolvedValue({ status: "PENDING_PAYMENT" }),
    ...over,
  };
}

const renderFlow = (api: BookingFlowApi = makeApi()) =>
  render(
    <BookingFlow
      services={[service]}
      addOns={[engineBay]}
      vehicleId="veh_1"
      addressId="addr_1"
      api={api}
    />
  );

const chooseServiceAndDate = () => {
  fireEvent.click(screen.getByRole("button", { name: /^select$/i }));
  fireEvent.change(screen.getByLabelText(/date/i), { target: { value: "2026-09-01" } });
};

describe("BookingFlow", () => {
  it("blocks 'Find available slots' until a service and date are chosen", () => {
    renderFlow();
    expect(screen.getByRole("button", { name: /find available slots/i })).toBeDisabled();
  });

  it("walks catalog → slot → review → confirmed", async () => {
    const api = makeApi();
    renderFlow(api);

    chooseServiceAndDate();
    fireEvent.click(screen.getByRole("button", { name: /find available slots/i }));

    await screen.findByRole("button", { name: /9:00 AM/ });
    expect(api.fetchSlots).toHaveBeenCalledWith({ serviceId: "svc_1", date: "2026-09-01" });

    fireEvent.click(screen.getByRole("button", { name: /9:00 AM/ }));
    fireEvent.click(screen.getByRole("button", { name: /^continue$/i }));

    await screen.findByRole("button", { name: /confirm booking/i });
    expect(api.createDraft).toHaveBeenCalledWith({
      vehicleId: "veh_1",
      addressId: "addr_1",
      serviceId: "svc_1",
      addOnIds: [],
      slotStartsAt: "2026-09-01T09:00:00+05:30",
    });
    expect(screen.getAllByText(/₹\s?3,800/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: /confirm booking/i }));
    await waitFor(() => expect(api.confirm).toHaveBeenCalledWith({ bookingId: "bk_1", paymentMode: "PAY_NOW" }));
    expect(await screen.findByRole("status")).toHaveTextContent(/confirmed/i);
  });

  it("calls onConfirmed with the booking id once confirm succeeds (PAY-3 hook)", async () => {
    const api = makeApi();
    const onConfirmed = vi.fn();
    render(
      <BookingFlow services={[service]} addOns={[engineBay]} vehicleId="veh_1" addressId="addr_1" api={api} onConfirmed={onConfirmed} />
    );
    chooseServiceAndDate();
    fireEvent.click(screen.getByRole("button", { name: /find available slots/i }));
    await screen.findByRole("button", { name: /9:00 AM/ });
    fireEvent.click(screen.getByRole("button", { name: /9:00 AM/ }));
    fireEvent.click(screen.getByRole("button", { name: /^continue$/i }));
    await screen.findByRole("button", { name: /confirm booking/i });
    fireEvent.click(screen.getByRole("button", { name: /confirm booking/i }));

    await waitFor(() => expect(onConfirmed).toHaveBeenCalledWith({ bookingId: "bk_1" }));
  });

  it("PAY-3: no payment toggle by default", async () => {
    renderFlow();
    chooseServiceAndDate();
    fireEvent.click(screen.getByRole("button", { name: /find available slots/i }));
    fireEvent.click(await screen.findByRole("button", { name: /9:00 AM/ }));
    fireEvent.click(screen.getByRole("button", { name: /^continue$/i }));
    await screen.findByRole("button", { name: /confirm booking/i });
    expect(screen.queryByRole("radio", { name: /pay the detailer after/i })).not.toBeInTheDocument();
  });

  it("PAY-3: with payAfterAvailable, choosing pay-after confirms without firing the payment hook", async () => {
    const api = makeApi({ confirm: vi.fn().mockResolvedValue({ status: "CONFIRMED" }) });
    const onConfirmed = vi.fn();
    render(
      <BookingFlow
        services={[service]}
        addOns={[engineBay]}
        vehicleId="veh_1"
        addressId="addr_1"
        api={api}
        onConfirmed={onConfirmed}
        payAfterAvailable
      />
    );
    chooseServiceAndDate();
    fireEvent.click(screen.getByRole("button", { name: /find available slots/i }));
    fireEvent.click(await screen.findByRole("button", { name: /9:00 AM/ }));
    fireEvent.click(screen.getByRole("button", { name: /^continue$/i }));
    await screen.findByRole("button", { name: /confirm booking/i });

    fireEvent.click(screen.getByRole("radio", { name: /pay the detailer after/i }));
    fireEvent.click(screen.getByRole("button", { name: /confirm booking/i }));

    await waitFor(() =>
      expect(api.confirm).toHaveBeenCalledWith({ bookingId: "bk_1", paymentMode: "PAY_AFTER" })
    );
    expect(onConfirmed).not.toHaveBeenCalled();
    expect(await screen.findByRole("status")).toHaveTextContent(/pay the detailer/i);
  });

  it("includes selected add-ons in the draft request", async () => {
    const api = makeApi();
    renderFlow(api);
    chooseServiceAndDate();
    fireEvent.click(screen.getByRole("checkbox", { name: /engine bay/i }));
    fireEvent.click(screen.getByRole("button", { name: /find available slots/i }));
    await screen.findByRole("button", { name: /9:00 AM/ });
    fireEvent.click(screen.getByRole("button", { name: /9:00 AM/ }));
    fireEvent.click(screen.getByRole("button", { name: /^continue$/i }));
    await waitFor(() =>
      expect(api.createDraft).toHaveBeenCalledWith(expect.objectContaining({ addOnIds: ["ao_engine"] }))
    );
  });

  it("surfaces a fetchSlots failure as an alert and stays on the catalog step", async () => {
    const api = makeApi({ fetchSlots: vi.fn().mockRejectedValue(new Error("zone offline")) });
    renderFlow(api);
    chooseServiceAndDate();
    fireEvent.click(screen.getByRole("button", { name: /find available slots/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/zone offline/i);
    expect(screen.getByRole("button", { name: /find available slots/i })).toBeInTheDocument();
  });

  it("surfaces a confirm failure (e.g. the slot was taken) as an alert and stays on review", async () => {
    const api = makeApi({
      confirm: vi.fn().mockRejectedValue(new Error("ZONE_AT_CAPACITY: slot no longer bookable")),
    });
    renderFlow(api);
    chooseServiceAndDate();
    fireEvent.click(screen.getByRole("button", { name: /find available slots/i }));
    await screen.findByRole("button", { name: /9:00 AM/ });
    fireEvent.click(screen.getByRole("button", { name: /9:00 AM/ }));
    fireEvent.click(screen.getByRole("button", { name: /^continue$/i }));
    await screen.findByRole("button", { name: /confirm booking/i });
    fireEvent.click(screen.getByRole("button", { name: /confirm booking/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/slot no longer bookable/i);
    expect(screen.getByRole("button", { name: /confirm booking/i })).toBeInTheDocument();
  });

  it("has no accessibility violations on the catalog step", async () => {
    const { container } = renderFlow();
    await expectNoA11yViolations(container);
  });

  describe("promo code (PRICE-1)", () => {
    async function reachReview(api: BookingFlowApi) {
      renderFlow(api);
      chooseServiceAndDate();
      fireEvent.click(screen.getByRole("button", { name: /find available slots/i }));
      fireEvent.click(await screen.findByRole("button", { name: /9:00 AM/ }));
      fireEvent.click(screen.getByRole("button", { name: /^continue$/i }));
      await screen.findByRole("button", { name: /confirm booking/i });
    }

    it("re-quotes with the discount once a valid promo is applied", async () => {
      const api = makeApi({
        createDraft: vi
          .fn()
          .mockResolvedValueOnce({
            booking: { id: "bk_1" },
            breakdown: {
              base: { code: "BASE", label: "Full Detailing (SUV)", amountPaise: 380_000 },
              addOns: [],
              surcharges: [],
              discounts: [],
              totalPaise: 380_000,
              traceId: "pt_x",
            },
          })
          .mockResolvedValueOnce({
            booking: { id: "bk_1" },
            breakdown: {
              base: { code: "BASE", label: "Full Detailing (SUV)", amountPaise: 380_000 },
              addOns: [],
              surcharges: [],
              discounts: [{ code: "PROMO", label: "Promo discount", amountPaise: -38_000 }],
              totalPaise: 342_000,
              traceId: "pt_y",
            },
          }),
      });
      await reachReview(api);

      fireEvent.change(screen.getByLabelText(/promo code/i), { target: { value: "welcome10" } });
      fireEvent.click(screen.getByRole("button", { name: /^apply$/i }));

      await waitFor(() =>
        expect(api.createDraft).toHaveBeenLastCalledWith(
          expect.objectContaining({ promoCode: "WELCOME10" })
        )
      );
      expect(await screen.findByText(/₹\s?3,420/)).toBeInTheDocument();
      expect(screen.getByText(/welcome10.*applied/i)).toBeInTheDocument();
      expect(screen.queryByLabelText(/promo code/i)).not.toBeInTheDocument();
    });

    it("surfaces an invalid promo code as an alert without losing the current quote", async () => {
      const api = makeApi({
        createDraft: vi
          .fn()
          .mockResolvedValueOnce({
            booking: { id: "bk_1" },
            breakdown: {
              base: { code: "BASE", label: "Full Detailing (SUV)", amountPaise: 380_000 },
              addOns: [],
              surcharges: [],
              discounts: [],
              totalPaise: 380_000,
              traceId: "pt_x",
            },
          })
          .mockRejectedValueOnce(new Error("INVALID_PROMO: unknown or expired promo code")),
      });
      await reachReview(api);

      fireEvent.change(screen.getByLabelText(/promo code/i), { target: { value: "NOPE" } });
      fireEvent.click(screen.getByRole("button", { name: /^apply$/i }));

      expect(await screen.findByRole("alert")).toHaveTextContent(/invalid_promo/i);
      expect(screen.getAllByText(/₹\s?3,800/).length).toBeGreaterThan(0);
      expect(screen.getByLabelText(/promo code/i)).toBeInTheDocument();
    });
  });

  describe("wallet balance (WAL-5)", () => {
    async function reachReview(api: BookingFlowApi, walletBalancePaise = 0) {
      render(
        <BookingFlow
          services={[service]}
          addOns={[engineBay]}
          vehicleId="veh_1"
          addressId="addr_1"
          api={api}
          walletBalancePaise={walletBalancePaise}
        />
      );
      chooseServiceAndDate();
      fireEvent.click(screen.getByRole("button", { name: /find available slots/i }));
      fireEvent.click(await screen.findByRole("button", { name: /9:00 AM/ }));
      fireEvent.click(screen.getByRole("button", { name: /^continue$/i }));
      await screen.findByRole("button", { name: /confirm booking/i });
    }

    it("hides the wallet control when the balance is zero", async () => {
      await reachReview(makeApi(), 0);
      expect(screen.queryByRole("checkbox", { name: /use wallet balance/i })).not.toBeInTheDocument();
    });

    it("shows the balance and re-quotes with walletApplyPaise once applied", async () => {
      const api = makeApi({
        createDraft: vi
          .fn()
          .mockResolvedValueOnce({
            booking: { id: "bk_1" },
            breakdown: {
              base: { code: "BASE", label: "Full Detailing (SUV)", amountPaise: 380_000 },
              addOns: [],
              surcharges: [],
              discounts: [],
              totalPaise: 380_000,
              traceId: "pt_x",
            },
          })
          .mockResolvedValueOnce({
            booking: { id: "bk_1" },
            breakdown: {
              base: { code: "BASE", label: "Full Detailing (SUV)", amountPaise: 380_000 },
              addOns: [],
              surcharges: [],
              discounts: [{ code: "WALLET_CREDIT", label: "Wallet credit", amountPaise: -15_000 }],
              totalPaise: 365_000,
              traceId: "pt_y",
            },
          }),
      });
      await reachReview(api, 15_000);

      expect(screen.getByText(/wallet balance.*₹\s?150/i)).toBeInTheDocument();
      fireEvent.click(screen.getByRole("checkbox", { name: /use wallet balance/i }));

      await waitFor(() =>
        expect(api.createDraft).toHaveBeenLastCalledWith(expect.objectContaining({ walletApplyPaise: 15_000 }))
      );
      expect(await screen.findByText(/₹\s?3,650/)).toBeInTheDocument();
    });

    it("un-checking removes the wallet credit from the next re-quote", async () => {
      const api = makeApi({
        createDraft: vi
          .fn()
          .mockResolvedValueOnce({
            booking: { id: "bk_1" },
            breakdown: {
              base: { code: "BASE", label: "Full Detailing (SUV)", amountPaise: 380_000 },
              addOns: [],
              surcharges: [],
              discounts: [],
              totalPaise: 380_000,
              traceId: "pt_x",
            },
          })
          .mockResolvedValueOnce({
            booking: { id: "bk_1" },
            breakdown: {
              base: { code: "BASE", label: "Full Detailing (SUV)", amountPaise: 380_000 },
              addOns: [],
              surcharges: [],
              discounts: [{ code: "WALLET_CREDIT", label: "Wallet credit", amountPaise: -15_000 }],
              totalPaise: 365_000,
              traceId: "pt_y",
            },
          })
          .mockResolvedValueOnce({
            booking: { id: "bk_1" },
            breakdown: {
              base: { code: "BASE", label: "Full Detailing (SUV)", amountPaise: 380_000 },
              addOns: [],
              surcharges: [],
              discounts: [],
              totalPaise: 380_000,
              traceId: "pt_z",
            },
          }),
      });
      await reachReview(api, 15_000);

      fireEvent.click(screen.getByRole("checkbox", { name: /use wallet balance/i }));
      await waitFor(() =>
        expect(api.createDraft).toHaveBeenLastCalledWith(expect.objectContaining({ walletApplyPaise: 15_000 }))
      );

      fireEvent.click(screen.getByRole("checkbox", { name: /use wallet balance/i }));
      await waitFor(() => expect(api.createDraft).toHaveBeenCalledTimes(3));
      const mockCreateDraft = api.createDraft as ReturnType<typeof vi.fn>;
      const lastArgs = mockCreateDraft.mock.calls[2]?.[0];
      expect(lastArgs).not.toHaveProperty("walletApplyPaise");
    });
  });

  describe("subscription credit (SUB-7)", () => {
    async function reachReview(api: BookingFlowApi, subscriptionCreditsRemaining = 0) {
      render(
        <BookingFlow
          services={[service]}
          addOns={[engineBay]}
          vehicleId="veh_1"
          addressId="addr_1"
          api={api}
          subscriptionCreditsRemaining={subscriptionCreditsRemaining}
        />
      );
      chooseServiceAndDate();
      fireEvent.click(screen.getByRole("button", { name: /find available slots/i }));
      fireEvent.click(await screen.findByRole("button", { name: /9:00 AM/ }));
      fireEvent.click(screen.getByRole("button", { name: /^continue$/i }));
      await screen.findByRole("button", { name: /confirm booking/i });
    }

    it("hides the credit control when no credits remain", async () => {
      await reachReview(makeApi(), 0);
      expect(screen.queryByRole("checkbox", { name: /use a subscription credit/i })).not.toBeInTheDocument();
    });

    it("shows remaining credits and re-quotes with useSubscriptionCredit once applied", async () => {
      const api = makeApi({
        createDraft: vi
          .fn()
          .mockResolvedValueOnce({
            booking: { id: "bk_1" },
            breakdown: {
              base: { code: "BASE", label: "Full Detailing (SUV)", amountPaise: 380_000 },
              addOns: [],
              surcharges: [],
              discounts: [],
              totalPaise: 380_000,
              traceId: "pt_x",
            },
          })
          .mockResolvedValueOnce({
            booking: { id: "bk_1" },
            breakdown: {
              base: { code: "BASE", label: "Full Detailing (SUV)", amountPaise: 380_000 },
              addOns: [],
              surcharges: [],
              discounts: [{ code: "SUBSCRIPTION", label: "Subscription credit", amountPaise: -380_000 }],
              totalPaise: 0,
              traceId: "pt_y",
            },
          }),
      });
      await reachReview(api, 3);

      expect(screen.getByText(/3.*credit/i)).toBeInTheDocument();
      fireEvent.click(screen.getByRole("checkbox", { name: /use a subscription credit/i }));

      await waitFor(() =>
        expect(api.createDraft).toHaveBeenLastCalledWith(expect.objectContaining({ useSubscriptionCredit: true }))
      );
      expect(await screen.findByRole("rowheader", { name: /subscription credit/i })).toBeInTheDocument();
    });
  });
});
