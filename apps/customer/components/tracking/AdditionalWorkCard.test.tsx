import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import type { AdditionalWorkRequest } from "@sayyed/types";
import { AdditionalWorkCard } from "./AdditionalWorkCard";
import { expectNoA11yViolations } from "../../test/axe";

const req = (over: Partial<AdditionalWorkRequest> = {}): AdditionalWorkRequest => ({
  id: "awr_1",
  jobId: "job_1",
  customDescription: "Deep scratch on the rear door",
  quotedPricePaise: 250_000,
  photoIds: ["p1", "p2"],
  status: "PENDING",
  requiresManagerApproval: false,
  expiresAt: new Date(Date.now() + 20 * 60_000).toISOString(),
  ...over,
});

describe("AdditionalWorkCard", () => {
  it("shows the description, price and photo count before any action", () => {
    render(<AdditionalWorkCard request={req()} onRespond={vi.fn()} />);
    expect(screen.getByText(/deep scratch on the rear door/i)).toBeInTheDocument();
    expect(screen.getByText(/2 photo\(s\) attached/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /approve ₹2,500/i })).toBeInTheDocument();
  });

  it("approves via onRespond", async () => {
    const onRespond = vi.fn().mockResolvedValue(undefined);
    render(<AdditionalWorkCard request={req()} onRespond={onRespond} />);
    fireEvent.click(screen.getByRole("button", { name: /approve ₹2,500/i }));
    await waitFor(() => expect(onRespond).toHaveBeenCalledWith({ requestId: "awr_1", approve: true }));
  });

  it("declines via onRespond", async () => {
    const onRespond = vi.fn().mockResolvedValue(undefined);
    render(<AdditionalWorkCard request={req()} onRespond={onRespond} />);
    fireEvent.click(screen.getByRole("button", { name: /^decline$/i }));
    await waitFor(() => expect(onRespond).toHaveBeenCalledWith({ requestId: "awr_1", approve: false }));
  });

  it("disables approve while a manager still needs to confirm an over-threshold quote", () => {
    render(<AdditionalWorkCard request={req({ requiresManagerApproval: true })} onRespond={vi.fn()} />);
    expect(screen.getByRole("button", { name: /approve/i })).toBeDisabled();
    expect(screen.getByText(/waiting for our team/i)).toBeInTheDocument();
  });

  it("shows the timeout state and no buttons for an expired request", () => {
    render(
      <AdditionalWorkCard request={req({ expiresAt: new Date(Date.now() - 60_000).toISOString() })} onRespond={vi.fn()} />
    );
    expect(screen.getByText(/expired and was automatically declined/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /approve/i })).not.toBeInTheDocument();
  });

  it("shows the resolved state for an already-approved request", () => {
    render(<AdditionalWorkCard request={req({ status: "APPROVED" })} onRespond={vi.fn()} />);
    expect(screen.getByText(/doing the extra work/i)).toBeInTheDocument();
  });

  it("surfaces a response failure as an alert", async () => {
    const onRespond = vi.fn().mockRejectedValue(new Error("EXPIRED: this request has auto-declined"));
    render(<AdditionalWorkCard request={req()} onRespond={onRespond} />);
    fireEvent.click(screen.getByRole("button", { name: /approve/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/auto-declined/i);
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<AdditionalWorkCard request={req()} onRespond={vi.fn()} />);
    await expectNoA11yViolations(container);
  });
});
