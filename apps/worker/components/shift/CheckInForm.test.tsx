import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { CheckInForm, type CheckInFormProps } from "./CheckInForm";
import type { Geolocator } from "../../lib/geolocation";
import type { Hasher } from "../../lib/sha256";
import { expectNoA11yViolations } from "../../test/axe";

function makeGeolocator(over: Partial<Geolocator> = {}): Geolocator {
  return {
    getCurrentPosition: vi.fn().mockResolvedValue({ lat: 12.9716, lng: 77.5946 }),
    ...over,
  };
}

function makeHasher(over: Partial<Hasher> = {}): Hasher {
  return { sha256Hex: vi.fn().mockResolvedValue("a".repeat(64)), ...over };
}

function selfieFile() {
  return new File(["selfie"], "selfie.jpg", { type: "image/jpeg" });
}

const renderForm = (props: Partial<CheckInFormProps> = {}) =>
  render(<CheckInForm geolocator={makeGeolocator()} hasher={makeHasher()} onSubmit={vi.fn()} {...props} />);

describe("CheckInForm", () => {
  it("keeps submit disabled until hub, location, and selfie are all set", async () => {
    renderForm();
    const submit = screen.getByRole("button", { name: /^check in$/i });
    expect(submit).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/hub/i), { target: { value: "hub_1" } });
    expect(submit).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: /get my location/i }));
    await waitFor(() => expect(submit).toBeDisabled()); // still no selfie

    fireEvent.change(screen.getByLabelText(/selfie/i), { target: { files: [selfieFile()] } });
    await waitFor(() => expect(submit).toBeEnabled());
  });

  it("submits the hub, captured geo, and a selfie storage key", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderForm({ onSubmit });

    fireEvent.change(screen.getByLabelText(/hub/i), { target: { value: "hub_1" } });
    fireEvent.click(screen.getByRole("button", { name: /get my location/i }));
    await waitFor(() => expect(screen.getByLabelText(/selfie/i)).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText(/selfie/i), { target: { files: [selfieFile()] } });
    await waitFor(() => expect(screen.getByRole("button", { name: /^check in$/i })).toBeEnabled());

    fireEvent.click(screen.getByRole("button", { name: /^check in$/i }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        hubId: "hub_1",
        geo: { lat: 12.9716, lng: 77.5946 },
        selfieFile: expect.any(File),
        selfieSha256: "a".repeat(64),
      })
    );
    expect(await screen.findByRole("status")).toHaveTextContent(/great shift/i);
  });

  it("surfaces a geofence rejection as an alert without losing the captured selfie", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error("OUT_OF_RANGE: too far from the hub"));
    renderForm({ onSubmit });

    fireEvent.change(screen.getByLabelText(/hub/i), { target: { value: "hub_1" } });
    fireEvent.click(screen.getByRole("button", { name: /get my location/i }));
    await waitFor(() => expect(screen.getByLabelText(/selfie/i)).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText(/selfie/i), { target: { files: [selfieFile()] } });
    await waitFor(() => expect(screen.getByRole("button", { name: /^check in$/i })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: /^check in$/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/too far/i);
    expect(screen.getByRole("button", { name: /^check in$/i })).toBeEnabled();
  });

  it("surfaces a location failure as an alert", async () => {
    const geolocator = makeGeolocator({
      getCurrentPosition: vi.fn().mockRejectedValue(new Error("Could not get your location.")),
    });
    renderForm({ geolocator });
    fireEvent.click(screen.getByRole("button", { name: /get my location/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not get your location/i);
  });

  it("has no accessibility violations", async () => {
    const { container } = renderForm();
    await expectNoA11yViolations(container);
  });
});
