import { describe, it, expect, vi } from "vitest";
import { processWebhookOnce, createInMemoryProcessedEventStore } from "./webhook";

describe("processWebhookOnce", () => {
  it("runs the handler once and marks the event", async () => {
    const store = createInMemoryProcessedEventStore();
    const handler = vi.fn().mockResolvedValue(undefined);

    const first = await processWebhookOnce({ eventId: "evt_1", store, handler });
    expect(first).toEqual({ processed: true });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(await store.hasProcessed("evt_1")).toBe(true);
  });

  it("does not re-run the handler for a replayed event id", async () => {
    const store = createInMemoryProcessedEventStore();
    const handler = vi.fn().mockResolvedValue(undefined);

    await processWebhookOnce({ eventId: "evt_1", store, handler });
    const replay = await processWebhookOnce({ eventId: "evt_1", store, handler });

    expect(replay).toEqual({ processed: false });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("leaves the event unmarked when the handler throws, so a retry can succeed", async () => {
    const store = createInMemoryProcessedEventStore();
    const handler = vi
      .fn()
      .mockRejectedValueOnce(new Error("transient"))
      .mockResolvedValueOnce(undefined);

    await expect(processWebhookOnce({ eventId: "evt_1", store, handler })).rejects.toThrow("transient");
    expect(await store.hasProcessed("evt_1")).toBe(false);

    const retry = await processWebhookOnce({ eventId: "evt_1", store, handler });
    expect(retry).toEqual({ processed: true });
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it("tracks distinct event ids independently", async () => {
    const store = createInMemoryProcessedEventStore();
    const handler = vi.fn().mockResolvedValue(undefined);
    await processWebhookOnce({ eventId: "evt_1", store, handler });
    await processWebhookOnce({ eventId: "evt_2", store, handler });
    expect(handler).toHaveBeenCalledTimes(2);
  });
});
