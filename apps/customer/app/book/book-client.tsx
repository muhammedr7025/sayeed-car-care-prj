"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@sayyed/ui";
import { useTRPC, type RouterOutputs } from "../../lib/trpc";
import { BookingFlow } from "../../components/booking/BookingFlow";
import { QuickAddressForm } from "../../components/address/QuickAddressForm";
import { CheckoutButton } from "../../components/payment/CheckoutButton";
import { razorpayCheckoutLauncher } from "../../lib/razorpay-checkout";

type CatalogListOutput = RouterOutputs["catalog"]["list"];
type AddOnsOutput = RouterOutputs["catalog"]["addOns"];

/**
 * The connected booking page (BOOK-2) — garage + address pickers feeding the
 * `BookingFlow` component, all through real tRPC calls now that `VEH-1`'s
 * garage and `address.list`/`address.create` exist. The address picker is
 * `QuickAddressForm` (manual entry) rather than LOC-3's Places-driven form —
 * that one needs `INF-5`'s live Maps key.
 */
export function BookClient() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  const vehicles = useQuery(trpc.vehicle.list.queryOptions());
  const addresses = useQuery(trpc.address.list.queryOptions());
  const services = useQuery(trpc.catalog.list.queryOptions({}));
  const addOns = useQuery(trpc.catalog.addOns.queryOptions());
  // WAL-5/SUB-7 — both supplementary; neither is part of the blocking
  // `loading`/`loadError` gate below, so a slow or failed lookup never
  // stalls booking.
  const wallet = useQuery(trpc.wallet.balance.queryOptions());
  const mySubscription = useQuery(trpc.subscription.mine.queryOptions());

  const createAddress = useMutation(trpc.address.create.mutationOptions());
  const createDraft = useMutation(trpc.booking.createDraft.mutationOptions());
  const confirmBooking = useMutation(trpc.booking.confirm.mutationOptions());
  const createOrder = useMutation(trpc.payment.createOrder.mutationOptions());

  const [vehicleId, setVehicleId] = useState("");
  const [addressId, setAddressId] = useState("");
  const [addingAddress, setAddingAddress] = useState(false);
  const [order, setOrder] = useState<{ orderId: string; amountPaise: number; keyId: string } | null>(null);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [paid, setPaid] = useState(false);
  const [confirmedBookingId, setConfirmedBookingId] = useState<string | null>(null);

  async function handleConfirmed({ bookingId }: { bookingId: string }) {
    setOrderError(null);
    setConfirmedBookingId(bookingId);
    try {
      setOrder(await createOrder.mutateAsync({ bookingId }));
    } catch (err) {
      setOrderError(err instanceof Error ? err.message : "Could not start payment. Please try again.");
    }
  }

  const loading = vehicles.isLoading || addresses.isLoading || services.isLoading || addOns.isLoading;
  const loadError = vehicles.error ?? addresses.error ?? services.error ?? addOns.error;

  if (loading) {
    return (
      <main className="portal">
        <p role="status">Loading your booking options…</p>
      </main>
    );
  }
  if (loadError) {
    return (
      <main className="portal">
        <p role="alert">Could not load your booking options. Please try again.</p>
      </main>
    );
  }

  const myVehicles = vehicles.data ?? [];
  const myAddresses = addresses.data ?? [];
  const myServices: CatalogListOutput = services.data ?? [];
  const myAddOns: AddOnsOutput = addOns.data ?? [];
  const selectedAddress = myAddresses.find((a) => a.id === addressId) ?? null;

  return (
    <main className="portal">
      <h1>Book a service</h1>

      {myVehicles.length === 0 ? (
        <p>
          You have no vehicles yet. <a href="/garage">Add one to your garage</a> first.
        </p>
      ) : (
        <>
          <label htmlFor="book-vehicle">Vehicle</label>
          <select id="book-vehicle" value={vehicleId} onChange={(event) => setVehicleId(event.target.value)}>
            <option value="">Choose a vehicle</option>
            {myVehicles.map((vehicle) => (
              <option key={vehicle.id} value={vehicle.id}>
                {[vehicle.make, vehicle.model].filter(Boolean).join(" ")}
                {vehicle.plate ? ` (${vehicle.plate})` : ""}
              </option>
            ))}
          </select>
        </>
      )}

      <label htmlFor="book-address">Address</label>
      <select id="book-address" value={addressId} onChange={(event) => setAddressId(event.target.value)}>
        <option value="">Choose an address</option>
        {myAddresses.map((address) => (
          <option key={address.id} value={address.id}>
            {address.line}
            {address.zoneId ? "" : " (not yet serviceable)"}
          </option>
        ))}
      </select>

      {addingAddress ? (
        <QuickAddressForm
          onSubmit={async (values) => {
            const result = await createAddress.mutateAsync(values);
            await addresses.refetch();
            setAddressId(result.address.id);
            setAddingAddress(false);
          }}
        />
      ) : (
        <Button type="button" variant="ghost" onClick={() => setAddingAddress(true)}>
          + Add a new address
        </Button>
      )}

      {addressId && selectedAddress && !selectedAddress.zoneId ? (
        <p role="alert">This address is not in a serviceable area yet.</p>
      ) : null}

      {vehicleId && addressId && selectedAddress?.zoneId ? (
        <BookingFlow
          services={myServices}
          addOns={myAddOns}
          vehicleId={vehicleId}
          addressId={addressId}
          onConfirmed={handleConfirmed}
          walletBalancePaise={wallet.data?.balancePaise ?? 0}
          subscriptionCreditsRemaining={
            mySubscription.data?.status === "ACTIVE" ? mySubscription.data.creditsRemaining : 0
          }
          api={{
            fetchSlots: ({ serviceId, date }) =>
              queryClient.fetchQuery(
                trpc.slots.available.queryOptions({
                  zoneId: selectedAddress.zoneId as string,
                  serviceId,
                  date,
                })
              ),
            createDraft: (args) => createDraft.mutateAsync(args),
            confirm: (args) => confirmBooking.mutateAsync(args),
          }}
        />
      ) : null}

      {orderError ? <p role="alert">{orderError}</p> : null}
      {order && !paid ? (
        <CheckoutButton
          launcher={razorpayCheckoutLauncher}
          keyId={order.keyId}
          orderId={order.orderId}
          amountPaise={order.amountPaise}
          onPaid={() => setPaid(true)}
        />
      ) : null}
      {paid ? (
        <p role="status">
          Payment received — confirming your booking now.{" "}
          {confirmedBookingId ? <a href={`/track/${confirmedBookingId}`}>Track your booking</a> : null}
        </p>
      ) : null}
    </main>
  );
}
