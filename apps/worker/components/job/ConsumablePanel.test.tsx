import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ConsumablePanel, type ConsumableApi } from "./ConsumablePanel";
import { expectNoA11yViolations } from "../../test/axe";
import type { ConsumableItem } from "@sayyed/types";

function makeApi(over: Partial<ConsumableApi> = {}): ConsumableApi {
  return {
    forJob: vi.fn().mockResolvedValue([]),
    logUsage: vi.fn().mockResolvedValue(undefined),
    ...over,
  };
}

describe("ConsumablePanel", () => {
  it("loads and lists what's already been logged", async () => {
    const api = makeApi({ forJob: vi.fn().mockResolvedValue([{ item: "WAX_ML", quantity: 150 }]) });
    render(<ConsumablePanel api={api} />);
    expect(await screen.findByText(/wax ml · 150/i)).toBeInTheDocument();
  });

  it("logs a new entry and refreshes the list", async () => {
    let entries: { item: ConsumableItem; quantity: number }[] = [];
    const api: ConsumableApi = {
      forJob: vi.fn(async () => entries),
      logUsage: vi.fn(async (args) => {
        entries = [...entries, args];
      }),
    };
    render(<ConsumablePanel api={api} />);
    await screen.findByRole("button", { name: /log usage/i });

    fireEvent.change(screen.getByLabelText(/^item$/i), { target: { value: "MICROFIBER_CLOTH" } });
    fireEvent.change(screen.getByLabelText(/quantity/i), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: /log usage/i }));

    await waitFor(() => expect(api.logUsage).toHaveBeenCalledWith({ item: "MICROFIBER_CLOTH", quantity: 4 }));
    expect(await screen.findByText(/microfiber cloth · 4/i)).toBeInTheDocument();
  });

  it("keeps Log disabled for a zero or empty quantity", async () => {
    render(<ConsumablePanel api={makeApi()} />);
    const logButton = await screen.findByRole("button", { name: /log usage/i });
    fireEvent.change(screen.getByLabelText(/quantity/i), { target: { value: "" } });
    expect(logButton).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/quantity/i), { target: { value: "0" } });
    expect(logButton).toBeDisabled();
  });

  it("surfaces a load error", async () => {
    render(<ConsumablePanel api={makeApi({ forJob: vi.fn().mockRejectedValue(new Error("boom")) })} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not load consumable usage/i);
  });

  it("surfaces a log error", async () => {
    const api = makeApi({ logUsage: vi.fn().mockRejectedValue(new Error("boom")) });
    render(<ConsumablePanel api={api} />);
    fireEvent.click(await screen.findByRole("button", { name: /log usage/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not log that usage/i);
  });

  it("has no a11y violations", async () => {
    const { container } = render(<ConsumablePanel api={makeApi()} />);
    await screen.findByRole("button", { name: /log usage/i });
    await expectNoA11yViolations(container);
  });
});
