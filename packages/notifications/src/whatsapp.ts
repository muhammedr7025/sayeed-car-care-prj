import type { NotificationEvent, NotificationChannel } from "@sayyed/types";

/**
 * PRD §8.11 event → WhatsApp template name. The exact approved template
 * *contents* (and therefore the real parameter contract below) don't exist
 * until Meta approves them under INF2-2 — these names are this adapter's
 * placeholder convention, not a live registration.
 */
const EVENT_TEMPLATES: Record<NotificationEvent, string> = {
  BOOKING_CONFIRMED: "booking_confirmed",
  BOOKING_REMINDER_T1_DAY: "booking_reminder_1_day",
  BOOKING_REMINDER_T1_HOUR: "booking_reminder_1_hour",
  WORKER_EN_ROUTE: "worker_en_route",
  WORKER_ARRIVED: "worker_arrived",
  ADDITIONAL_WORK_REQUESTED: "additional_work_requested",
  SERVICE_COMPLETED: "service_completed",
  INVOICE_READY: "invoice_ready",
  SUBSCRIPTION_RENEWAL: "subscription_renewal",
  WIN_BACK: "win_back",
  MARKETING_CAMPAIGN: "marketing_campaign",
};

export interface WhatsAppSendRequest {
  to: string;
  event: NotificationEvent;
  payload: Record<string, unknown>;
}

export interface WhatsAppApiRequest {
  url: string;
  body: {
    messaging_product: "whatsapp";
    to: string;
    type: "template";
    template: {
      name: string;
      language: { code: string };
      components: Array<{ type: "body"; parameters: Array<{ type: "text"; text: string }> }>;
    };
  };
}

/**
 * Deterministically maps a notification event to a WhatsApp Business Cloud
 * API request body. Payload values become template parameters ordered by
 * key name — a stated simplification, since the real positional order is
 * fixed by whatever template Meta actually approves (INF2-2); this at least
 * makes the shape stable and testable ahead of that.
 */
export function buildWhatsAppRequest(phoneNumberId: string, request: WhatsAppSendRequest): WhatsAppApiRequest {
  const parameters = Object.keys(request.payload)
    .sort()
    .map((key) => ({ type: "text" as const, text: String(request.payload[key]) }));

  return {
    url: `https://graph.facebook.com/v20.0/${phoneNumberId}/messages`,
    body: {
      messaging_product: "whatsapp",
      to: request.to,
      type: "template",
      template: {
        name: EVENT_TEMPLATES[request.event],
        language: { code: "en" },
        components: parameters.length > 0 ? [{ type: "body", parameters }] : [],
      },
    },
  };
}

export interface WhatsAppNotificationSenderArgs {
  accessToken: string;
  phoneNumberId: string;
  /**
   * `send()` below only receives a `bookingId`, never a raw phone number —
   * this resolves one internally. Keeping the lookup out of the send-args
   * shape matters because that shape is shared with anything worker-facing
   * elsewhere in the system (non-negotiable #5: workers never see raw
   * customer phone numbers in any API response); this adapter runs
   * server-side only and is never itself exposed over an API.
   * `null` means "nothing on file" — a silent no-op, not an error.
   */
  resolvePhone: (bookingId: string) => Promise<string | null>;
  fetchImpl?: typeof fetch;
}

export interface NotificationSenderLike {
  send: (args: {
    event: NotificationEvent;
    channels: NotificationChannel[];
    bookingId: string;
    payload: Record<string, unknown>;
  }) => Promise<void>;
}

/**
 * A real WhatsApp Business Cloud API adapter (WA-5). Structurally matches
 * `@sayyed/api`'s `NotificationSender` port without importing it — this
 * package stays a leaf with no dependency on `@sayyed/api`. Only acts when
 * `WHATSAPP` is among the requested channels, so it composes cleanly
 * alongside a future email sender on the same `NotificationSender` slot.
 */
export function createWhatsAppNotificationSender(args: WhatsAppNotificationSenderArgs): NotificationSenderLike {
  return {
    async send(input) {
      if (!input.channels.includes("WHATSAPP")) return;

      const to = await args.resolvePhone(input.bookingId);
      if (!to) return;

      const { url, body } = buildWhatsAppRequest(args.phoneNumberId, { to, event: input.event, payload: input.payload });
      const doFetch = args.fetchImpl ?? fetch;
      const res = await doFetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${args.accessToken}` },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        throw new Error(`WhatsApp send failed with status ${res.status}`);
      }
    },
  };
}
