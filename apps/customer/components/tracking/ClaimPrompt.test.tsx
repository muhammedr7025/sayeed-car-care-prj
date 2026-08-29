import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ClaimPrompt } from "./ClaimPrompt";
import { expectNoA11yViolations } from "../../test/axe";

describe("ClaimPrompt", () => {
  it("submits the description", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<ClaimPrompt claim={null} onSubmit={onSubmit} />);

    fireEvent.change(screen.getByLabelText(/what happened/i), { target: { value: "Scratch on the bumper" } });
    fireEvent.click(screen.getByRole("button", { name: /report an issue/i }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ description: "Scratch on the bumper" }));
  });

  it("disables submit until a description is entered", () => {
    render(<ClaimPrompt claim={null} onSubmit={vi.fn()} />);
    expect(screen.getByRole("button", { name: /report an issue/i })).toBeDisabled();
  });

  it("surfaces a submit failure as an alert", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error("boom"));
    render(<ClaimPrompt claim={null} onSubmit={onSubmit} />);
    fireEvent.change(screen.getByLabelText(/what happened/i), { target: { value: "x" } });
    fireEvent.click(screen.getByRole("button", { name: /report an issue/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/boom/i);
  });

  it("shows the claim's status instead of the form once one exists", () => {
    render(<ClaimPrompt claim={{ status: "UNDER_REVIEW" }} onSubmit={vi.fn()} />);
    expect(screen.getByRole("status")).toHaveTextContent(/under review/i);
    expect(screen.queryByRole("button", { name: /report an issue/i })).not.toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<ClaimPrompt claim={null} onSubmit={vi.fn()} />);
    await expectNoA11yViolations(container);
  });
});
