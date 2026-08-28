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
  return { ...actual, signIn: vi.fn().mockResolvedValue({ ok: true, error: null }) };
});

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
              observer.error(
                TRPCClientError.from(err instanceof Error ? err : new Error(String(err)))
              );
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

describe("SignInPage", () => {
  it("starts on the phone step", () => {
    renderSignIn(() => ({}));
    expect(screen.getByLabelText(/mobile number/i)).toBeInTheDocument();
  });

  it("requests a code, verifies it, and navigates home on success", async () => {
    renderSignIn((path) => {
      if (path === "auth.requestOtp") return { challengeId: "ch_1", expiresAtMs: 1 };
      if (path === "auth.verifyOtp") return { phone: "+919886100000", verified: true };
      throw new Error(`unexpected path: ${path}`);
    });

    fireEvent.change(screen.getByLabelText(/mobile number/i), { target: { value: "9886100000" } });
    fireEvent.click(screen.getByRole("button", { name: /send code/i }));

    await screen.findByLabelText(/verification code/i);
    fireEvent.change(screen.getByLabelText(/verification code/i), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: /^verify$/i }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/"));
  });

  it("signs the session in with the verifiedToken before navigating home (AUTH-3)", async () => {
    renderSignIn((path) => {
      if (path === "auth.requestOtp") return { challengeId: "ch_1", expiresAtMs: 1 };
      if (path === "auth.verifyOtp") {
        return { phone: "+919886100000", verified: true, verifiedToken: "vt_abc123" };
      }
      throw new Error(`unexpected path: ${path}`);
    });

    fireEvent.change(screen.getByLabelText(/mobile number/i), { target: { value: "9886100000" } });
    fireEvent.click(screen.getByRole("button", { name: /send code/i }));
    await screen.findByLabelText(/verification code/i);
    fireEvent.change(screen.getByLabelText(/verification code/i), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: /^verify$/i }));

    await waitFor(() =>
      expect(signIn).toHaveBeenCalledWith("verified-phone", { verifiedToken: "vt_abc123", redirect: false })
    );
    expect(push).toHaveBeenCalledWith("/");
  });

  it("surfaces a TOO_MANY_REQUESTS-style failure as an alert and stays on the phone step", async () => {
    renderSignIn(() => {
      throw new Error("TOO_MANY_REQUESTS: slow down");
    });

    fireEvent.change(screen.getByLabelText(/mobile number/i), { target: { value: "9886100000" } });
    fireEvent.click(screen.getByRole("button", { name: /send code/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/slow down/i);
    expect(screen.queryByLabelText(/verification code/i)).toBeNull();
    expect(push).not.toHaveBeenCalled();
  });

  it("offers a Google sign-in button (AUTH-4)", () => {
    renderSignIn(() => ({}));
    fireEvent.click(screen.getByRole("button", { name: /continue with google/i }));
    expect(signIn).toHaveBeenCalledWith("google", { redirectTo: "/" });
  });
});
