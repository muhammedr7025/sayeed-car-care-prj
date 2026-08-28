"use client";

/**
 * Offline action queue (JOB-6). When a job-execution mutation fails because
 * the device is offline, it's persisted and retried automatically on
 * reconnect. Every queued action must be safe to replay: the server-side
 * writes it wraps are all idempotent — photo uploads dedupe on
 * `(jobId, sha256)`, status transitions are guarded by the job state
 * machine, so a double-send is a no-op, not a corruption.
 *
 * Storage and the network call are injected so the queue is unit-testable
 * with no browser, no service worker, and no real backend.
 */

export interface QueuedAction {
  /** Stable id — a re-enqueue of the same logical action replaces, never duplicates. */
  id: string;
  /** tRPC-ish path, e.g. "job.arrive" — for logging/telemetry only. */
  path: string;
  /** Opaque payload the runner knows how to send. */
  payload: unknown;
  enqueuedAt: string;
  attempts: number;
}

export interface QueueStorage {
  read(): QueuedAction[];
  write(actions: QueuedAction[]): void;
}

/** localStorage-backed storage; degrades to in-memory if it's unavailable. */
export function browserQueueStorage(key = "scc.worker.offline-queue"): QueueStorage {
  let memory: QueuedAction[] = [];
  return {
    read() {
      try {
        const raw = window.localStorage.getItem(key);
        return raw ? (JSON.parse(raw) as QueuedAction[]) : memory;
      } catch {
        return memory;
      }
    },
    write(actions) {
      memory = actions;
      try {
        window.localStorage.setItem(key, JSON.stringify(actions));
      } catch {
        /* private mode / disabled — memory copy still holds */
      }
    },
  };
}

export interface OfflineQueueOptions {
  storage: QueueStorage;
  /** Sends one action to the server. Rejects on failure (network or otherwise). */
  send: (action: QueuedAction) => Promise<void>;
  /** How the caller detects offline — defaults to `!navigator.onLine`. */
  isOffline?: () => boolean;
  maxAttempts?: number;
}

export interface OfflineQueue {
  /** Try to send now; if offline (or the send throws while offline), queue it. */
  enqueue(input: { id: string; path: string; payload: unknown }): Promise<{ queued: boolean }>;
  /** Replay everything pending, oldest first. Stops at the first still-failing
   *  action so ordering is preserved; returns how many drained. */
  flush(): Promise<{ sent: number; remaining: number }>;
  pending(): QueuedAction[];
}

export function createOfflineQueue(opts: OfflineQueueOptions): OfflineQueue {
  const isOffline = opts.isOffline ?? (() => typeof navigator !== "undefined" && !navigator.onLine);
  const maxAttempts = opts.maxAttempts ?? 8;

  function load(): QueuedAction[] {
    return opts.storage.read();
  }
  function save(actions: QueuedAction[]): void {
    opts.storage.write(actions);
  }
  function upsert(action: QueuedAction): void {
    const actions = load().filter((a) => a.id !== action.id);
    actions.push(action);
    save(actions);
  }

  return {
    async enqueue({ id, path, payload }) {
      const action: QueuedAction = { id, path, payload, enqueuedAt: new Date().toISOString(), attempts: 0 };
      if (isOffline()) {
        upsert(action);
        return { queued: true };
      }
      try {
        await opts.send(action);
        return { queued: false };
      } catch (err) {
        if (isOffline()) {
          upsert({ ...action, attempts: 1 });
          return { queued: true };
        }
        throw err;
      }
    },

    async flush() {
      let sent = 0;
      // Re-read each iteration so a concurrent enqueue is picked up.
      for (;;) {
        const actions = load().sort((a, b) => a.enqueuedAt.localeCompare(b.enqueuedAt));
        const next = actions[0];
        if (!next) break;
        try {
          await opts.send(next);
          save(load().filter((a) => a.id !== next.id));
          sent += 1;
        } catch {
          const bumped = { ...next, attempts: next.attempts + 1 };
          if (bumped.attempts >= maxAttempts) {
            // Give up on a poison action so the rest of the queue can drain.
            save(load().filter((a) => a.id !== next.id));
            continue;
          }
          save(load().map((a) => (a.id === next.id ? bumped : a)));
          break;
        }
      }
      return { sent, remaining: load().length };
    },

    pending() {
      return load();
    },
  };
}
