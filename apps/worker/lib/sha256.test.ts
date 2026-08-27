import { describe, it, expect } from "vitest";
import { browserHasher } from "./sha256";

describe("browserHasher", () => {
  it("computes a deterministic 64-hex-char digest", async () => {
    const bytes = new TextEncoder().encode("hello").buffer;
    const first = await browserHasher.sha256Hex(bytes);
    const second = await browserHasher.sha256Hex(bytes);
    expect(first).toMatch(/^[0-9a-f]{64}$/);
    expect(first).toBe(second);
  });

  it("produces different digests for different content", async () => {
    const a = await browserHasher.sha256Hex(new TextEncoder().encode("a").buffer);
    const b = await browserHasher.sha256Hex(new TextEncoder().encode("b").buffer);
    expect(a).not.toBe(b);
  });
});
