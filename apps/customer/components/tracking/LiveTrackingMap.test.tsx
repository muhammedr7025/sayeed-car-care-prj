import { describe, it, expect, vi } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { LiveTrackingMap } from "./LiveTrackingMap";
import { expectNoA11yViolations } from "../../test/axe";

const DESTINATION = { lat: 12.9716, lng: 77.5946 };

describe("LiveTrackingMap", () => {
  it("shows a waiting message until a position is known", () => {
    render(
      <LiveTrackingMap
        channel="booking:bk_1"
        destinationGeo={DESTINATION}
        initialPosition={null}
        initialPositionAt={null}
      />
    );
    expect(screen.getByText(/waiting for/i)).toBeInTheDocument();
  });

  it("shows an initial ETA computed from the initial position", () => {
    render(
      <LiveTrackingMap
        channel="booking:bk_1"
        destinationGeo={DESTINATION}
        initialPosition={{ lat: 12.98, lng: 77.6 }}
        initialPositionAt="2026-08-27T04:00:00Z"
      />
    );
    expect(screen.getByRole("status")).toHaveTextContent(/arriving in about \d+ min/i);
  });

  it("recalculates the ETA when a new position event fires on the subscribed channel", () => {
    let emit: (event: string, payload: unknown) => void = () => {};
    const subscribe = vi.fn((_channel: string, onEvent: (event: string, payload: unknown) => void) => {
      emit = onEvent;
      return () => {};
    });

    render(
      <LiveTrackingMap
        channel="booking:bk_1"
        destinationGeo={DESTINATION}
        initialPosition={{ lat: 12.98, lng: 77.6 }}
        initialPositionAt="2026-08-27T04:00:00Z"
        subscribe={subscribe}
      />
    );
    expect(subscribe).toHaveBeenCalledWith("booking:bk_1", expect.any(Function));
    const firstEta = screen.getByRole("status").textContent;

    act(() => {
      emit("position", { geo: DESTINATION, atIso: "2026-08-27T04:05:00Z" });
    });

    expect(screen.getByRole("status")).toHaveTextContent(/arriving in about 0 min/i);
    expect(screen.getByRole("status").textContent).not.toBe(firstEta);
    expect(screen.getByText(/9:35/)).toBeInTheDocument();
  });

  it("ignores events for a different channel's event name", () => {
    let emit: (event: string, payload: unknown) => void = () => {};
    const subscribe = vi.fn((_channel: string, onEvent: (event: string, payload: unknown) => void) => {
      emit = onEvent;
      return () => {};
    });

    render(
      <LiveTrackingMap
        channel="booking:bk_1"
        destinationGeo={DESTINATION}
        initialPosition={{ lat: 12.98, lng: 77.6 }}
        initialPositionAt="2026-08-27T04:00:00Z"
        subscribe={subscribe}
      />
    );
    const before = screen.getByRole("status").textContent;

    act(() => {
      emit("some-other-event", { geo: DESTINATION });
    });

    expect(screen.getByRole("status").textContent).toBe(before);
  });

  it("unsubscribes on unmount", () => {
    const unsubscribe = vi.fn();
    const subscribe = vi.fn(() => unsubscribe);
    const { unmount } = render(
      <LiveTrackingMap
        channel="booking:bk_1"
        destinationGeo={DESTINATION}
        initialPosition={{ lat: 12.98, lng: 77.6 }}
        initialPositionAt="2026-08-27T04:00:00Z"
        subscribe={subscribe}
      />
    );
    unmount();
    expect(unsubscribe).toHaveBeenCalled();
  });

  it("shows no ETA when the destination isn't resolvable", () => {
    render(
      <LiveTrackingMap
        channel="booking:bk_1"
        destinationGeo={null}
        initialPosition={{ lat: 12.98, lng: 77.6 }}
        initialPositionAt="2026-08-27T04:00:00Z"
      />
    );
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(
      <LiveTrackingMap
        channel="booking:bk_1"
        destinationGeo={DESTINATION}
        initialPosition={{ lat: 12.98, lng: 77.6 }}
        initialPositionAt="2026-08-27T04:00:00Z"
      />
    );
    await expectNoA11yViolations(container);
  });
});
