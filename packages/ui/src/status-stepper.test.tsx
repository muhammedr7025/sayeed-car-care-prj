import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { StatusStepper } from "./status-stepper";
import { expectNoA11yViolations } from "../test/axe";

describe("StatusStepper", () => {
  it("renders every job status in order", () => {
    render(<StatusStepper current="ARRIVED" />);
    const items = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(items).toEqual([
      "Assigned",
      "En route",
      "Arrived",
      "In progress",
      "Additional work",
      "Completed",
    ]);
  });

  it("marks the current step and completes the earlier ones", () => {
    render(<StatusStepper current="ARRIVED" />);
    const current = screen.getByText("Arrived");
    expect(current).toHaveAttribute("aria-current", "step");
    expect(current).toHaveClass("is-current");
    expect(screen.getByText("En route")).toHaveClass("is-complete");
    expect(screen.getByText("In progress")).not.toHaveClass("is-complete");
  });

  it("keeps Arrived before In progress (the before-photo gate sits between them)", () => {
    render(<StatusStepper current="IN_PROGRESS" />);
    const items = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(items.indexOf("Arrived")).toBeLessThan(items.indexOf("In progress"));
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<StatusStepper current="ARRIVED" />);
    await expectNoA11yViolations(container);
  });
});
