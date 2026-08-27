import { describe, it, expect } from "vitest";
import { toPhotoUrl } from "./photo-url";

describe("toPhotoUrl", () => {
  it("derives a URL from the storage key", () => {
    expect(toPhotoUrl("photos/job_1/front.jpg")).toContain("photos/job_1/front.jpg");
  });

  it("is deterministic for the same key", () => {
    expect(toPhotoUrl("photos/job_1/front.jpg")).toBe(toPhotoUrl("photos/job_1/front.jpg"));
  });

  it("produces a different URL for a different key", () => {
    expect(toPhotoUrl("photos/job_1/front.jpg")).not.toBe(toPhotoUrl("photos/job_1/rear.jpg"));
  });
});
