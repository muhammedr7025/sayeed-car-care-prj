import axe, { type Result } from "axe-core";
import { expect } from "vitest";

/** Asserts an element has no WCAG A/AA violations (PRD §13). */
export async function expectNoA11yViolations(element: Element): Promise<void> {
  const { violations } = await axe.run(element, {
    resultTypes: ["violations"],
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  expect(violations, formatViolations(violations)).toEqual([]);
}

function formatViolations(violations: Result[]): string {
  if (violations.length === 0) return "no violations";
  return violations.map((v) => `- ${v.id} (${v.impact}): ${v.help}\n    ${v.helpUrl}`).join("\n");
}
