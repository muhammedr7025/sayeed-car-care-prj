import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { createTRPCClient, TRPCClientError, type TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import type { AppRouter } from "@sayyed/api";
import { Providers } from "../../lib/providers";
import { ReferClient } from "./refer-client";
import { expectNoA11yViolations } from "../../test/axe";

/** Terminating link that resolves each procedure via `responder`, no network. */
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

function renderRefer(responder: (path: string, input: unknown) => unknown) {
  const client = createTRPCClient<AppRouter>({ links: [mockLink(responder)] });
  return render(
    <Providers client={client}>
      <ReferClient />
    </Providers>
  );
}

describe("ReferClient", () => {
  it("shows a loading state then the referral code", async () => {
    renderRefer((path) => {
      if (path === "referral.myCode") return { code: "SCC-ABCD1234" };
      if (path === "referral.myRedemptions") return [];
      throw new Error(`unexpected path: ${path}`);
    });

    expect(screen.getByRole("status")).toHaveTextContent(/loading/i);
    expect(await screen.findByText("SCC-ABCD1234")).toBeInTheDocument();
  });

  it("shows an empty state when nobody has redeemed the code yet", async () => {
    renderRefer((path) => {
      if (path === "referral.myCode") return { code: "SCC-ABCD1234" };
      if (path === "referral.myRedemptions") return [];
      throw new Error(`unexpected path: ${path}`);
    });

    expect(await screen.findByText(/no redemptions yet/i)).toBeInTheDocument();
  });

  it("lists successful redemptions with the credit earned on each", async () => {
    renderRefer((path) => {
      if (path === "referral.myCode") return { code: "SCC-ABCD1234" };
      if (path === "referral.myRedemptions") {
        return [
          {
            id: "rr_1",
            codeId: "rc_1",
            referrerCustomerId: "u1",
            referredCustomerId: "u2",
            referrerCreditPaise: 200_00,
            referredCreditPaise: 200_00,
            createdAt: "2026-08-15T00:00:00Z",
          },
        ];
      }
      throw new Error(`unexpected path: ${path}`);
    });

    expect(await screen.findByText(/₹\s?200/)).toBeInTheDocument();
    expect(screen.queryByText(/no redemptions yet/i)).not.toBeInTheDocument();
  });

  it("surfaces a load failure as an alert", async () => {
    renderRefer((path) => {
      if (path === "referral.myCode") throw new Error("boom");
      if (path === "referral.myRedemptions") return [];
      throw new Error(`unexpected path: ${path}`);
    });

    expect(await screen.findByRole("alert")).toHaveTextContent(/could not load/i);
  });

  it("has no accessibility violations", async () => {
    const { container } = renderRefer((path) => {
      if (path === "referral.myCode") return { code: "SCC-ABCD1234" };
      if (path === "referral.myRedemptions") return [];
      throw new Error(`unexpected path: ${path}`);
    });
    await screen.findByText("SCC-ABCD1234");
    await expectNoA11yViolations(container);
  });
});
