import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import Page from "../app/page";

describe("Manager Portal home", () => {
  it("renders the manager portal heading", () => {
    render(<Page />);
    expect(screen.getByRole("heading", { name: /manager portal/i })).toBeInTheDocument();
  });
});
