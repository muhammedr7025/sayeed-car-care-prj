import { describe, it, expect } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { createTRPCClient, TRPCClientError, type TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import { SessionProvider } from "next-auth/react";
import type { AppRouter } from "@sayyed/api";
import { QueryClientProvider, QueryClient } from "@tanstack/react-query";
import { TRPCProvider } from "../../lib/trpc";
import { ClaimsClient } from "./claims-client";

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
            },
          );
        return () => {};
      });
}

function renderClaims(
  responder: (path: string, input: unknown) => unknown,
  zoneIds: string[] = ["zone_koramangala"],
) {
  const client = createTRPCClient<AppRouter>({ links: [mockLink(responder)] });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <SessionProvider
      session={{ user: { id: "u1", role: "manager", zoneIds, phone: "+919886100000" }, expires: "2099-01-01T00:00:00.000Z" }}
    >
      <QueryClientProvider client={queryClient}>
        <TRPCProvider trpcClient={client} queryClient={queryClient}>
          <ClaimsClient />
        </TRPCProvider>
      </QueryClientProvider>
    </SessionProvider>,
  );
}

const claim = {
  id: "claim_1",
  bookingId: "bk_1",
  jobId: "job_1",
  customerId: "u_cust",
  description: "Scratch on the rear bumper",
  status: "OPEN",
  managerId: null,
  managerRecommendsApprove: null,
  compensationPaise: null,
  resolvedByAdminId: null,
  createdAt: "2026-08-28T00:00:00Z",
};

describe("ClaimsClient", () => {
  it("tells a manager with no zone to contact an admin", () => {
    renderClaims(() => {
      throw new Error("should not be called");
    }, []);
    expect(screen.getByRole("alert")).toHaveTextContent(/isn.t assigned to a zone/i);
  });

  it("lists open claims with their description", async () => {
    renderClaims((path, input) => {
      if (path === "claim.managerQueue") {
        expect(input).toMatchObject({ zoneId: "zone_koramangala" });
        return [claim];
      }
      throw new Error(`unexpected path: ${path}`);
    });
    expect(await screen.findByText(/Claim claim_1/)).toBeInTheDocument();
    expect(screen.getByText(/Scratch on the rear bumper/)).toBeInTheDocument();
  });

  it("recommends approval and refetches", async () => {
    let recommended: unknown = null;
    renderClaims((path, input) => {
      if (path === "claim.managerQueue") return recommended ? [] : [claim];
      if (path === "claim.managerReview") {
        recommended = input;
        return { ...claim, status: "UNDER_REVIEW", managerId: "u1", managerRecommendsApprove: true };
      }
      throw new Error(`unexpected path: ${path}`);
    });
    fireEvent.click(await screen.findByRole("button", { name: /recommend approve/i }));
    await waitFor(() => expect(recommended).toEqual({ claimId: "claim_1", recommendApprove: true }));
    expect(await screen.findByText(/nothing to review/i)).toBeInTheDocument();
  });

  it("surfaces a load failure as an alert", async () => {
    renderClaims(() => {
      throw new Error("boom");
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not load the claims queue/i);
  });
});
