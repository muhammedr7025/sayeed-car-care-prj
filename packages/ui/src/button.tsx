import type { ButtonHTMLAttributes } from "react";
import { cx } from "./cx";

/**
 * Token-driven button for the shared design system (PRD §7.3, §15).
 * All visual values come from `tokens/design-tokens.json` via `.scc-btn*` classes.
 */
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost";
}

export function Button({ variant = "primary", className, ...props }: ButtonProps) {
  return (
    <button
      data-variant={variant}
      className={cx("scc-btn", `scc-btn--${variant}`, className)}
      {...props}
    />
  );
}
