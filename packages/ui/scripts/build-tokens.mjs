import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { generateCss, generatePreset } from "../tokens/generate.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const tokens = JSON.parse(readFileSync(join(root, "tokens/design-tokens.json"), "utf8"));

writeFileSync(join(root, "src/tokens.css"), generateCss(tokens));
writeFileSync(join(root, "tailwind-preset.cjs"), generatePreset(tokens));

// eslint-disable-next-line no-console
console.log("✓ wrote packages/ui/src/tokens.css and packages/ui/tailwind-preset.cjs");
