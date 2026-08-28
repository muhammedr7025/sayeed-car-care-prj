import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { TipPrompt } from "./TipPrompt";
import { expectNoA11yViolations } from "../../test/axe";

const presets = [380_00, 570_00, 760_00];
const props = { presets, maxPaise: 200_000, onSubmit: vi.fn().mockResolvedValue(undefined) };

const addButton = () => screen.getByRole("button", { name: /add .*tip/i });
const skipButton = () => screen.getByRole("button", { name: /no tip/i });

describe("TipPrompt", () => {
  it("renders a button per preset amount", () => {
    render(<TipPrompt {...props} onSubmit={vi.fn()} />);
    expect(screen.getByRole("button", { name: "₹380" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "₹570" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "₹760" })).toBeInTheDocument();
  });

  it("keeps Add disabled until an amount is chosen", () => {
    render(<TipPrompt {...props} onSubmit={vi.fn()} />);
    expect(addButton()).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "₹570" }));
    expect(addButton()).toBeEnabled();
  });

  it("submits the selected preset in paise", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<TipPrompt {...props} onSubmit={onSubmit} />);
    fireEvent.click(screen.getByRole("button", { name: "₹760" }));
    fireEvent.click(addButton());
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(760_00));
    expect(await screen.findByRole("status")).toHaveTextContent(/thank you/i);
  });

  it("submits a custom rupee amount converted to paise", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<TipPrompt {...props} onSubmit={onSubmit} />);
    fireEvent.change(screen.getByLabelText(/custom amount/i), { target: { value: "300" } });
    fireEvent.click(addButton());
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(300_00));
  });

  it("blocks a custom amount over the cap", () => {
    render(<TipPrompt {...props} onSubmit={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/custom amount/i), { target: { value: "5000" } });
    expect(screen.getByRole("alert")).toHaveTextContent(/₹2,000/);
    expect(addButton()).toBeDisabled();
  });

  it("submits zero when the customer declines", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<TipPrompt {...props} onSubmit={onSubmit} />);
    fireEvent.click(skipButton());
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(0));
    expect(await screen.findByRole("status")).toHaveTextContent(/thanks for choosing us/i);
  });

  it("shows a server error and keeps the form", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error("this booking has already been tipped"));
    render(<TipPrompt {...props} onSubmit={onSubmit} />);
    fireEvent.click(screen.getByRole("button", { name: "₹380" }));
    fireEvent.click(addButton());
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/already been tipped/i));
    expect(addButton()).toBeInTheDocument();
  });

  it("has no a11y violations", async () => {
    const { container } = render(<TipPrompt {...props} onSubmit={vi.fn()} />);
    await expectNoA11yViolations(container);
  });
});
