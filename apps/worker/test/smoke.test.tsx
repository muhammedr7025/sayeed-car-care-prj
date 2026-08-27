import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import Page from "../app/page";

describe("Worker Portal home", () => {
  it("renders the detailer app heading", () => {
    render(<Page />);
    expect(screen.getByRole("heading", { name: /detailer app/i })).toBeInTheDocument();
  });
});
