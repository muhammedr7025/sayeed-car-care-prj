import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { NpsPrompt } from "./NpsPrompt";
import { expectNoA11yViolations } from "../../test/axe";

describe("NpsPrompt", () => {
  it("submits the chosen score", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<NpsPrompt onSubmit={onSubmit} />);

    fireEvent.click(screen.getByRole("radio", { name: "9" }));
    fireEvent.click(screen.getByRole("button", { name: /submit/i }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ score: 9 }));
    expect(await screen.findByRole("status")).toHaveTextContent(/thanks/i);
  });

  it("includes an optional comment", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<NpsPrompt onSubmit={onSubmit} />);

    fireEvent.click(screen.getByRole("radio", { name: "3" }));
    fireEvent.change(screen.getByLabelText(/anything else/i), { target: { value: "Great service" } });
    fireEvent.click(screen.getByRole("button", { name: /submit/i }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ score: 3, comment: "Great service" }));
  });

  it("disables submit until a score is chosen", () => {
    render(<NpsPrompt onSubmit={vi.fn()} />);
    expect(screen.getByRole("button", { name: /submit/i })).toBeDisabled();
  });

  it("surfaces a submit failure as an alert", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error("boom"));
    render(<NpsPrompt onSubmit={onSubmit} />);
    fireEvent.click(screen.getByRole("radio", { name: "0" }));
    fireEvent.click(screen.getByRole("button", { name: /submit/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/boom/i);
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<NpsPrompt onSubmit={vi.fn()} />);
    await expectNoA11yViolations(container);
  });
});
