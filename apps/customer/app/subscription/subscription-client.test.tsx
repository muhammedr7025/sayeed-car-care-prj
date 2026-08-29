import { describe, it, expect } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { createTRPCClient, TRPCClientError, type TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import type { AppRouter } from "@sayyed/api";
import { Providers } from "../../lib/providers";
import { SubscriptionClient } from "./subscription-client";
import { expectNoA11yViolations } from "../../test/axe";

function mockLink(responder: (path: string, input: unknown) => unknown): TRPCLink<AppRouter> {
  return () =>
    ({ op }) =>
      observable((observer) => {
        Promise.resolve()
          .then(() => responder(op.path, op.input))
          .then(
            (data) => {
              observer.next({ result: { type: "data", data } });
              observer.complete();
            },
            (err: unknown) => {
              observer.error(TRPCClientError.from(err instanceof Error ? err : new Error(String(err))));
            }
          );
        return () => {};
      });
}

function renderSubscription(responder: (path: string, input: unknown) => unknown) {
  const client = createTRPCClient<AppRouter>({ links: [mockLink(responder)] });
  return render(
    <Providers client={client}>
      <SubscriptionClient />
    </Providers>
  );
}

const plan = {
  id: "plan_1",
  name: "Monthly Shine",
  cadence: "MONTHLY",
  includedCredits: 4,
  pricePaise: 500_00,
  active: true,
  createdAt: "2026-08-01T00:00:00Z",
};

const activeSub = {
  id: "sub_1",
  customerId: "u1",
  planId: "plan_1",
  status: "ACTIVE",
  currentPeriodEnd: "2026-10-01T00:00:00Z",
  creditsRemaining: 3,
  pausedAt: null,
  createdAt: "2026-08-01T00:00:00Z",
};

describe("SubscriptionClient", () => {
  it("lists available plans and subscribes to one", async () => {
    let subscribed: unknown = null;
    renderSubscription((path) => {
      if (path === "subscription.plans") return [plan];
      if (path === "subscription.mine") return subscribed;
      if (path === "subscription.subscribe") {
        subscribed = { ...activeSub };
        return activeSub;
      }
      throw new Error(`unexpected path: ${path}`);
    });

    expect(await screen.findByText(/monthly shine/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^subscribe$/i }));

    expect(await screen.findByText(/3.*credits? remaining/i)).toBeInTheDocument();
  });

  it("shows the active subscription with pause and cancel actions", async () => {
    renderSubscription((path) => {
      if (path === "subscription.plans") return [plan];
      if (path === "subscription.mine") return activeSub;
      throw new Error(`unexpected path: ${path}`);
    });

    expect(await screen.findByText(/monthly shine/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^pause$/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^cancel$/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^resume$/i })).not.toBeInTheDocument();
  });

  it("pauses the subscription", async () => {
    let current: Omit<typeof activeSub, "status" | "pausedAt"> & { status: string; pausedAt: string | null } = {
      ...activeSub,
    };
    renderSubscription((path, input) => {
      if (path === "subscription.plans") return [plan];
      if (path === "subscription.mine") return current;
      if (path === "subscription.pause") {
        expect(input).toEqual({ subscriptionId: "sub_1" });
        current = { ...current, status: "PAUSED", pausedAt: "2026-08-28T00:00:00Z" };
        return current;
      }
      throw new Error(`unexpected path: ${path}`);
    });

    fireEvent.click(await screen.findByRole("button", { name: /^pause$/i }));
    expect(await screen.findByRole("button", { name: /^resume$/i })).toBeInTheDocument();
  });

  it("resumes a paused subscription", async () => {
    let current: Omit<typeof activeSub, "status" | "pausedAt"> & { status: string; pausedAt: string | null } = {
      ...activeSub,
      status: "PAUSED",
      pausedAt: "2026-08-28T00:00:00Z",
    };
    renderSubscription((path, input) => {
      if (path === "subscription.plans") return [plan];
      if (path === "subscription.mine") return current;
      if (path === "subscription.resume") {
        expect(input).toEqual({ subscriptionId: "sub_1" });
        current = { ...current, status: "ACTIVE", pausedAt: null };
        return current;
      }
      throw new Error(`unexpected path: ${path}`);
    });

    fireEvent.click(await screen.findByRole("button", { name: /^resume$/i }));
    await waitFor(async () => expect(await screen.findByRole("button", { name: /^pause$/i })).toBeInTheDocument());
  });

  it("cancels the subscription", async () => {
    let current: typeof activeSub | null = { ...activeSub };
    renderSubscription((path, input) => {
      if (path === "subscription.plans") return [plan];
      if (path === "subscription.mine") return current;
      if (path === "subscription.cancel") {
        expect(input).toEqual({ subscriptionId: "sub_1" });
        current = null;
        return { ...activeSub, status: "CANCELLED" };
      }
      throw new Error(`unexpected path: ${path}`);
    });

    fireEvent.click(await screen.findByRole("button", { name: /^cancel$/i }));
    expect(await screen.findByRole("button", { name: /^subscribe$/i })).toBeInTheDocument();
  });

  it("surfaces a subscribe failure as an alert", async () => {
    renderSubscription((path) => {
      if (path === "subscription.plans") return [plan];
      if (path === "subscription.mine") return null;
      if (path === "subscription.subscribe") throw new Error("subscription payments not configured");
      throw new Error(`unexpected path: ${path}`);
    });

    fireEvent.click(await screen.findByRole("button", { name: /^subscribe$/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/not configured/i);
  });

  it("has no accessibility violations", async () => {
    const { container } = renderSubscription((path) => {
      if (path === "subscription.plans") return [plan];
      if (path === "subscription.mine") return activeSub;
      throw new Error(`unexpected path: ${path}`);
    });
    await screen.findByText(/monthly shine/i);
    await expectNoA11yViolations(container);
  });
});
