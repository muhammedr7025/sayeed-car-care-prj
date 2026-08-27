import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { SlotPicker, type BookableSlot } from "./SlotPicker";
import { expectNoA11yViolations } from "../../test/axe";

const slot = (over: Partial<BookableSlot> = {}): BookableSlot => ({
  startsAt: "2026-09-01T09:00:00+05:30",
  endsAt: "2026-09-01T10:00:00+05:30",
  peakSlot: false,
  surchargeApplies: false,
  ...over,
});

const slots: BookableSlot[] = [
  slot({ startsAt: "2026-09-01T09:00:00+05:30" }),
  slot({ startsAt: "2026-09-01T13:30:00+05:30" }),
  slot({ startsAt: "2026-09-01T17:30:00+05:30", peakSlot: true, surchargeApplies: true }),
];

describe("SlotPicker", () => {
  it("shows an empty-state message with no slots", () => {
    render(<SlotPicker slots={[]} onSelect={vi.fn()} />);
    expect(screen.getByText(/no slots available/i)).toBeInTheDocument();
  });

  it("renders each slot as a 12-hour local time", () => {
    render(<SlotPicker slots={slots} onSelect={vi.fn()} />);
    expect(screen.getByRole("button", { name: /9:00 AM/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /1:30 PM/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /5:30 PM/ })).toBeInTheDocument();
  });

  it("labels a peak slot", () => {
    render(<SlotPicker slots={slots} onSelect={vi.fn()} />);
    expect(screen.getByRole("button", { name: /5:30 PM Peak/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^9:00 AM$/ })).toBeInTheDocument();
  });

  it("calls onSelect with the slot's startsAt", () => {
    const onSelect = vi.fn();
    render(<SlotPicker slots={slots} onSelect={onSelect} />);
    fireEvent.click(screen.getByRole("button", { name: /1:30 PM/ }));
    expect(onSelect).toHaveBeenCalledWith("2026-09-01T13:30:00+05:30");
  });

  it("marks the selected slot with aria-pressed", () => {
    render(
      <SlotPicker slots={slots} selected="2026-09-01T13:30:00+05:30" onSelect={vi.fn()} />
    );
    expect(screen.getByRole("button", { name: /1:30 PM/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /9:00 AM/ })).toHaveAttribute("aria-pressed", "false");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<SlotPicker slots={slots} onSelect={vi.fn()} />);
    await expectNoA11yViolations(container);
  });
});
