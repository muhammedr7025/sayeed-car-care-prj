import { describe, it, expect, vi } from "vitest";
import { createInMemoryRealtimeChannel } from "./realtime";

describe("createInMemoryRealtimeChannel", () => {
  it("delivers a published event to a subscriber on the same channel", async () => {
    const realtime = createInMemoryRealtimeChannel();
    const listener = vi.fn();
    realtime.subscribe("booking:bk_1", listener);

    await realtime.publish("booking:bk_1", "position", { lat: 1, lng: 2 });

    expect(listener).toHaveBeenCalledWith("position", { lat: 1, lng: 2 });
  });

  it("never delivers to a subscriber on a different channel", async () => {
    const realtime = createInMemoryRealtimeChannel();
    const listener = vi.fn();
    realtime.subscribe("booking:bk_2", listener);

    await realtime.publish("booking:bk_1", "position", { lat: 1, lng: 2 });

    expect(listener).not.toHaveBeenCalled();
  });

  it("delivers to every subscriber on the channel", async () => {
    const realtime = createInMemoryRealtimeChannel();
    const a = vi.fn();
    const b = vi.fn();
    realtime.subscribe("booking:bk_1", a);
    realtime.subscribe("booking:bk_1", b);

    await realtime.publish("booking:bk_1", "position", { lat: 1, lng: 2 });

    expect(a).toHaveBeenCalledOnce();
    expect(b).toHaveBeenCalledOnce();
  });

  it("stops delivering once unsubscribed", async () => {
    const realtime = createInMemoryRealtimeChannel();
    const listener = vi.fn();
    const unsubscribe = realtime.subscribe("booking:bk_1", listener);
    unsubscribe();

    await realtime.publish("booking:bk_1", "position", { lat: 1, lng: 2 });

    expect(listener).not.toHaveBeenCalled();
  });

  it("is a no-op publishing to a channel with no subscribers", async () => {
    const realtime = createInMemoryRealtimeChannel();
    await realtime.publish("nobody:listening", "position", {});
    // reaching here without throwing is the assertion
    expect(true).toBe(true);
  });
});
