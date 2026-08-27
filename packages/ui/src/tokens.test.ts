import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const { generateCss, generatePreset } = await import("../tokens/generate.mjs");

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const tokens = JSON.parse(readFileSync(join(root, "tokens/design-tokens.json"), "utf8"));

describe("design tokens", () => {
  it("defines the same keys for the light and dark color sets", () => {
    expect(Object.keys(tokens.color.dark).sort()).toEqual(Object.keys(tokens.color.light).sort());
  });

  it("src/tokens.css is up to date (run `pnpm --filter @sayyed/ui build:tokens` after editing tokens)", () => {
    expect(readFileSync(join(root, "src/tokens.css"), "utf8")).toBe(generateCss(tokens));
  });

  it("tailwind-preset.cjs is up to date (run `pnpm --filter @sayyed/ui build:tokens` after editing tokens)", () => {
    expect(readFileSync(join(root, "tailwind-preset.cjs"), "utf8")).toBe(generatePreset(tokens));
  });
});
