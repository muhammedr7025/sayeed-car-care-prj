import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { OtpSignIn, type OtpSignInApi } from "./OtpSignIn";
import { expectNoA11yViolations } from "../../test/axe";

function makeApi(over: Partial<OtpSignInApi> = {}): OtpSignInApi {
  return {
    requestOtp: vi.fn(async () => ({ challengeId: "ch_1" })),
    verifyOtp: vi.fn(async () => ({ phone: "+919886100000", verified: true as const })),
    ...over,
  };
}

const phoneInput = () => screen.getByLabelText(/mobile number/i);
const codeInput = () => screen.getByLabelText(/verification code/i);
const requestCode = () => {
  fireEvent.change(phoneInput(), { target: { value: "9886100000" } });
  fireEvent.click(screen.getByRole("button", { name: /send code/i }));
};

describe("Worker OtpSignIn", () => {
  it("starts on the phone step", () => {
    render(<OtpSignIn api={makeApi()} onVerified={vi.fn()} />);
    expect(phoneInput()).toBeInTheDocument();
    expect(screen.queryByLabelText(/verification code/i)).toBeNull();
  });

  it("advances to the code step after requesting an OTP", async () => {
    const api = makeApi();
    render(<OtpSignIn api={api} onVerified={vi.fn()} />);
    requestCode();
    await waitFor(() => expect(codeInput()).toBeInTheDocument());
    expect(api.requestOtp).toHaveBeenCalledWith("+919886100000");
    expect(screen.getByText(/•••• •• 0000/)).toBeInTheDocument();
  });

  it("verifies the code and reports the full result (incl. verifiedToken)", async () => {
    const api = makeApi({
      verifyOtp: vi.fn(async () => ({ phone: "+919886100000", verified: true as const, verifiedToken: "vt_1" })),
    });
    const onVerified = vi.fn();
    render(<OtpSignIn api={api} onVerified={onVerified} />);
    requestCode();
    await waitFor(() => expect(codeInput()).toBeInTheDocument());
    fireEvent.change(codeInput(), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: /^verify$/i }));
    await waitFor(() =>
      expect(api.verifyOtp).toHaveBeenCalledWith({ challengeId: "ch_1", code: "123456" })
    );
    expect(onVerified).toHaveBeenCalledWith({
      phone: "+919886100000",
      verified: true,
      verifiedToken: "vt_1",
    });
  });

  it("stays on the phone step and shows the error when the request fails", async () => {
    const api = makeApi({ requestOtp: vi.fn().mockRejectedValue(new Error("TOO_MANY_REQUESTS: slow down")) });
    render(<OtpSignIn api={api} onVerified={vi.fn()} />);
    requestCode();
    expect(await screen.findByRole("alert")).toHaveTextContent(/slow down/i);
    expect(screen.queryByLabelText(/verification code/i)).toBeNull();
  });

  it("stays on the code step when verification fails", async () => {
    const api = makeApi({ verifyOtp: vi.fn().mockRejectedValue(new Error("INVALID_CODE: wrong code")) });
    const onVerified = vi.fn();
    render(<OtpSignIn api={api} onVerified={onVerified} />);
    requestCode();
    await waitFor(() => expect(codeInput()).toBeInTheDocument());
    fireEvent.change(codeInput(), { target: { value: "000000" } });
    fireEvent.click(screen.getByRole("button", { name: /^verify$/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/wrong code/i);
    expect(onVerified).not.toHaveBeenCalled();
    expect(codeInput()).toBeInTheDocument();
  });

  it("re-requests a code on resend, for the same phone", async () => {
    const api = makeApi();
    render(<OtpSignIn api={api} onVerified={vi.fn()} />);
    requestCode();
    await waitFor(() => expect(codeInput()).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /resend code/i }));
    await waitFor(() => expect(api.requestOtp).toHaveBeenCalledTimes(2));
    expect(api.requestOtp).toHaveBeenLastCalledWith("+919886100000");
  });

  it("has no accessibility violations on either step", async () => {
    const { container } = render(<OtpSignIn api={makeApi()} onVerified={vi.fn()} />);
    await expectNoA11yViolations(container);
    requestCode();
    await waitFor(() => expect(codeInput()).toBeInTheDocument());
    await expectNoA11yViolations(container);
  });
});
