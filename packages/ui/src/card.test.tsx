import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Card } from "./card";
import { expectNoA11yViolations } from "../test/axe";

describe("Card", () => {
  it("renders its children inside a token-styled card", () => {
    render(<Card>Booking summary</Card>);
    expect(screen.getByText("Booking summary")).toHaveClass("scc-card");
  });

  it("merges a caller className", () => {
    render(<Card className="mt-4">x</Card>);
    expect(screen.getByText("x")).toHaveClass("scc-card", "mt-4");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(
      <Card>
        <h2>Booking summary</h2>
        <p>Full Detailing — SUV</p>
      </Card>
    );
    await expectNoA11yViolations(container);
  });
});
