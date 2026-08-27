import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Button } from "./button";
import { expectNoA11yViolations } from "../test/axe";

describe("Button", () => {
  it("renders its children as an accessible button", () => {
    render(<Button>Book a wash</Button>);
    expect(screen.getByRole("button", { name: "Book a wash" })).toBeInTheDocument();
  });

  it("defaults to the primary variant", () => {
    render(<Button>Pay now</Button>);
    expect(screen.getByRole("button")).toHaveAttribute("data-variant", "primary");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<Button>Book a wash</Button>);
    await expectNoA11yViolations(container);
  });
});
