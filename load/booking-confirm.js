// NFR-3 — load test for the two hot write paths: booking.confirm (tRPC) and the
// Razorpay payment.captured webhook. Run against a disposable staging stack:
//
//   BASE_URL=https://staging.sayyedcarcare.in \
//   RZP_WEBHOOK_SECRET=... \
//   k6 run load/booking-confirm.js
//
// Thresholds below are the documented Phase-1 budget; a regression that breaks
// one of them is a release blocker and must be paired with a fix + a regression
// test (unit-level where the bottleneck is, per the ticket).
import http from "k6/http";
import { check } from "k6";
import crypto from "k6/crypto";

const BASE_URL = __ENV.BASE_URL || "http://localhost:3000";
const RZP_WEBHOOK_SECRET = __ENV.RZP_WEBHOOK_SECRET || "test-secret";

export const options = {
  scenarios: {
    confirm: {
      executor: "ramping-vus",
      exec: "confirmBooking",
      startVUs: 0,
      stages: [
        { duration: "30s", target: 20 },
        { duration: "2m", target: 20 },
        { duration: "30s", target: 0 },
      ],
    },
    webhook: {
      executor: "constant-arrival-rate",
      exec: "paymentCapturedWebhook",
      rate: 30,
      timeUnit: "1s",
      duration: "3m",
      preAllocatedVUs: 20,
      maxVUs: 50,
    },
  },
  thresholds: {
    "http_req_duration{scenario:confirm}": ["p(95)<800", "p(99)<1500"],
    "http_req_duration{scenario:webhook}": ["p(95)<400", "p(99)<900"],
    "checks{scenario:confirm}": ["rate>0.99"],
    "checks{scenario:webhook}": ["rate>0.99"],
    http_req_failed: ["rate<0.01"],
  },
};

export function confirmBooking() {
  // A pre-seeded DRAFT booking id is expected in BOOKING_IDS (comma-separated).
  const ids = (__ENV.BOOKING_IDS || "").split(",").filter(Boolean);
  if (ids.length === 0) return;
  const bookingId = ids[Math.floor(Math.random() * ids.length)];
  const res = http.post(
    `${BASE_URL}/api/trpc/booking.confirm`,
    JSON.stringify({ json: { bookingId, paymentMode: "PAY_AFTER" } }),
    { headers: { "Content-Type": "application/json" } },
  );
  check(res, { "confirm 2xx": (r) => r.status >= 200 && r.status < 300 });
}

export function paymentCapturedWebhook() {
  const body = JSON.stringify({
    event: "payment.captured",
    payload: { payment: { entity: { notes: { bookingId: `bk_load_${__VU}_${__ITER}` } } } },
  });
  const signature = crypto.hmac("sha256", RZP_WEBHOOK_SECRET, body, "hex");
  const res = http.post(`${BASE_URL}/api/webhooks/razorpay`, body, {
    headers: {
      "Content-Type": "application/json",
      "x-razorpay-signature": signature,
      "x-razorpay-event-id": `evt_load_${__VU}_${__ITER}`,
    },
  });
  check(res, { "webhook 2xx": (r) => r.status >= 200 && r.status < 300 });
}
