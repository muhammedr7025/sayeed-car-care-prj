import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { createTRPCClient, TRPCClientError, type TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import type { AppRouter } from "@sayyed/api";
import type { WorkerJobCard } from "@sayyed/types";
import { Providers } from "../../lib/providers";
import { JobsClient } from "./jobs-client";

vi.mock("../../lib/geolocation", () => ({
  browserGeolocator: { getCurrentPosition: vi.fn().mockResolvedValue({ lat: 12.9716, lng: 77.5946 }) },
}));

vi.mock("../../lib/sha256", () => ({
  browserHasher: { sha256Hex: vi.fn().mockResolvedValue("a".repeat(64)) },
}));

const card: WorkerJobCard = {
  jobId: "job_1",
  status: "ASSIGNED",
  customer: { displayName: "Priya S.", maskedPhone: "•••• •• 4821", callProxyToken: "ct_job_1" },
  vehicle: { segment: "SUV", makeModel: "Toyota Fortuner", plateMasked: "KA •• •• 1234" },
  addressLine: "Prestige Lakeside Habitat, Tower 4",
  mapDeepLink: "https://www.google.com/maps/dir/?api=1&destination=12.9716,77.5946",
  specialInstructions: [],
};

function mockLink(responder: (path: string, input: unknown) => unknown): TRPCLink<AppRouter> {
  return () =>
    ({ op }) =>
      observable((observer) => {
        Promise.resolve()
          .then(() => responder(op.path, op.input))
          .then(
            (data) => {
              observer.next({ result: { type: "data", data } });
              observer.complete();
            },
            (err: unknown) => {
              observer.error(TRPCClientError.from(err instanceof Error ? err : new Error(String(err))));
            }
          );
        return () => {};
      });
}

function renderJobs(responder: (path: string, input: unknown) => unknown) {
  const client = createTRPCClient<AppRouter>({ links: [mockLink(responder)] });
  return render(
    <Providers client={client}>
      <JobsClient />
    </Providers>
  );
}

describe("JobsClient", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows a loading state then the masked job cards", async () => {
    renderJobs((path) => {
      if (path === "job.queue") return [card];
      throw new Error(`unexpected path: ${path}`);
    });

    expect(screen.getByRole("status")).toHaveTextContent(/loading/i);
    expect(await screen.findByText("Priya S.")).toBeInTheDocument();
    expect(screen.getByText(/•••• •• 4821/)).toBeInTheDocument();
    expect(screen.getByText(/Toyota Fortuner/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /navigate/i })).toHaveAttribute("href", card.mapDeepLink);
  });

  it("shows an empty state when there are no jobs", async () => {
    renderJobs((path) => {
      if (path === "job.queue") return [];
      throw new Error(`unexpected path: ${path}`);
    });
    expect(await screen.findByText(/no jobs assigned/i)).toBeInTheDocument();
  });

  it("surfaces a load failure as an alert", async () => {
    renderJobs(() => {
      throw new Error("boom");
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not load your jobs/i);
  });

  it("calls the customer via the proxy token only — never a phone number", async () => {
    renderJobs((path, input) => {
      if (path === "job.queue") return [card];
      if (path === "job.callCustomer") {
        expect(input).toEqual({ callProxyToken: "ct_job_1" });
        return { status: "ringing", via: "proxy" };
      }
      throw new Error(`unexpected path: ${path}`);
    });

    await screen.findByText("Priya S.");
    fireEvent.click(screen.getByRole("button", { name: /call/i }));
    await waitFor(() => expect(screen.getByRole("button", { name: /call/i })).toBeInTheDocument());
  });

  it("'Manage' opens JobActions for that job, and 'Close' hides it again", async () => {
    renderJobs((path) => {
      if (path === "job.queue") return [card];
      throw new Error(`unexpected path: ${path}`);
    });

    await screen.findByText("Priya S.");
    expect(screen.queryByRole("button", { name: /start navigation/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /manage/i }));
    expect(await screen.findByRole("button", { name: /start navigation/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /close/i }));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /start navigation/i })).not.toBeInTheDocument()
    );
  });

  it("JOB-2/JOB-3: drives a job from ASSIGNED through before-photos to IN_PROGRESS via the wired mutations", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 200 })));
    let status: WorkerJobCard["status"] = "ASSIGNED";
    let queueCalls = 0;
    renderJobs((path, input) => {
      if (path === "job.queue") {
        queueCalls += 1;
        return [{ ...card, status }];
      }
      if (path === "job.startNavigation") {
        expect(input).toEqual({ jobId: "job_1" });
        status = "EN_ROUTE";
        return { id: "job_1", bookingId: "bk_1", workerId: "w_1", status, addressGeo: { lat: 12.9716, lng: 77.5946 }, addressLine: "x" };
      }
      if (path === "job.arrive") {
        expect(input).toMatchObject({ jobId: "job_1", geo: { lat: 12.9716, lng: 77.5946 } });
        status = "ARRIVED";
        return { id: "job_1", bookingId: "bk_1", workerId: "w_1", status, addressGeo: { lat: 12.9716, lng: 77.5946 }, addressLine: "x" };
      }
      if (path === "media.createUploadUrl") {
        expect(input).toMatchObject({ purpose: "JOB_PHOTO", jobId: "job_1", kind: "BEFORE", angle: "FRONT" });
        return { uploadUrl: "https://media.test/upload", storageKey: "photos/job_1/BEFORE/FRONT-test" };
      }
      if (path === "job.uploadBeforePhoto") {
        expect(input).toMatchObject({ jobId: "job_1", angle: "FRONT", sha256: "a".repeat(64), storageKey: "photos/job_1/BEFORE/FRONT-test" });
        return {
          photo: { id: "p_1" },
          capturedAngles: ["FRONT", "REAR", "LEFT", "RIGHT", "INTERIOR_FRONT"],
          requiredAngles: ["FRONT", "REAR", "LEFT", "RIGHT", "INTERIOR_FRONT"],
          complete: true,
        };
      }
      if (path === "job.startWork") {
        expect(input).toEqual({ jobId: "job_1" });
        status = "IN_PROGRESS";
        return { id: "job_1", bookingId: "bk_1", workerId: "w_1", status, addressGeo: { lat: 12.9716, lng: 77.5946 }, addressLine: "x" };
      }
      throw new Error(`unexpected path: ${path}`);
    });

    await screen.findByText("Priya S.");
    fireEvent.click(screen.getByRole("button", { name: /manage/i }));

    fireEvent.click(await screen.findByRole("button", { name: /start navigation/i }));
    fireEvent.click(await screen.findByRole("button", { name: /mark arrived/i }));

    const [frontInput] = await screen.findAllByLabelText(/front/i);
    fireEvent.change(frontInput!, { target: { files: [new File(["photo"], "front.jpg", { type: "image/jpeg" })] } });

    const startJob = await screen.findByRole("button", { name: /start job/i });
    await waitFor(() => expect(startJob).toBeEnabled());
    fireEvent.click(startJob);

    await waitFor(() => expect(status).toBe("IN_PROGRESS"));
    expect(queueCalls).toBeGreaterThan(1);
  });

  it("JOB-4: renders the checklist once IN_PROGRESS, and completing it calls checklist.complete", async () => {
    const inProgressCard: WorkerJobCard = { ...card, status: "IN_PROGRESS", startedAt: "2026-08-27T10:00:00Z" };
    renderJobs((path, input) => {
      if (path === "job.queue") return [inProgressCard];
      if (path === "checklist.getForJob") {
        expect(input).toEqual({ jobId: "job_1" });
        return {
          template: {
            id: "tpl_1",
            serviceItemId: "svc_1",
            version: 1,
            steps: [{ key: "exterior_foam_wash", label: "Exterior foam wash", required: true }],
          },
          completedStepKeys: ["exterior_foam_wash"],
          complete: true,
        };
      }
      if (path === "checklist.complete") {
        expect(input).toEqual({ jobId: "job_1" });
        return { completion: { id: "c_1", jobId: "job_1", templateId: "tpl_1", completedStepKeys: ["exterior_foam_wash"] }, durationMinutes: 33 };
      }
      if (path === "consumable.forJob") return [];
      throw new Error(`unexpected path: ${path}`);
    });

    await screen.findByText("Priya S.");
    fireEvent.click(screen.getByRole("button", { name: /manage/i }));

    expect(await screen.findByText(/exterior foam wash/i)).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: /mark checklist complete/i }));
    expect(await screen.findByText(/33 min/)).toBeInTheDocument();
  });

  it("JOB-5: uploads after-photos, signs off, and completes the job via the wired mutations", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 200 })));
    const inProgressCard: WorkerJobCard = { ...card, status: "IN_PROGRESS", startedAt: "2026-08-27T10:00:00Z" };
    const requiredAngles = ["FRONT", "REAR", "LEFT", "RIGHT", "INTERIOR_FRONT"];
    let completeCalled = false;
    renderJobs((path, input) => {
      if (path === "job.queue") return [inProgressCard];
      if (path === "checklist.getForJob") {
        return {
          template: { id: "tpl_1", serviceItemId: "svc_1", version: 1, steps: [] },
          completedStepKeys: [],
          complete: true,
        };
      }
      if (path === "media.createUploadUrl") {
        const purpose = (input as { purpose: string }).purpose;
        if (purpose === "JOB_PHOTO") {
          expect(input).toMatchObject({ jobId: "job_1", kind: "AFTER", angle: "FRONT" });
          return { uploadUrl: "https://media.test/upload", storageKey: "photos/job_1/AFTER/FRONT-test" };
        }
        expect(input).toMatchObject({ purpose: "SIGNATURE", jobId: "job_1" });
        return { uploadUrl: "https://media.test/upload", storageKey: "signatures/job_1-test" };
      }
      if (path === "job.uploadAfterPhoto") {
        expect(input).toMatchObject({ jobId: "job_1", angle: "FRONT", sha256: "a".repeat(64), storageKey: "photos/job_1/AFTER/FRONT-test" });
        return { photo: { id: "p_1" }, capturedAngles: requiredAngles, requiredAngles, complete: true };
      }
      if (path === "job.signOff") {
        expect(input).toMatchObject({ jobId: "job_1", method: "SIGNATURE", storageKey: "signatures/job_1-test" });
        return { signedOffAt: "2026-08-27T05:10:00Z" };
      }
      if (path === "job.complete") {
        expect(input).toEqual({ jobId: "job_1" });
        completeCalled = true;
        return { id: "job_1", bookingId: "bk_1", workerId: "u_worker", status: "COMPLETED", addressGeo: { lat: 1, lng: 2 }, addressLine: "x", serviceItemId: "svc_1", startedAt: "2026-08-27T10:00:00Z", durationMinutes: 30, signedOffAt: "2026-08-27T05:10:00Z" };
      }
      if (path === "consumable.forJob") return [];
      throw new Error(`unexpected path: ${path}`);
    });

    await screen.findByText("Priya S.");
    fireEvent.click(screen.getByRole("button", { name: /manage/i }));

    const frontInput = await screen.findByLabelText(/^FRONT$/i);
    fireEvent.change(frontInput, { target: { files: [new File(["photo"], "after-front.jpg", { type: "image/jpeg" })] } });
    await waitFor(() => expect(screen.getAllByText(/captured/i).length).toBeGreaterThan(0));

    fireEvent.click(screen.getByRole("button", { name: /customer signs/i }));
    const signatureInput = await screen.findByLabelText(/upload signature/i);
    fireEvent.change(signatureInput, { target: { files: [new File(["sig"], "sig.png", { type: "image/png" })] } });
    await screen.findByText(/signed off/i);

    const completeButton = screen.getByRole("button", { name: /^complete job$/i });
    await waitFor(() => expect(completeButton).toBeEnabled());
    fireEvent.click(completeButton);

    await waitFor(() => expect(completeCalled).toBe(true));
  });

  it("JOB-6: a transition made offline is queued without erroring and replays on reconnect", async () => {
    const onLineSpy = vi.spyOn(navigator, "onLine", "get");
    onLineSpy.mockReturnValue(false);
    let startNavCalls = 0;
    renderJobs((path) => {
      if (path === "job.queue") return [card];
      if (path === "job.startNavigation") {
        startNavCalls += 1;
        if (startNavCalls === 1) throw new Error("offline");
        return { id: "job_1", bookingId: "bk_1", workerId: "w_1", status: "EN_ROUTE", addressGeo: { lat: 1, lng: 1 }, addressLine: "x" };
      }
      throw new Error(`unexpected path: ${path}`);
    });

    await screen.findByText("Priya S.");
    fireEvent.click(screen.getByRole("button", { name: /manage/i }));
    fireEvent.click(await screen.findByRole("button", { name: /start navigation/i }));

    // queued, not surfaced as an error
    expect(await screen.findByText(/waiting to sync/i)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    onLineSpy.mockReturnValue(true);
    window.dispatchEvent(new Event("online"));

    await waitFor(() => expect(startNavCalls).toBe(2));
    await waitFor(() => expect(screen.queryByText(/waiting to sync/i)).not.toBeInTheDocument());
    onLineSpy.mockRestore();
  });
});
