import { NextResponse } from "next/server";
import { handleRazorpayWebhook } from "@sayyed/api/webhooks/razorpay";
import { createBaseContext } from "@sayyed/api/context";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const rawBody = await req.text();
  const ctx = createBaseContext();

  if (!ctx.repos) {
    return NextResponse.json({ error: "server not configured" }, { status: 500 });
  }

  const result = await handleRazorpayWebhook({
    rawBody,
    signature: req.headers.get("x-razorpay-signature"),
    eventId: req.headers.get("x-razorpay-event-id"),
    webhookSecret: process.env["RAZORPAY_WEBHOOK_SECRET"] ?? "",
    repos: ctx.repos,
    notificationSender: ctx.notificationSender,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ processed: result.processed });
}
