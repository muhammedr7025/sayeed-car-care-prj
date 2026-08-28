import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ReviewForm } from "./ReviewForm";
import { expectNoA11yViolations } from "../../test/axe";

describe("ReviewForm", () => {
  it("disables submit until a rating is picked, then submits rating + tags", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<ReviewForm onSubmit={onSubmit} />);

    expect(screen.getByRole("button", { name: /submit review/i })).toBeDisabled();
    fireEvent.click(screen.getByRole("radio", { name: /4 stars/i }));
    fireEvent.click(screen.getByLabelText(/punctual/i));
    fireEvent.click(screen.getByLabelText(/great finish/i));
    fireEvent.click(screen.getByRole("button", { name: /submit review/i }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({ rating: 4, tags: ["PUNCTUAL", "GREAT_FINISH"] })
    );
    expect(await screen.findByText(/thanks for the feedback/i)).toBeInTheDocument();
  });

  it("includes a trimmed comment when given", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<ReviewForm onSubmit={onSubmit} />);
    fireEvent.click(screen.getByRole("radio", { name: /5 stars/i }));
    fireEvent.change(screen.getByLabelText(/anything else/i), { target: { value: "  spotless  " } });
    fireEvent.click(screen.getByRole("button", { name: /submit review/i }));
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({ rating: 5, tags: [], comment: "spotless" })
    );
  });

  it("surfaces a submit failure as an alert", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error("CONFLICT: already reviewed"));
    render(<ReviewForm onSubmit={onSubmit} />);
    fireEvent.click(screen.getByRole("radio", { name: /3 stars/i }));
    fireEvent.click(screen.getByRole("button", { name: /submit review/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/already reviewed/i);
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<ReviewForm onSubmit={vi.fn()} />);
    await expectNoA11yViolations(container);
  });
});
