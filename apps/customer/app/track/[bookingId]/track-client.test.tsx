import { describe, it, expect } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { createTRPCClient, TRPCClientError, type TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import type { AppRouter } from "@sayyed/api";
import { Providers } from "../../../lib/providers";
import { TrackClient } from "./track-client";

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

function renderTrack(responder: (path: string, input: unknown) => unknown) {
  const client = createTRPCClient<AppRouter>({ links: [mockLink(responder)] });
  return render(
    <Providers client={client}>
      <TrackClient bookingId="bk_1" />
    </Providers>
  );
}

const booking = {
  id: "bk_1",
  customerId: "u1",
  vehicleId: "veh_1",
  addressId: "addr_1",
  serviceItemId: "svc",
  addOnIds: [],
  slotStartsAt: "2026-09-01T09:00:00+05:30",
  slotEndsAt: "2026-09-01T12:00:00+05:30",
  status: "CONFIRMED",
  priceTraceId: "pt_x",
  totalPaise: 380_000,
  createdAt: "2026-08-20T00:00:00Z",
};

describe("TrackClient", () => {
  it("shows a loading state then the booking-status message before a Job exists", async () => {
    renderTrack((path, input) => {
      if (path === "booking.get") {
        expect(input).toEqual({ bookingId: "bk_1" });
        return { booking, jobStatus: null };
      }
      if (path === "additionalWork.forBooking") return [];
      if (path === "review.forBooking") return null;
      throw new Error(`unexpected path: ${path}`);
    });

    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(await screen.findByText(/assigning your detailer/i)).toBeInTheDocument();
  });

  it("shows the StatusStepper once a Job exists", async () => {
    renderTrack((path) => {
      if (path === "booking.get") return { booking, jobStatus: "EN_ROUTE" };
      if (path === "additionalWork.forBooking") return [];
      if (path === "review.forBooking") return null;
      if (path === "booking.channelFor") return { channel: "booking:bk_1" };
      throw new Error(`unexpected path: ${path}`);
    });

    expect(await screen.findByRole("list", { name: /job status/i })).toBeInTheDocument();
  });

  it("shows the live tracking map once the worker is EN_ROUTE (GPS-5)", async () => {
    renderTrack((path, input) => {
      if (path === "booking.get") {
        return {
          booking,
          jobStatus: "EN_ROUTE",
          lastKnownGeo: { lat: 12.9, lng: 77.6 },
          lastLocationAt: "2026-09-01T03:00:00Z",
          destinationGeo: { lat: 12.97, lng: 77.59 },
        };
      }
      if (path === "additionalWork.forBooking") return [];
      if (path === "review.forBooking") return null;
      if (path === "booking.channelFor") {
        expect(input).toEqual({ bookingId: "bk_1" });
        return { channel: "booking:bk_1" };
      }
      throw new Error(`unexpected path: ${path}`);
    });

    const map = await screen.findByRole("region", { name: /live location/i });
    expect(map).toHaveTextContent(/arriving in about/i);
  });

  it("does not fetch a channel or show the map before the worker is EN_ROUTE", async () => {
    renderTrack((path) => {
      if (path === "booking.get") return { booking, jobStatus: "WORKER_ASSIGNED" };
      if (path === "additionalWork.forBooking") return [];
      if (path === "review.forBooking") return null;
      if (path === "booking.channelFor") throw new Error("should not be called");
      throw new Error(`unexpected path: ${path}`);
    });

    await screen.findByRole("list", { name: /job status/i });
    expect(screen.queryByRole("region", { name: /live location/i })).not.toBeInTheDocument();
  });

  it("surfaces a load failure as an alert", async () => {
    renderTrack(() => {
      throw new Error("boom");
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not load your booking/i);
  });

  it("passes through before/after photo URLs to the gallery (TRK-2)", async () => {
    renderTrack((path) => {
      if (path === "booking.get") {
        return {
          booking,
          jobStatus: "COMPLETED",
          beforePhotoUrls: ["https://storage.example/before-front.jpg"],
          afterPhotoUrls: ["https://storage.example/after-front.jpg"],
        };
      }
      if (path === "additionalWork.forBooking") return [];
      if (path === "review.forBooking") return null;
      throw new Error(`unexpected path: ${path}`);
    });

    expect(await screen.findByRole("region", { name: /before photos/i })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: /after photos/i })).toBeInTheDocument();
  });

  it("shows a pending additional-work request and approves it (AWR-2)", async () => {
    let responded = false;
    renderTrack((path, input) => {
      if (path === "booking.get") return { booking, jobStatus: "ADDITIONAL_WORK" };
      if (path === "review.forBooking") return null;
      if (path === "additionalWork.forBooking") {
        return responded
          ? []
          : [
              {
                id: "awr_1",
                jobId: "job_1",
                customDescription: "Rear door respray",
                quotedPricePaise: 180_000,
                photoIds: [],
                status: "PENDING",
                requiresManagerApproval: false,
                expiresAt: new Date(Date.now() + 20 * 60_000).toISOString(),
              },
            ];
      }
      if (path === "additionalWork.respond") {
        expect(input).toEqual({ requestId: "awr_1", approve: true });
        responded = true;
        return { id: "awr_1", status: "APPROVED" };
      }
      throw new Error(`unexpected path: ${path}`);
    });

    expect(await screen.findByText(/rear door respray/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /approve ₹1,800/i }));
    await waitFor(() => expect(responded).toBe(true));
  });

  it("offers the NPS prompt once COMPLETED and hides it once answered (NPS-4)", async () => {
    let answered = false;
    renderTrack((path, input) => {
      if (path === "booking.get") return { booking: { ...booking, status: "COMPLETED" }, jobStatus: "COMPLETED" };
      if (path === "additionalWork.forBooking") return [];
      if (path === "review.forBooking") return null;
      if (path === "tip.forBooking") return { tip: null, presets: [380_00], maxPaise: 200_000 };
      if (path === "nps.forBooking") return answered ? { id: "nps_1", bookingId: "bk_1", customerId: "u1", score: 9, createdAt: "2026-09-01T00:00:00Z" } : null;
      if (path === "nps.submit") {
        expect(input).toEqual({ bookingId: "bk_1", score: 9 });
        answered = true;
        return { id: "nps_1", bookingId: "bk_1", customerId: "u1", score: 9, createdAt: "2026-09-01T00:00:00Z" };
      }
      throw new Error(`unexpected path: ${path} ${JSON.stringify(input)}`);
    });

    const npsSection = (await screen.findByLabelText(/how likely are you to recommend/i)) as HTMLElement;
    fireEvent.click(within(npsSection).getByRole("radio", { name: "9" }));
    fireEvent.click(within(npsSection).getByRole("button", { name: /^submit$/i }));

    await waitFor(() => expect(screen.queryByRole("radiogroup", { name: /score/i })).not.toBeInTheDocument());
  });

  it("offers a tip once the booking is COMPLETED and records it (TIP-1)", async () => {
    let tipped = false;
    renderTrack((path, input) => {
      if (path === "booking.get") return { booking: { ...booking, status: "COMPLETED" }, jobStatus: "COMPLETED" };
      if (path === "additionalWork.forBooking") return [];
      if (path === "review.forBooking") return { id: "rev_1" };
      if (path === "nps.forBooking") return { id: "nps_1", bookingId: "bk_1", customerId: "u1", score: 9, createdAt: "2026-09-01T00:00:00Z" };
      if (path === "tip.forBooking") {
        return tipped
          ? { tip: { id: "tip_1", bookingId: "bk_1", amountPaise: 380_00 }, presets: [380_00], maxPaise: 200_000 }
          : { tip: null, presets: [380_00, 570_00, 760_00], maxPaise: 200_000 };
      }
      if (path === "tip.add") {
        expect(input).toEqual({ bookingId: "bk_1", amountPaise: 570_00 });
        tipped = true;
        return { recorded: true, tip: { id: "tip_1", bookingId: "bk_1", amountPaise: 570_00 } };
      }
      throw new Error(`unexpected path: ${path}`);
    });

    fireEvent.click(await screen.findByRole("button", { name: "₹570" }));
    fireEvent.click(screen.getByRole("button", { name: /add ₹570 tip/i }));
    await waitFor(() => expect(tipped).toBe(true));
    // once the tip is recorded, the parent stops rendering the prompt
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /add ₹570 tip/i })).not.toBeInTheDocument(),
    );
  });
});
