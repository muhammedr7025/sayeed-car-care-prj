"use client";

import { useState, type FormEvent } from "react";
import { Button, formatPaiseINR } from "@sayyed/ui";
import type { AddOn } from "@sayyed/types";
import type { PricingBreakdown } from "@sayyed/pricing-engine";
import { ServiceCard } from "../catalog/ServiceCard";
import { AddOnPicker } from "../catalog/AddOnPicker";
import { PriceBreakdown } from "../pricing/PriceBreakdown";
import { SlotPicker, type BookableSlot } from "./SlotPicker";
import type { CatalogItemView } from "../catalog/catalog-view";

export interface DraftResult {
  booking: { id: string };
  breakdown: PricingBreakdown;
}

export interface BookingFlowApi {
  fetchSlots: (args: { serviceId: string; date: string }) => Promise<BookableSlot[]>;
  createDraft: (args: {
    vehicleId: string;
    addressId: string;
    serviceId: string;
    addOnIds: string[];
    slotStartsAt: string;
    promoCode?: string;
    walletApplyPaise?: number;
    useSubscriptionCredit?: boolean;
  }) => Promise<DraftResult>;
  confirm: (args: { bookingId: string; paymentMode?: "PAY_NOW" | "PAY_AFTER" }) => Promise<{ status: string }>;
}

export interface BookingFlowProps {
  services: CatalogItemView[];
  addOns: AddOn[];
  vehicleId: string;
  addressId: string;
  api: BookingFlowApi;
  /** Fired once `api.confirm` succeeds *and the booking needs online payment*
   *  (DRAFT→PENDING_PAYMENT) so the parent can pick up the payment step
   *  (PAY-3) — e.g. creating a Razorpay order and showing the checkout
   *  widget. NOT fired for a pay-after-service confirm (already CONFIRMED). */
  onConfirmed?: (args: { bookingId: string }) => void;
  /** When true, a pay-now / pay-after-service choice is shown at review
   *  (PAY-3). Off by default — a zone only offers this once an admin
   *  enables it (ADM-2), and nothing exposes that flag to the client yet. */
  payAfterAvailable?: boolean;
  /** The customer's current wallet balance in paise (WAL-5). The apply
   *  control is hidden entirely when this is 0 — nothing to offer. */
  walletBalancePaise?: number;
  /** Credits left on the customer's active subscription (SUB-7). The apply
   *  control is hidden entirely when this is 0. */
  subscriptionCreditsRemaining?: number;
}

type Step = "catalog" | "slot" | "review" | "confirmed";

/** Catalog → slot → price → confirm (PRD §5, §8.3). Each step's request comes
 *  straight from the Pricing/Booking Engine's response — the component never
 *  computes a price itself. */
export function BookingFlow({
  services,
  addOns,
  vehicleId,
  addressId,
  api,
  onConfirmed,
  payAfterAvailable = false,
  walletBalancePaise = 0,
  subscriptionCreditsRemaining = 0,
}: BookingFlowProps) {
  const [step, setStep] = useState<Step>("catalog");
  const [paymentMode, setPaymentMode] = useState<"PAY_NOW" | "PAY_AFTER">("PAY_NOW");
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [addOnIds, setAddOnIds] = useState<string[]>([]);
  const [date, setDate] = useState("");
  const [slots, setSlots] = useState<BookableSlot[]>([]);
  const [slotStartsAt, setSlotStartsAt] = useState<string | null>(null);
  const [draft, setDraft] = useState<DraftResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [promoCode, setPromoCode] = useState("");
  const [appliedPromoCode, setAppliedPromoCode] = useState<string | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [applyingPromo, setApplyingPromo] = useState(false);
  const [walletApplied, setWalletApplied] = useState(false);
  const [subscriptionCreditApplied, setSubscriptionCreditApplied] = useState(false);

  const selectedService = services.find((s) => s.id === serviceId) ?? null;

  async function handleFindSlots(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!serviceId || !date || busy) return;
    setBusy(true);
    setError(null);
    try {
      setSlots(await api.fetchSlots({ serviceId, date }));
      setStep("slot");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load slots. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleContinueToReview() {
    if (!serviceId || !slotStartsAt || busy) return;
    setBusy(true);
    setError(null);
    try {
      setDraft(await api.createDraft({ vehicleId, addressId, serviceId, addOnIds, slotStartsAt }));
      setStep("review");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not price this booking. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleApplyPromo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!serviceId || !slotStartsAt || !promoCode.trim() || applyingPromo) return;
    setApplyingPromo(true);
    setPromoError(null);
    try {
      const trimmed = promoCode.trim();
      setDraft(
        await api.createDraft({
          vehicleId,
          addressId,
          serviceId,
          addOnIds,
          slotStartsAt,
          promoCode: trimmed,
          ...(walletApplied ? { walletApplyPaise: walletBalancePaise } : {}),
          ...(subscriptionCreditApplied ? { useSubscriptionCredit: true } : {}),
        })
      );
      setAppliedPromoCode(trimmed);
    } catch (err) {
      setPromoError(err instanceof Error ? err.message : "Could not apply that promo code.");
    } finally {
      setApplyingPromo(false);
    }
  }

  /** Applies or removes the wallet credit and re-quotes (WAL-5). The applied
   *  promo, if any, carries forward — this only toggles the wallet line. */
  async function handleToggleWallet() {
    if (!serviceId || !slotStartsAt || busy) return;
    const nextApplied = !walletApplied;
    setBusy(true);
    setError(null);
    try {
      setDraft(
        await api.createDraft({
          vehicleId,
          addressId,
          serviceId,
          addOnIds,
          slotStartsAt,
          ...(appliedPromoCode ? { promoCode: appliedPromoCode } : {}),
          ...(nextApplied ? { walletApplyPaise: walletBalancePaise } : {}),
          ...(subscriptionCreditApplied ? { useSubscriptionCredit: true } : {}),
        })
      );
      setWalletApplied(nextApplied);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not apply your wallet balance. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  /** Applies or removes the subscription credit and re-quotes (SUB-7). Any
   *  applied promo/wallet credit carries forward — this only toggles the
   *  subscription-credit line. */
  async function handleToggleSubscriptionCredit() {
    if (!serviceId || !slotStartsAt || busy) return;
    const nextApplied = !subscriptionCreditApplied;
    setBusy(true);
    setError(null);
    try {
      setDraft(
        await api.createDraft({
          vehicleId,
          addressId,
          serviceId,
          addOnIds,
          slotStartsAt,
          ...(appliedPromoCode ? { promoCode: appliedPromoCode } : {}),
          ...(walletApplied ? { walletApplyPaise: walletBalancePaise } : {}),
          ...(nextApplied ? { useSubscriptionCredit: true } : {}),
        })
      );
      setSubscriptionCreditApplied(nextApplied);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not apply your subscription credit. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirm() {
    if (!draft || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.confirm({ bookingId: draft.booking.id, paymentMode });
      if (paymentMode === "PAY_NOW") {
        onConfirmed?.({ bookingId: draft.booking.id });
      }
      setStep("confirmed");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not confirm this booking. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (step === "confirmed") {
    return (
      <p role="status">
        {paymentMode === "PAY_AFTER"
          ? "Booking confirmed! Pay the detailer (cash / UPI) once the job is done."
          : "Booking confirmed! We will see you at your chosen time."}
      </p>
    );
  }

  return (
    <div className="scc-booking-flow">
      {error ? <p role="alert">{error}</p> : null}

      {step === "catalog" ? (
        <form onSubmit={handleFindSlots}>
          <ul aria-label="Choose a service" className="scc-service-list">
            {services.map((service) => (
              <li key={service.id}>
                <ServiceCard
                  service={service}
                  selected={service.id === serviceId}
                  onSelect={setServiceId}
                />
              </li>
            ))}
          </ul>

          {selectedService ? (
            <AddOnPicker addOns={addOns} selectedIds={addOnIds} onChange={setAddOnIds} />
          ) : null}

          <label htmlFor="booking-date">Date</label>
          <input
            id="booking-date"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />

          <Button type="submit" disabled={!serviceId || !date || busy}>
            {busy ? "Finding slots…" : "Find available slots"}
          </Button>
        </form>
      ) : null}

      {step === "slot" ? (
        <div>
          <SlotPicker slots={slots} selected={slotStartsAt ?? undefined} onSelect={setSlotStartsAt} />
          <Button type="button" onClick={handleContinueToReview} disabled={!slotStartsAt || busy}>
            {busy ? "Pricing…" : "Continue"}
          </Button>
        </div>
      ) : null}

      {step === "review" && draft ? (
        <div>
          <PriceBreakdown breakdown={draft.breakdown} />

          {appliedPromoCode ? (
            <p>Promo &ldquo;{appliedPromoCode}&rdquo; applied.</p>
          ) : (
            <form onSubmit={handleApplyPromo}>
              <label htmlFor="booking-promo">Promo code</label>
              <input
                id="booking-promo"
                value={promoCode}
                onChange={(event) => setPromoCode(event.target.value.toUpperCase())}
              />
              <Button type="submit" disabled={!promoCode.trim() || applyingPromo}>
                {applyingPromo ? "Applying…" : "Apply"}
              </Button>
            </form>
          )}
          {promoError ? <p role="alert">{promoError}</p> : null}

          {walletBalancePaise > 0 ? (
            <p>
              Wallet balance: {formatPaiseINR(walletBalancePaise)}
              <label>
                <input
                  type="checkbox"
                  checked={walletApplied}
                  disabled={busy}
                  onChange={handleToggleWallet}
                />
                Use wallet balance
              </label>
            </p>
          ) : null}

          {subscriptionCreditsRemaining > 0 ? (
            <p>
              {subscriptionCreditsRemaining} subscription credit{subscriptionCreditsRemaining === 1 ? "" : "s"}{" "}
              remaining
              <label>
                <input
                  type="checkbox"
                  checked={subscriptionCreditApplied}
                  disabled={busy}
                  onChange={handleToggleSubscriptionCredit}
                />
                Use a subscription credit
              </label>
            </p>
          ) : null}

          {payAfterAvailable ? (
            <fieldset>
              <legend>Payment</legend>
              <label>
                <input
                  type="radio"
                  name="payment-mode"
                  value="PAY_NOW"
                  checked={paymentMode === "PAY_NOW"}
                  onChange={() => setPaymentMode("PAY_NOW")}
                />
                Pay now
              </label>
              <label>
                <input
                  type="radio"
                  name="payment-mode"
                  value="PAY_AFTER"
                  checked={paymentMode === "PAY_AFTER"}
                  onChange={() => setPaymentMode("PAY_AFTER")}
                />
                Pay the detailer after the job (cash / UPI)
              </label>
            </fieldset>
          ) : null}

          <Button type="button" onClick={handleConfirm} disabled={busy}>
            {busy ? "Confirming…" : "Confirm booking"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
