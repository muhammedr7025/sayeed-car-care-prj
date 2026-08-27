"use client";

import type { PricingBreakdown } from "@sayyed/pricing-engine";
import { formatPaiseINR } from "@sayyed/ui";

export interface PriceBreakdownProps {
  breakdown: PricingBreakdown;
}

/**
 * Renders a Pricing Engine result (PRD §8.3, §12). Non-negotiable #3: this
 * component performs NO price arithmetic — every figure, including the total,
 * comes straight from `breakdown`. `formatPaiseINR` only converts paise→rupees
 * for display.
 */
export function PriceBreakdown({ breakdown }: PriceBreakdownProps) {
  const lines = [
    breakdown.base,
    ...breakdown.addOns,
    ...breakdown.surcharges,
    ...breakdown.discounts,
  ];

  return (
    <table className="scc-price-breakdown" data-trace-id={breakdown.traceId}>
      <caption>Price breakdown</caption>
      <tbody>
        {lines.map((line) => (
          <tr key={line.code}>
            <th scope="row">{line.label}</th>
            <td>{formatPaiseINR(line.amountPaise)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">Total</th>
          <td>{formatPaiseINR(breakdown.totalPaise)}</td>
        </tr>
      </tfoot>
    </table>
  );
}
