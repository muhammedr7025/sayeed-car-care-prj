import { describe, it, expect, vi } from "vitest";
import { createOfflineQueue, type QueueStorage, type QueuedAction } from "./offline-queue";

function memoryStorage(seed: QueuedAction[] = []): QueueStorage {
  let store = [...seed];
  return {
    read: () => [...store],
    write: (actions) => {
      store = [...actions];
    },
  };
}

const action = (id: string) => ({ id, path: "job.arrive", payload: { jobId: id } });

describe("createOfflineQueue", () => {
  it("sends immediately when online and does not queue", async () => {
    const send = vi.fn().mockResolvedValue(undefined);
    const q = createOfflineQueue({ storage: memoryStorage(), send, isOffline: () => false });

    const result = await q.enqueue(action("a"));
    expect(result).toEqual({ queued: false });
    expect(send).toHaveBeenCalledOnce();
    expect(q.pending()).toEqual([]);
  });

  it("queues (does not send) when offline", async () => {
    const send = vi.fn();
    const q = createOfflineQueue({ storage: memoryStorage(), send, isOffline: () => true });

    expect(await q.enqueue(action("a"))).toEqual({ queued: true });
    expect(send).not.toHaveBeenCalled();
    expect(q.pending().map((a) => a.id)).toEqual(["a"]);
  });

  it("queues when a send throws and the device is offline by then", async () => {
    let offline = false;
    const send = vi.fn().mockImplementation(() => {
      offline = true;
      return Promise.reject(new Error("network"));
    });
    const q = createOfflineQueue({ storage: memoryStorage(), send, isOffline: () => offline });

    expect(await q.enqueue(action("a"))).toEqual({ queued: true });
    expect(q.pending()).toHaveLength(1);
  });

  it("re-throws a send error that is not an offline condition", async () => {
    const send = vi.fn().mockRejectedValue(new Error("PRECONDITION_FAILED"));
    const q = createOfflineQueue({ storage: memoryStorage(), send, isOffline: () => false });
    await expect(q.enqueue(action("a"))).rejects.toThrow("PRECONDITION_FAILED");
  });

  it("a re-enqueue of the same id replaces, never duplicates", async () => {
    const q = createOfflineQueue({ storage: memoryStorage(), send: vi.fn(), isOffline: () => true });
    await q.enqueue(action("a"));
    await q.enqueue(action("a"));
    expect(q.pending()).toHaveLength(1);
  });

  it("flush replays oldest-first and drains the queue on reconnect", async () => {
    const storage = memoryStorage();
    const q = createOfflineQueue({ storage, send: vi.fn(), isOffline: () => true });
    await q.enqueue(action("a"));
    await q.enqueue(action("b"));
    await q.enqueue(action("c"));

    const sentOrder: string[] = [];
    const online = createOfflineQueue({
      storage,
      isOffline: () => false,
      send: async (a) => {
        sentOrder.push(a.id);
      },
    });

    const result = await online.flush();
    expect(result).toEqual({ sent: 3, remaining: 0 });
    expect(sentOrder).toEqual(["a", "b", "c"]);
  });

  it("flush stops at the first still-failing action, preserving order", async () => {
    const storage = memoryStorage();
    const q = createOfflineQueue({ storage, send: vi.fn(), isOffline: () => true });
    await q.enqueue(action("a"));
    await q.enqueue(action("b"));

    const online = createOfflineQueue({
      storage,
      isOffline: () => false,
      send: async (a) => {
        if (a.id === "b") throw new Error("still flaky");
      },
    });

    const result = await online.flush();
    expect(result.sent).toBe(1);
    expect(online.pending().map((a) => a.id)).toEqual(["b"]);
    expect(online.pending()[0]!.attempts).toBe(1);
  });

  it("drops a poison action after maxAttempts so the rest can drain", async () => {
    const storage = memoryStorage([
      { id: "poison", path: "x", payload: {}, enqueuedAt: "2026-01-01T00:00:00.000Z", attempts: 7 },
      { id: "ok", path: "x", payload: {}, enqueuedAt: "2026-01-01T00:00:01.000Z", attempts: 0 },
    ]);
    const online = createOfflineQueue({
      storage,
      maxAttempts: 8,
      isOffline: () => false,
      send: async (a) => {
        if (a.id === "poison") throw new Error("always fails");
      },
    });

    const result = await online.flush();
    expect(result).toEqual({ sent: 1, remaining: 0 });
    expect(online.pending()).toEqual([]);
  });
});
