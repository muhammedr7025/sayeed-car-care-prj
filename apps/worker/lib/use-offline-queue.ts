"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  createOfflineQueue,
  browserQueueStorage,
  type OfflineQueue,
  type QueuedAction,
} from "./offline-queue";

export type QueueSenders = Record<string, (payload: unknown) => Promise<unknown>>;

export interface UseOfflineQueue {
  /** Run `live` now; if it fails while the device is offline, persist the
   *  action (keyed by `id`) and resolve with `optimistic` so the UI advances.
   *  Replays automatically on reconnect. */
  runOrQueue<T>(input: { id: string; path: string; payload: unknown; optimistic: T }, live: () => Promise<T>): Promise<T>;
  pendingCount: number;
  /** Force a flush now (e.g. a "Sync now" button). */
  flushNow(): Promise<void>;
}

const isOffline = () => typeof navigator !== "undefined" && !navigator.onLine;

/**
 * JOB-6 — binds the persisted offline queue to a set of tRPC senders and
 * flushes it whenever the browser fires `online`. `senders` is keyed by the
 * same `path` passed to `runOrQueue`.
 */
export function useOfflineQueue(senders: QueueSenders): UseOfflineQueue {
  const sendersRef = useRef(senders);
  sendersRef.current = senders;

  const [pendingCount, setPendingCount] = useState(0);

  const queue: OfflineQueue = useMemo(
    () =>
      createOfflineQueue({
        storage: browserQueueStorage(),
        isOffline,
        send: async (action: QueuedAction) => {
          const sender = sendersRef.current[action.path];
          if (!sender) throw new Error(`no sender registered for ${action.path}`);
          await sender(action.payload);
        },
      }),
    [],
  );

  const refreshCount = () => setPendingCount(queue.pending().length);

  useEffect(() => {
    refreshCount();
    const onOnline = () => {
      void queue.flush().then(refreshCount);
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [queue]);

  return {
    async runOrQueue({ id, path, payload, optimistic }, live) {
      try {
        return await live();
      } catch (err) {
        if (isOffline()) {
          await queue.enqueue({ id, path, payload });
          refreshCount();
          return optimistic;
        }
        throw err;
      }
    },
    pendingCount,
    async flushNow() {
      await queue.flush();
      refreshCount();
    },
  };
}
