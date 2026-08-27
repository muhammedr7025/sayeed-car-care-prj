/**
 * GST tax split (PRD §8.8, §11.4; INV-1). Intra-state supplies split the
 * rate evenly into CGST + SGST; inter-state supplies charge the full rate
 * as IGST. India's B2C GST invoicing convention rounds each computed tax
 * component to the nearest paise independently — computing the half-rate
 * on each side (rather than halving an already-rounded whole-rate figure)
 * is what keeps CGST and SGST identical to the paise.
 */
export interface GstSplit {
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
}

function roundPaise(value: number): number {
  return Math.round(value);
}

/**
 * @param taxableValuePaise the pre-tax line value, in paise
 * @param gstRatePct the line's GST rate (0–28, per `InvoiceLineItemSchema`)
 * @param interState true when the customer's billing state differs from
 *   the supplier's registered state
 */
export function splitGst(taxableValuePaise: number, gstRatePct: number, interState: boolean): GstSplit {
  if (interState) {
    return { cgstPaise: 0, sgstPaise: 0, igstPaise: roundPaise((taxableValuePaise * gstRatePct) / 100) };
  }
  const half = roundPaise((taxableValuePaise * (gstRatePct / 2)) / 100);
  return { cgstPaise: half, sgstPaise: half, igstPaise: 0 };
}
