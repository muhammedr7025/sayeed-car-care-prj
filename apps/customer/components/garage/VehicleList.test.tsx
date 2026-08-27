import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import type { Vehicle } from "@sayyed/types";
import { VehicleList, type VehicleListProps } from "./VehicleList";
import type { Hasher } from "../../lib/sha256";
import { expectNoA11yViolations } from "../../test/axe";

const vehicle = (over: Partial<Vehicle> = {}): Vehicle => ({
  id: "v1",
  ownerId: "u1",
  segment: "LUXURY",
  make: "BMW",
  model: "X5",
  photoStorageKeys: [],
  createdAt: "2026-08-01T00:00:00Z",
  ...over,
});

function makeHasher(over: Partial<Hasher> = {}): Hasher {
  return { sha256Hex: vi.fn().mockResolvedValue("a".repeat(64)), ...over };
}

function renderList(props: Partial<VehicleListProps> & { vehicles: Vehicle[] }) {
  return render(
    <VehicleList onRemove={vi.fn()} hasher={makeHasher()} onAddPhoto={vi.fn()} {...props} />
  );
}

function photoFile(name = "front.jpg") {
  return new File(["photo"], name, { type: "image/jpeg" });
}

describe("VehicleList", () => {
  it("shows an empty-state message with no vehicles", () => {
    renderList({ vehicles: [] });
    expect(screen.getByText(/garage is empty/i)).toBeInTheDocument();
  });

  it("renders one row per vehicle with make, model, segment and plate", () => {
    renderList({
      vehicles: [vehicle({ id: "v1", plate: "KA01AB1234" }), vehicle({ id: "v2", make: "Audi", model: "Q7", plate: undefined })],
    });
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    const bmwRow = screen.getByText(/BMW X5/).closest("p");
    expect(bmwRow).toHaveTextContent(/LUXURY/);
    expect(bmwRow).toHaveTextContent(/KA01AB1234/);
    // no plate → no trailing separator
    expect(screen.getByText(/Audi Q7/).closest("p")?.textContent).toMatch(/Audi Q7 · LUXURY$/);
  });

  it("removes only after a confirm step", async () => {
    const onRemove = vi.fn().mockResolvedValue(undefined);
    renderList({ vehicles: [vehicle()], onRemove });
    fireEvent.click(screen.getByRole("button", { name: /^remove$/i }));
    expect(onRemove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /confirm remove/i }));
    await waitFor(() => expect(onRemove).toHaveBeenCalledWith("v1"));
  });

  it("cancel aborts the removal", () => {
    const onRemove = vi.fn();
    renderList({ vehicles: [vehicle()], onRemove });
    fireEvent.click(screen.getByRole("button", { name: /^remove$/i }));
    fireEvent.click(screen.getByRole("button", { name: /cancel/i }));
    expect(screen.getByRole("button", { name: /^remove$/i })).toBeInTheDocument();
    expect(onRemove).not.toHaveBeenCalled();
  });

  it("surfaces a removal failure as an alert", async () => {
    const onRemove = vi.fn().mockRejectedValue(new Error("network down"));
    renderList({ vehicles: [vehicle()], onRemove });
    fireEvent.click(screen.getByRole("button", { name: /^remove$/i }));
    fireEvent.click(screen.getByRole("button", { name: /confirm remove/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/network down/i);
  });

  it("shows how many of the photo cap have been used", () => {
    renderList({ vehicles: [vehicle({ photoStorageKeys: ["a", "b"] })] });
    expect(screen.getByText(/2 of 6 photos/i)).toBeInTheDocument();
  });

  it("uploads a photo via the injected hasher, then reports the storage key (VEH-1)", async () => {
    const hasher = makeHasher();
    const onAddPhoto = vi.fn().mockResolvedValue(undefined);
    renderList({ vehicles: [vehicle()], hasher, onAddPhoto });

    fireEvent.change(screen.getByLabelText(/add photo/i), { target: { files: [photoFile()] } });

    await waitFor(() => expect(hasher.sha256Hex).toHaveBeenCalled());
    await waitFor(() =>
      expect(onAddPhoto).toHaveBeenCalledWith("v1", expect.stringContaining("a".repeat(64)))
    );
  });

  it("disables the photo input once the vehicle is at the photo cap", () => {
    const photoStorageKeys = Array.from({ length: 6 }, (_, i) => `k${i}`);
    renderList({ vehicles: [vehicle({ photoStorageKeys })] });
    expect(screen.getByLabelText(/add photo/i)).toBeDisabled();
  });

  it("surfaces a photo-upload failure as an alert", async () => {
    const onAddPhoto = vi.fn().mockRejectedValue(new Error("upload failed"));
    renderList({ vehicles: [vehicle()], onAddPhoto });
    fireEvent.change(screen.getByLabelText(/add photo/i), { target: { files: [photoFile()] } });
    expect(await screen.findByRole("alert")).toHaveTextContent(/upload failed/i);
  });

  it("has no accessibility violations", async () => {
    const { container } = renderList({ vehicles: [vehicle({ plate: "KA01AB1234" })] });
    await expectNoA11yViolations(container);
  });
});
