export interface OrderRequest {
  bookingId: string;
  amountPaise: number;
  currency?: string;
}

/** Shape of a Razorpay Orders API request body (the HTTP call is the caller's). */
export interface RazorpayOrderPayload {
  amount: number;
  currency: string;
  receipt: string;
  notes: Record<string, string>;
}

/** Deterministically maps a booking to a Razorpay order request. */
export function buildOrderPayload(request: OrderRequest): RazorpayOrderPayload {
  if (!Number.isInteger(request.amountPaise) || request.amountPaise <= 0) {
    throw new RangeError("amountPaise must be a positive integer");
  }
  return {
    amount: request.amountPaise,
    currency: request.currency ?? "INR",
    receipt: request.bookingId,
    notes: { bookingId: request.bookingId },
  };
}
