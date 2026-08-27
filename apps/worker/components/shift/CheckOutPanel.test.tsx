import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { CheckOutPanel } from "./CheckOutPanel";
import type { Geolocator } from "../../lib/geolocation";
import { expectNoA11yViolations } from "../../test/axe";

function makeGeolocator(over: Partial<Geolocator> = {}): Geolocator {
  return {
    getCurrentPosition: vi.fn().mockResolvedValue({ lat: 12.9716, lng: 77.5946 }),
    ...over,
  };
}

describe("CheckOutPanel", () => {
  it("locates then submits the geo to onSubmit", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<CheckOutPanel geolocator={makeGeolocator()} onSubmit={onSubmit} />);

    fireEvent.click(screen.getByRole("button", { name: /check out/i }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ lat: 12.9716, lng: 77.5946 }));
    expect(await screen.findByRole("status")).toHaveTextContent(/next shift/i);
  });

  it("surfaces a location failure as an alert without submitting", async () => {
    const onSubmit = vi.fn();
    const geolocator = makeGeolocator({
      getCurrentPosition: vi.fn().mockRejectedValue(new Error("Could not get your location.")),
    });
    render(<CheckOutPanel geolocator={geolocator} onSubmit={onSubmit} />);

    fireEvent.click(screen.getByRole("button", { name: /check out/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/could not get your location/i);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("surfaces a server rejection (e.g. out of range) as an alert and allows retry", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error("OUT_OF_RANGE: too far from the hub"));
    render(<CheckOutPanel geolocator={makeGeolocator()} onSubmit={onSubmit} />);

    fireEvent.click(screen.getByRole("button", { name: /check out/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/too far/i);
    expect(screen.getByRole("button", { name: /check out/i })).toBeEnabled();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<CheckOutPanel geolocator={makeGeolocator()} onSubmit={vi.fn()} />);
    await expectNoA11yViolations(container);
  });
});
