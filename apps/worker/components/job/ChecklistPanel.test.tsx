import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ChecklistPanel, type ChecklistApi } from "./ChecklistPanel";
import { expectNoA11yViolations } from "../../test/axe";

const template = {
  id: "tpl_1",
  serviceItemId: "svc_premium_wash",
  version: 1,
  steps: [
    { key: "exterior_foam_wash", label: "Exterior foam wash", required: true },
    { key: "interior_vacuum", label: "Interior vacuum", required: true },
    { key: "tyre_dressing", label: "Tyre dressing", required: false },
  ],
};

function makeApi(over: Partial<ChecklistApi> = {}): ChecklistApi {
  return {
    getForJob: vi.fn().mockResolvedValue({ template, completedStepKeys: [], complete: false }),
    toggleStep: vi.fn().mockResolvedValue({ completedStepKeys: ["exterior_foam_wash"], complete: false }),
    complete: vi.fn().mockResolvedValue({ durationMinutes: 33 }),
    ...over,
  };
}

describe("ChecklistPanel", () => {
  it("loads the template and renders every step", async () => {
    render(<ChecklistPanel startedAt="2026-08-27T10:00:00Z" api={makeApi()} now={() => Date.parse("2026-08-27T10:00:00Z")} />);
    expect(await screen.findByText(/exterior foam wash/i)).toBeInTheDocument();
    expect(screen.getByText(/interior vacuum/i)).toBeInTheDocument();
    expect(screen.getByText(/tyre dressing/i)).toBeInTheDocument();
  });

  it("marks the optional step distinctly from required ones", async () => {
    render(<ChecklistPanel startedAt="2026-08-27T10:00:00Z" api={makeApi()} now={() => Date.parse("2026-08-27T10:00:00Z")} />);
    expect(await screen.findByText(/tyre dressing.*optional/i)).toBeInTheDocument();
    expect(screen.getByText("Exterior foam wash")).toBeInTheDocument();
  });

  it("ticks the elapsed timer every second from startedAt", async () => {
    const now = { current: Date.parse("2026-08-27T10:00:00Z") };
    render(<ChecklistPanel startedAt="2026-08-27T10:00:00Z" api={makeApi()} now={() => now.current} />);
    await screen.findByText(/exterior foam wash/i);
    expect(screen.getByText(/0:00/)).toBeInTheDocument();

    // Real interval (1s) — bump the injected clock and wait for it to tick.
    now.current = Date.parse("2026-08-27T10:00:05Z");
    await waitFor(() => expect(screen.getByText(/0:0[1-5]/)).toBeInTheDocument(), { timeout: 2000 });
  }, 3000);

  it("toggles a step on and reflects the checked state", async () => {
    const api = makeApi();
    render(<ChecklistPanel startedAt="2026-08-27T10:00:00Z" api={api} now={() => Date.parse("2026-08-27T10:00:00Z")} />);
    const checkbox = await screen.findByLabelText(/exterior foam wash/i);

    fireEvent.click(checkbox);

    await waitFor(() =>
      expect(api.toggleStep).toHaveBeenCalledWith({ stepKey: "exterior_foam_wash", completed: true })
    );
    await waitFor(() => expect(checkbox).toBeChecked());
  });

  it("'Mark checklist complete' is disabled until every required step is checked", async () => {
    const api = makeApi({
      getForJob: vi.fn().mockResolvedValue({
        template,
        completedStepKeys: ["exterior_foam_wash"],
        complete: false,
      }),
    });
    render(<ChecklistPanel startedAt="2026-08-27T10:00:00Z" api={api} now={() => Date.parse("2026-08-27T10:00:00Z")} />);
    expect(await screen.findByRole("button", { name: /mark checklist complete/i })).toBeDisabled();
  });

  it("completing the checklist stops the timer and shows the persisted duration", async () => {
    const api = makeApi({
      getForJob: vi.fn().mockResolvedValue({
        template,
        completedStepKeys: ["exterior_foam_wash", "interior_vacuum"],
        complete: true,
      }),
    });
    const onCompleted = vi.fn();
    render(
      <ChecklistPanel
        startedAt="2026-08-27T10:00:00Z"
        api={api}
        now={() => Date.parse("2026-08-27T10:00:00Z")}
        onCompleted={onCompleted}
      />
    );
    const button = await screen.findByRole("button", { name: /mark checklist complete/i });
    expect(button).toBeEnabled();

    fireEvent.click(button);

    await waitFor(() => expect(api.complete).toHaveBeenCalled());
    await waitFor(() => expect(onCompleted).toHaveBeenCalledWith(33));
    expect(await screen.findByText(/33 min/)).toBeInTheDocument();
    expect(screen.getByText(/checklist complete/i)).toBeInTheDocument();
  });

  it("surfaces a load failure as an alert", async () => {
    render(
      <ChecklistPanel
        startedAt="2026-08-27T10:00:00Z"
        api={makeApi({ getForJob: vi.fn().mockRejectedValue(new Error("boom")) })}
        now={() => Date.parse("2026-08-27T10:00:00Z")}
      />
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not load the checklist/i);
  });

  it("surfaces a server-side rejection of 'complete' as an alert (still missing steps)", async () => {
    const api = makeApi({
      getForJob: vi.fn().mockResolvedValue({
        template,
        completedStepKeys: ["exterior_foam_wash", "interior_vacuum"],
        complete: true,
      }),
      complete: vi.fn().mockRejectedValue(new Error("CHECKLIST_INCOMPLETE")),
    });
    render(<ChecklistPanel startedAt="2026-08-27T10:00:00Z" api={api} now={() => Date.parse("2026-08-27T10:00:00Z")} />);
    fireEvent.click(await screen.findByRole("button", { name: /mark checklist complete/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not complete the checklist/i);
  });

  it("has no accessibility violations once loaded", async () => {
    const { container } = render(
      <ChecklistPanel startedAt="2026-08-27T10:00:00Z" api={makeApi()} now={() => Date.parse("2026-08-27T10:00:00Z")} />
    );
    await screen.findByText(/exterior foam wash/i);
    await expectNoA11yViolations(container);
  });
});
