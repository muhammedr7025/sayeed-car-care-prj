import { describe, it, expect } from "vitest";
import { createTRPCClient, type TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import type { AppRouter } from "@sayyed/api";
import { phoneGuardLink, guardWorkerPayload, createWorkerApiClient } from "./worker";
import { RawPhoneLeakError } from "./masking";

/** Terminating link that returns canned data for any operation (no network). */
function mockLink(data: unknown): TRPCLink<AppRouter> {
  return () => () =>
    observable((observer) => {
      observer.next({ result: { type: "data", data } });
      observer.complete();
    });
}

describe("guardWorkerPayload", () => {
  it("returns a clean payload unchanged", () => {
    const clean = {
      customer: { displayName: "Priya S.", maskedPhone: "•••• •• 4821", callProxyToken: "ct_1" },
    };
    expect(guardWorkerPayload(clean)).toBe(clean);
  });

  it("throws RawPhoneLeakError on a raw phone field", () => {
    expect(() => guardWorkerPayload({ customer: { phone: "+91 98861 24821" } })).toThrow(
      RawPhoneLeakError
    );
  });
});

describe("phoneGuardLink in the client link chain (non-negotiable #5)", () => {
  it("lets a clean response through", async () => {
    const client = createTRPCClient<AppRouter>({
      links: [phoneGuardLink(), mockLink({ ok: true, ts: "2026-01-01T00:00:00Z" })],
    });
    await expect(client.health.ping.query()).resolves.toMatchObject({ ok: true });
  });

  it("rejects any response that contains a raw customer phone", async () => {
    const client = createTRPCClient<AppRouter>({
      links: [phoneGuardLink(), mockLink({ customer: { phone: "+919886124821" } })],
    });
    await expect(client.health.ping.query()).rejects.toThrow(/phone/i);
  });
});

describe("createWorkerApiClient", () => {
  it("exposes callViaProxy(token) and nothing that returns a phone number", () => {
    const client = createWorkerApiClient({ url: "http://localhost/api/trpc" });
    expect(typeof client.callViaProxy).toBe("function");
    expect(Object.keys(client).sort()).toEqual(["callViaProxy", "trpc"]);
  });
});
