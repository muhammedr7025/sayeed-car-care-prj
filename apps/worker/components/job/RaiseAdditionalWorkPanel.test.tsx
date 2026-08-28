import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { RaiseAdditionalWorkPanel, type RaiseAdditionalWorkApi } from "./RaiseAdditionalWorkPanel";
import { expectNoA11yViolations } from "../../test/axe";

const ceramicSpot = {
  id: "up_1",
  name: "Ceramic spot treatment",
  description: "",
  minPricePaise: 50_000,
  maxPricePaise: 150_000,
  active: true,
  createdAt: "2026-08-01T00:00:00Z",
};

function makeApi(over: Partial<RaiseAdditionalWorkApi> = {}): RaiseAdditionalWorkApi {
  return {
    upsellCatalog: vi.fn().mockResolvedValue([ceramicSpot]),
    raise: vi.fn().mockResolvedValue({ requiresManagerApproval: false }),
    ...over,
  };
}

describe("RaiseAdditionalWorkPanel", () => {
  it("lists the upsell catalog with its price band", async () => {
    render(<RaiseAdditionalWorkPanel api={makeApi()} />);
    expect(await screen.findByText(/ceramic spot treatment \(₹500–₹1,500\)/i)).toBeInTheDocument();
  });

  it("submits an in-band upsell quote and confirms it went straight to the customer", async () => {
    const api = makeApi();
    render(<RaiseAdditionalWorkPanel api={api} />);
    await screen.findByText(/ceramic spot treatment/i);
    fireEvent.change(screen.getByLabelText(/what are you offering/i), { target: { value: "up_1" } });
    fireEvent.change(screen.getByLabelText(/quoted price/i), { target: { value: "100000" } });
    fireEvent.click(screen.getByRole("button", { name: /send to customer/i }));
    await waitFor(() => expect(api.raise).toHaveBeenCalledWith({ upsellItemId: "up_1", quotedPricePaise: 100_000 }));
    expect(await screen.findByRole("status")).toHaveTextContent(/sent to the customer/i);
  });

  it("shows the pending-approval message when the quote needs a manager", async () => {
    const api = makeApi({ raise: vi.fn().mockResolvedValue({ requiresManagerApproval: true }) });
    render(<RaiseAdditionalWorkPanel api={api} />);
    await screen.findByText(/ceramic spot treatment/i);
    fireEvent.change(screen.getByLabelText(/what are you offering/i), { target: { value: "up_1" } });
    fireEvent.change(screen.getByLabelText(/quoted price/i), { target: { value: "500000" } });
    fireEvent.click(screen.getByRole("button", { name: /send to customer/i }));
    expect(await screen.findByRole("status")).toHaveTextContent(/waiting for a manager/i);
  });

  it("submits a custom description when no catalog item is chosen", async () => {
    const api = makeApi();
    render(<RaiseAdditionalWorkPanel api={api} />);
    await screen.findByText(/ceramic spot treatment/i);
    fireEvent.change(screen.getByLabelText(/describe the extra work/i), { target: { value: "Deep scratch respray" } });
    fireEvent.change(screen.getByLabelText(/quoted price/i), { target: { value: "50000" } });
    fireEvent.click(screen.getByRole("button", { name: /send to customer/i }));
    await waitFor(() =>
      expect(api.raise).toHaveBeenCalledWith({ customDescription: "Deep scratch respray", quotedPricePaise: 50_000 }),
    );
  });

  it("keeps Send disabled without a price or a chosen item/description", async () => {
    render(<RaiseAdditionalWorkPanel api={makeApi()} />);
    await screen.findByText(/ceramic spot treatment/i);
    expect(screen.getByRole("button", { name: /send to customer/i })).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/quoted price/i), { target: { value: "50000" } });
    expect(screen.getByRole("button", { name: /send to customer/i })).toBeDisabled();
  });

  it("surfaces a raise error", async () => {
    const api = makeApi({ raise: vi.fn().mockRejectedValue(new Error("boom")) });
    render(<RaiseAdditionalWorkPanel api={api} />);
    await screen.findByText(/ceramic spot treatment/i);
    fireEvent.change(screen.getByLabelText(/describe the extra work/i), { target: { value: "x" } });
    fireEvent.change(screen.getByLabelText(/quoted price/i), { target: { value: "1000" } });
    fireEvent.click(screen.getByRole("button", { name: /send to customer/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not send this request/i);
  });

  it("has no a11y violations", async () => {
    const { container } = render(<RaiseAdditionalWorkPanel api={makeApi()} />);
    await screen.findByText(/ceramic spot treatment/i);
    await expectNoA11yViolations(container);
  });
});
