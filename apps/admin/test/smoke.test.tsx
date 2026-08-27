import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import Page from "../app/page";

describe("Admin Portal home", () => {
  it("renders the admin portal heading", () => {
    render(<Page />);
    expect(screen.getByRole("heading", { name: /admin portal/i })).toBeInTheDocument();
  });
});
