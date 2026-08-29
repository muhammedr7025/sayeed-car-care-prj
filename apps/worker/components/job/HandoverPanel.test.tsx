import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { HandoverPanel, type HandoverApi } from "./HandoverPanel";
import type { Hasher } from "../../lib/sha256";
import { expectNoA11yViolations } from "../../test/axe";

function makeHasher(over: Partial<Hasher> = {}): Hasher {
  return { sha256Hex: vi.fn().mockResolvedValue("a".repeat(64)), ...over };
}

function makeApi(over: Partial<HandoverApi> = {}): HandoverApi {
  return {
    uploadAfterPhoto: vi.fn().mockResolvedValue({ capturedAngles: ["FRONT"], complete: false }),
    requestSignOffOtp: vi.fn().mockResolvedValue({ challengeId: "ch_1" }),
    signOff: vi.fn().mockResolvedValue({ signedOffAt: "2026-08-27T05:10:00Z" }),
    complete: vi.fn().mockResolvedValue({ status: "COMPLETED" }),
    ...over,
  };
}

function photoFile(name = "after-front.jpg") {
  return new File(["photo"], name, { type: "image/jpeg" });
}

const ALL_ANGLES = ["FRONT", "REAR", "LEFT", "RIGHT", "INTERIOR_FRONT"] as const;

/** With a mock that reports every angle captured on the first upload (as
 *  used below), one change event is enough to flip `photosComplete`. */
async function completeAllAfterPhotos(api: HandoverApi) {
  fireEvent.change(screen.getByLabelText(/^FRONT$/i), { target: { files: [photoFile()] } });
  await waitFor(() => expect(api.uploadAfterPhoto).toHaveBeenCalled());
}

describe("HandoverPanel", () => {
  it("uploads an after-photo via the injected hasher and shows progress", async () => {
    const api = makeApi();
    const hasher = makeHasher();
    render(<HandoverPanel hasher={hasher} api={api} onCompleted={vi.fn()} />);

    fireEvent.change(screen.getByLabelText(/^FRONT$/i), { target: { files: [photoFile()] } });

    await waitFor(() => expect(hasher.sha256Hex).toHaveBeenCalled());
    await waitFor(() =>
      expect(api.uploadAfterPhoto).toHaveBeenCalledWith(expect.objectContaining({ angle: "FRONT", sha256: "a".repeat(64) }))
    );
    expect(await screen.findByText(/captured/i)).toBeInTheDocument();
  });

  it("'Complete job' stays disabled until after-photos are complete and sign-off is recorded", async () => {
    const api = makeApi({
      uploadAfterPhoto: vi.fn().mockResolvedValue({ capturedAngles: [...ALL_ANGLES], complete: true }),
    });
    render(<HandoverPanel hasher={makeHasher()} api={api} onCompleted={vi.fn()} />);

    expect(screen.getByRole("button", { name: /^complete job$/i })).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/^FRONT$/i), { target: { files: [photoFile()] } });
    await waitFor(() => expect(api.uploadAfterPhoto).toHaveBeenCalled());
    // photos complete, but not yet signed off
    expect(screen.getByRole("button", { name: /^complete job$/i })).toBeDisabled();
  });

  it("signature path: uploading a signature file hashes it and records sign-off", async () => {
    const api = makeApi();
    const hasher = makeHasher();
    render(<HandoverPanel hasher={hasher} api={api} onCompleted={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: /customer signs/i }));
    const signatureInput = await screen.findByLabelText(/upload signature/i);
    fireEvent.change(signatureInput, { target: { files: [photoFile("sig.png")] } });

    await waitFor(() => expect(hasher.sha256Hex).toHaveBeenCalled());
    await waitFor(() =>
      expect(api.signOff).toHaveBeenCalledWith(
        expect.objectContaining({ method: "SIGNATURE", file: expect.any(File), sha256: "a".repeat(64) })
      )
    );
    expect(await screen.findByText(/signed off/i)).toBeInTheDocument();
  });

  it("OTP path: requests a code, then verifies it to record sign-off", async () => {
    const api = makeApi();
    render(<HandoverPanel hasher={makeHasher()} api={api} onCompleted={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: /customer absent/i }));
    fireEvent.click(screen.getByRole("button", { name: /send code/i }));
    await waitFor(() => expect(api.requestSignOffOtp).toHaveBeenCalled());

    const codeInput = await screen.findByLabelText(/verification code/i);
    fireEvent.change(codeInput, { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: /^verify$/i }));

    await waitFor(() =>
      expect(api.signOff).toHaveBeenCalledWith({ method: "OTP", challengeId: "ch_1", code: "123456" })
    );
    expect(await screen.findByText(/signed off/i)).toBeInTheDocument();
  });

  it("completes the job once both after-photos and sign-off are done", async () => {
    const api = makeApi({
      uploadAfterPhoto: vi.fn().mockResolvedValue({ capturedAngles: [...ALL_ANGLES], complete: true }),
    });
    const onCompleted = vi.fn();
    render(<HandoverPanel hasher={makeHasher()} api={api} onCompleted={onCompleted} />);

    await completeAllAfterPhotos(api);
    fireEvent.click(screen.getByRole("button", { name: /customer signs/i }));
    fireEvent.change(await screen.findByLabelText(/upload signature/i), { target: { files: [photoFile("sig.png")] } });
    await screen.findByText(/signed off/i);

    const completeButton = screen.getByRole("button", { name: /^complete job$/i });
    expect(completeButton).toBeEnabled();
    fireEvent.click(completeButton);

    await waitFor(() => expect(api.complete).toHaveBeenCalled());
    await waitFor(() => expect(onCompleted).toHaveBeenCalledWith("COMPLETED"));
  });

  it("surfaces a server-side rejection of 'complete' as an alert", async () => {
    const api = makeApi({
      uploadAfterPhoto: vi.fn().mockResolvedValue({ capturedAngles: [...ALL_ANGLES], complete: true }),
      complete: vi.fn().mockRejectedValue(new Error("NOT_SIGNED_OFF")),
    });
    render(<HandoverPanel hasher={makeHasher()} api={api} onCompleted={vi.fn()} />);

    await completeAllAfterPhotos(api);
    fireEvent.click(screen.getByRole("button", { name: /customer signs/i }));
    fireEvent.change(await screen.findByLabelText(/upload signature/i), { target: { files: [photoFile("sig.png")] } });
    await screen.findByText(/signed off/i);

    fireEvent.click(screen.getByRole("button", { name: /^complete job$/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not complete the job/i);
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<HandoverPanel hasher={makeHasher()} api={makeApi()} onCompleted={vi.fn()} />);
    await expectNoA11yViolations(container);
  });
});
