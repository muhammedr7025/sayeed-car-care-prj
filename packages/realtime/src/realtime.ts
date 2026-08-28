/**
 * Real-time position/status fan-out (GPS-1, PRD §8.6 full version). The real
 * adapter is Pusher or Ably (`INF2-1`) — a hosted pub/sub service, so a
 * server `publish` and a browser `subscribe` go through entirely different
 * SDKs/auth flows there. This port only commits to the `publish` half, which
 * is all the server ever does; `createInMemoryRealtimeChannel`'s extra
 * `subscribe` is a same-process test double standing in for "a browser is
 * listening," not part of the production contract.
 */
export interface RealtimeChannel {
  publish(channel: string, event: string, payload: unknown): Promise<void> | void;
}

export type RealtimeListener = (event: string, payload: unknown) => void;

export interface InMemoryRealtimeChannel extends RealtimeChannel {
  /** Returns an unsubscribe function. */
  subscribe(channel: string, listener: RealtimeListener): () => void;
}

export function createInMemoryRealtimeChannel(): InMemoryRealtimeChannel {
  const listenersByChannel = new Map<string, Set<RealtimeListener>>();

  return {
    subscribe(channel, listener) {
      const listeners = listenersByChannel.get(channel) ?? new Set();
      listeners.add(listener);
      listenersByChannel.set(channel, listeners);
      return () => {
        listeners.delete(listener);
      };
    },
    publish(channel, event, payload) {
      for (const listener of listenersByChannel.get(channel) ?? []) {
        listener(event, payload);
      }
    },
  };
}
