import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import type { Society } from "@sayyed/types";
import { assertNoRawCustomerPhone } from "@sayyed/types";
import { AddressForm, type AddressFormApi } from "./AddressForm";
import { expectNoA11yViolations } from "../../test/axe";

const suggestion = { id: "place_1", description: "Prestige Lakeside Habitat, Whitefield" };
const geocoded = {
  line: "Prestige Lakeside Habitat, Whitefield",
  pincode: "560066",
  geo: { lat: 12.97, lng: 77.75 },
  zoneHint: "z1",
};

const society: Society = {
  id: "soc_1",
  name: "Prestige Lakeside Habitat",
  zoneId: "z1",
  line: "Prestige Lakeside Habitat, Whitefield",
  pincode: "560066",
  geo: { lat: 12.97, lng: 77.75 },
  gateContactName: "Security Desk",
  gateContactProxyToken: "ct_gate_1",
  accessProtocol: "Show OTP at the main gate",
  createdAt: "2026-08-01T00:00:00Z",
};

function makeApi(over: Partial<AddressFormApi> = {}): AddressFormApi {
  return {
    searchPlaces: vi.fn().mockResolvedValue([suggestion]),
    geocodePlace: vi.fn().mockResolvedValue(geocoded),
    listSocieties: vi.fn().mockResolvedValue([society]),
    createAddress: vi.fn().mockResolvedValue({ serviceable: true }),
    ...over,
  };
}

async function searchAndSelect(api: AddressFormApi) {
  render(<AddressForm api={api} />);
  fireEvent.change(screen.getByLabelText(/search for your address/i), { target: { value: "prestige" } });
  fireEvent.click(screen.getByRole("button", { name: /^search$/i }));
  fireEvent.click(await screen.findByRole("button", { name: suggestion.description }));
  await screen.findByRole("img", { name: /pinned location/i });
}

describe("AddressForm", () => {
  it("searches places and pins the selected suggestion", async () => {
    const api = makeApi();
    await searchAndSelect(api);
    expect(api.searchPlaces).toHaveBeenCalledWith("prestige");
    expect(api.geocodePlace).toHaveBeenCalledWith(suggestion.id);
    expect(screen.getByText(geocoded.pincode)).toBeInTheDocument();
  });

  it("offers a society selector when the geocoded place has a zone hint", async () => {
    const api = makeApi();
    await searchAndSelect(api);
    expect(api.listSocieties).toHaveBeenCalledWith("z1");
    expect(screen.getByLabelText(/partnered societies/i)).toBeInTheDocument();
  });

  it("skips the society selector when there is no zone hint or no societies", async () => {
    const api = makeApi({
      geocodePlace: vi.fn().mockResolvedValue({ ...geocoded, zoneHint: undefined }),
    });
    await searchAndSelect(api);
    expect(api.listSocieties).not.toHaveBeenCalled();
    expect(screen.queryByLabelText(/partnered societies/i)).not.toBeInTheDocument();
  });

  it("selecting a society reveals tower/flat/parking fields and read-only gate info", async () => {
    const api = makeApi();
    await searchAndSelect(api);
    fireEvent.change(screen.getByLabelText(/partnered societies/i), { target: { value: society.id } });

    expect(screen.getByLabelText(/tower \/ block/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/flat \/ unit/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/parking slot/i)).toBeInTheDocument();
    expect(screen.getByText(/show otp at the main gate/i)).toBeInTheDocument();
    expect(screen.getByText(/security desk/i)).toBeInTheDocument();
  });

  it("preselects the society when geocodePlace resolved directly to one (society-search path, LOC-3)", async () => {
    const api = makeApi({
      geocodePlace: vi.fn().mockResolvedValue({ ...geocoded, societyId: society.id }),
    });
    await searchAndSelect(api);
    await screen.findByLabelText(/partnered societies/i);
    expect(screen.getByLabelText(/partnered societies/i)).toHaveValue(society.id);
    // Already revealed without a second, redundant selection.
    expect(screen.getByLabelText(/tower \/ block/i)).toBeInTheDocument();
  });

  it("passes tower/flat/parking and societyId through to createAddress", async () => {
    const api = makeApi();
    await searchAndSelect(api);
    fireEvent.change(screen.getByLabelText(/partnered societies/i), { target: { value: society.id } });
    fireEvent.change(screen.getByLabelText(/tower \/ block/i), { target: { value: "Tower 4" } });
    fireEvent.change(screen.getByLabelText(/flat \/ unit/i), { target: { value: "402" } });
    fireEvent.click(screen.getByRole("button", { name: /save address/i }));

    await waitFor(() =>
      expect(api.createAddress).toHaveBeenCalledWith({
        line: geocoded.line,
        pincode: geocoded.pincode,
        geo: geocoded.geo,
        societyId: society.id,
        towerOrBlock: "Tower 4",
        flatOrUnit: "402",
      })
    );
  });

  it("shows a success message on the serviceable path", async () => {
    const api = makeApi({ createAddress: vi.fn().mockResolvedValue({ serviceable: true }) });
    await searchAndSelect(api);
    fireEvent.click(screen.getByRole("button", { name: /save address/i }));
    expect(await screen.findByRole("status")).toHaveTextContent(/live in your area/i);
  });

  it("shows a waitlist CTA on the unserviceable path", async () => {
    const api = makeApi({ createAddress: vi.fn().mockResolvedValue({ serviceable: false }) });
    await searchAndSelect(api);
    fireEvent.click(screen.getByRole("button", { name: /save address/i }));
    expect(await screen.findByRole("status")).toHaveTextContent(/waitlist/i);
  });

  it("surfaces a rejection as an alert without losing the pinned place", async () => {
    const api = makeApi({ createAddress: vi.fn().mockRejectedValue(new Error("Could not save this address")) });
    await searchAndSelect(api);
    fireEvent.click(screen.getByRole("button", { name: /save address/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not save/i);
    expect(screen.getByRole("button", { name: /save address/i })).toBeInTheDocument();
  });

  it("never renders a raw customer phone even if a society record carried one (non-negotiable #5)", async () => {
    // Simulates a future bug — e.g. a society gains a raw contact-phone field
    // upstream without going through the proxy-token design. The component
    // only ever reads `accessProtocol`/`gateContactName`, so this stays clean.
    const leakySociety = { ...society, gateContactPhone: "+919886124821" } as unknown as Society;
    const api = makeApi({ listSocieties: vi.fn().mockResolvedValue([leakySociety]) });

    render(<AddressForm api={api} />);
    fireEvent.change(screen.getByLabelText(/search for your address/i), { target: { value: "prestige" } });
    fireEvent.click(screen.getByRole("button", { name: /^search$/i }));
    fireEvent.click(await screen.findByRole("button", { name: suggestion.description }));
    fireEvent.change(await screen.findByLabelText(/partnered societies/i), { target: { value: society.id } });

    expect(document.body.textContent).not.toContain("+919886124821");
    expect(() => assertNoRawCustomerPhone(document.body.textContent)).not.toThrow();
  });

  it("has no accessibility violations at each step", async () => {
    const api = makeApi();
    const { container } = render(<AddressForm api={api} />);
    await expectNoA11yViolations(container);

    fireEvent.change(screen.getByLabelText(/search for your address/i), { target: { value: "prestige" } });
    fireEvent.click(screen.getByRole("button", { name: /^search$/i }));
    fireEvent.click(await screen.findByRole("button", { name: suggestion.description }));
    await screen.findByRole("img", { name: /pinned location/i });
    await expectNoA11yViolations(container);
  });
});
