import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import Page from "../app/page";

describe("Customer Portal home", () => {
  it("renders the portal heading", () => {
    render(<Page />);
    expect(screen.getByRole("heading", { name: /customer portal/i })).toBeInTheDocument();
  });

  it("offers a booking call to action", () => {
    render(<Page />);
    expect(screen.getByRole("button", { name: /book a wash/i })).toBeInTheDocument();
  });
});
