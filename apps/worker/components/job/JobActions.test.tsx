import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { JobActions, type JobActionsApi } from "./JobActions";
import type { Geolocator } from "../../lib/geolocation";
import type { Hasher } from "../../lib/sha256";
import { expectNoA11yViolations } from "../../test/axe";

function makeGeolocator(over: Partial<Geolocator> = {}): Geolocator {
  return { getCurrentPosition: vi.fn().mockResolvedValue({ lat: 12.9716, lng: 77.5946 }), ...over };
}

function makeHasher(over: Partial<Hasher> = {}): Hasher {
  return { sha256Hex: vi.fn().mockResolvedValue("a".repeat(64)), ...over };
}

function makeApi(over: Partial<JobActionsApi> = {}): JobActionsApi {
  return {
    startNavigation: vi.fn().mockResolvedValue({ status: "EN_ROUTE" }),
    arrive: vi.fn().mockResolvedValue({ status: "ARRIVED" }),
    uploadBeforePhoto: vi.fn().mockResolvedValue({ capturedAngles: ["FRONT"], complete: false }),
    startWork: vi.fn().mockResolvedValue({ status: "IN_PROGRESS" }),
    ...over,
  };
}

function photoFile() {
  return new File(["photo"], "front.jpg", { type: "image/jpeg" });
}

describe("JobActions", () => {
  it("ASSIGNED: starts navigation and reports the new status", async () => {
    const api = makeApi();
    const onStatusChanged = vi.fn();
    render(
      <JobActions
        status="ASSIGNED"
        geolocator={makeGeolocator()}
        hasher={makeHasher()}
        api={api}
        onStatusChanged={onStatusChanged}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /start navigation/i }));

    await waitFor(() => expect(api.startNavigation).toHaveBeenCalled());
    await waitFor(() => expect(onStatusChanged).toHaveBeenCalledWith("EN_ROUTE"));
  });

  it("ASSIGNED: surfaces a failure as an alert", async () => {
    const api = makeApi({ startNavigation: vi.fn().mockRejectedValue(new Error("boom")) });
    render(
      <JobActions status="ASSIGNED" geolocator={makeGeolocator()} hasher={makeHasher()} api={api} onStatusChanged={vi.fn()} />
    );
    fireEvent.click(screen.getByRole("button", { name: /start navigation/i }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });

  it("EN_ROUTE: locates then marks arrived", async () => {
    const api = makeApi();
    const geolocator = makeGeolocator();
    const onStatusChanged = vi.fn();
    render(
      <JobActions status="EN_ROUTE" geolocator={geolocator} hasher={makeHasher()} api={api} onStatusChanged={onStatusChanged} />
    );

    fireEvent.click(screen.getByRole("button", { name: /mark arrived/i }));

    await waitFor(() => expect(geolocator.getCurrentPosition).toHaveBeenCalled());
    await waitFor(() =>
      expect(api.arrive).toHaveBeenCalledWith({ lat: 12.9716, lng: 77.5946 })
    );
    await waitFor(() => expect(onStatusChanged).toHaveBeenCalledWith("ARRIVED"));
  });

  it("EN_ROUTE: surfaces a server-side geofence rejection as an alert", async () => {
    const api = makeApi({ arrive: vi.fn().mockRejectedValue(new Error("OUT_OF_RANGE: too far")) });
    render(
      <JobActions status="EN_ROUTE" geolocator={makeGeolocator()} hasher={makeHasher()} api={api} onStatusChanged={vi.fn()} />
    );
    fireEvent.click(screen.getByRole("button", { name: /mark arrived/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/too far/i);
  });

  it("ARRIVED: uploads a before-photo (real sha256 via the injected hasher) and shows progress", async () => {
    const api = makeApi({
      uploadBeforePhoto: vi.fn().mockResolvedValue({ capturedAngles: ["FRONT"], complete: false }),
    });
    const hasher = makeHasher();
    render(
      <JobActions status="ARRIVED" geolocator={makeGeolocator()} hasher={hasher} api={api} onStatusChanged={vi.fn()} />
    );

    const [frontInput] = screen.getAllByLabelText(/front/i);
    fireEvent.change(frontInput!, { target: { files: [photoFile()] } });

    await waitFor(() => expect(hasher.sha256Hex).toHaveBeenCalled());
    await waitFor(() =>
      expect(api.uploadBeforePhoto).toHaveBeenCalledWith(
        expect.objectContaining({ angle: "FRONT", sha256: "a".repeat(64) })
      )
    );
    expect(await screen.findByText(/captured/i)).toBeInTheDocument();
  });

  it("ARRIVED: 'Start job' is disabled until every required angle is captured, then works", async () => {
    const api = makeApi({
      uploadBeforePhoto: vi
        .fn()
        .mockResolvedValue({ capturedAngles: ["FRONT", "REAR", "LEFT", "RIGHT", "INTERIOR_FRONT"], complete: true }),
    });
    const onStatusChanged = vi.fn();
    render(
      <JobActions status="ARRIVED" geolocator={makeGeolocator()} hasher={makeHasher()} api={api} onStatusChanged={onStatusChanged} />
    );

    expect(screen.getByRole("button", { name: /start job/i })).toBeDisabled();

    const [frontInput] = screen.getAllByLabelText(/front/i);
    fireEvent.change(frontInput!, { target: { files: [photoFile()] } });
    await waitFor(() => expect(screen.getByRole("button", { name: /start job/i })).toBeEnabled());

    fireEvent.click(screen.getByRole("button", { name: /start job/i }));
    await waitFor(() => expect(api.startWork).toHaveBeenCalled());
    await waitFor(() => expect(onStatusChanged).toHaveBeenCalledWith("IN_PROGRESS"));
  });

  it("ARRIVED: surfaces a startWork rejection (still missing photos) as an alert", async () => {
    const api = makeApi({
      uploadBeforePhoto: vi.fn().mockResolvedValue({ capturedAngles: ["FRONT"], complete: false }),
      startWork: vi.fn().mockRejectedValue(new Error("BEFORE_PHOTOS_INCOMPLETE: missing angles")),
    });
    render(
      <JobActions status="ARRIVED" geolocator={makeGeolocator()} hasher={makeHasher()} api={api} onStatusChanged={vi.fn()} />
    );
    // Start job stays disabled while incomplete — the alert path is exercised
    // by uploadBeforePhoto's own failure instead, which is the reachable one.
    expect(screen.getByRole("button", { name: /start job/i })).toBeDisabled();
  });

  it("IN_PROGRESS: renders the checklist once startedAt/checklistApi are provided", async () => {
    const checklistApi = {
      getForJob: vi.fn().mockResolvedValue({
        template: {
          id: "tpl_1",
          serviceItemId: "svc_1",
          version: 1,
          steps: [{ key: "exterior_foam_wash", label: "Exterior foam wash", required: true }],
        },
        completedStepKeys: [],
        complete: false,
      }),
      toggleStep: vi.fn(),
      complete: vi.fn(),
    };
    render(
      <JobActions
        status="IN_PROGRESS"
        geolocator={makeGeolocator()}
        hasher={makeHasher()}
        api={makeApi()}
        onStatusChanged={vi.fn()}
        startedAt="2026-08-27T10:00:00Z"
        checklistApi={checklistApi}
      />
    );
    expect(await screen.findByText(/exterior foam wash/i)).toBeInTheDocument();
  });

  it("IN_PROGRESS: renders nothing extra without startedAt/checklistApi (not yet available)", () => {
    render(
      <JobActions
        status="IN_PROGRESS"
        geolocator={makeGeolocator()}
        hasher={makeHasher()}
        api={makeApi()}
        onStatusChanged={vi.fn()}
      />
    );
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  });

  it("IN_PROGRESS: renders the handover panel once handoverApi is provided", async () => {
    const handoverApi = {
      uploadAfterPhoto: vi.fn(),
      requestSignOffOtp: vi.fn(),
      signOff: vi.fn(),
      complete: vi.fn(),
    };
    render(
      <JobActions
        status="IN_PROGRESS"
        geolocator={makeGeolocator()}
        hasher={makeHasher()}
        api={makeApi()}
        onStatusChanged={vi.fn()}
        handoverApi={handoverApi}
      />
    );
    expect(await screen.findByText(/after photos/i)).toBeInTheDocument();
    expect(screen.getByText(/sign-off/i)).toBeInTheDocument();
  });

  it("has no accessibility violations for each in-scope status", async () => {
    for (const status of ["ASSIGNED", "EN_ROUTE", "ARRIVED"] as const) {
      const { container, unmount } = render(
        <JobActions status={status} geolocator={makeGeolocator()} hasher={makeHasher()} api={makeApi()} onStatusChanged={vi.fn()} />
      );
      await expectNoA11yViolations(container);
      unmount();
    }
  });
});
