import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { createTRPCClient, TRPCClientError, type TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import { signIn } from "next-auth/react";
import type { AppRouter } from "@sayyed/api";
import { Providers } from "../../lib/providers";
import SignInPage from "./page";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

vi.mock("next-auth/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next-auth/react")>();
  return { ...actual, signIn: vi.fn() };
});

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

function renderSignIn(responder: (path: string, input: unknown) => unknown) {
  const client = createTRPCClient<AppRouter>({ links: [mockLink(responder)] });
  return render(
    <Providers client={client}>
      <SignInPage />
    </Providers>
  );
}

beforeEach(() => {
  push.mockClear();
  vi.mocked(signIn).mockClear();
});

describe("Manager SignInPage", () => {
  it("signs in and navigates home when the phone is a provisioned manager", async () => {
    vi.mocked(signIn).mockResolvedValue({ ok: true, error: undefined, code: undefined, status: 200, url: null });
    renderSignIn((path) => {
      if (path === "auth.requestOtp") return { challengeId: "ch_1", expiresAtMs: 1 };
      if (path === "auth.verifyOtp") return { phone: "+919886100000", verified: true, verifiedToken: "vt_1" };
      throw new Error(`unexpected path: ${path}`);
    });

    fireEvent.change(screen.getByLabelText(/mobile number/i), { target: { value: "9886100000" } });
    fireEvent.click(screen.getByRole("button", { name: /send code/i }));
    await screen.findByLabelText(/verification code/i);
    fireEvent.change(screen.getByLabelText(/verification code/i), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: /^verify$/i }));

    await waitFor(() =>
      expect(signIn).toHaveBeenCalledWith("verified-phone", { verifiedToken: "vt_1", redirect: false })
    );
    await waitFor(() => expect(push).toHaveBeenCalledWith("/"));
  });

  it("shows a 'not registered' message when the phone has no provisioned manager account", async () => {
    vi.mocked(signIn).mockResolvedValue({
      ok: false,
      error: "CredentialsSignin",
      code: "credentials",
      status: 401,
      url: null,
    });
    renderSignIn((path) => {
      if (path === "auth.requestOtp") return { challengeId: "ch_1", expiresAtMs: 1 };
      if (path === "auth.verifyOtp") return { phone: "+919886100000", verified: true, verifiedToken: "vt_1" };
      throw new Error(`unexpected path: ${path}`);
    });

    fireEvent.change(screen.getByLabelText(/mobile number/i), { target: { value: "9886100000" } });
    fireEvent.click(screen.getByRole("button", { name: /send code/i }));
    await screen.findByLabelText(/verification code/i);
    fireEvent.change(screen.getByLabelText(/verification code/i), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: /^verify$/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/isn't registered/i);
    expect(push).not.toHaveBeenCalled();
  });
});
