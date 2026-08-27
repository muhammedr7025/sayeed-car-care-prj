import type { ServiceCatalogItem } from "@sayyed/types";

/** A catalog item as returned by `catalog.list` — `priceForSegment` is filled
 *  when the request carried the customer's vehicle segment. */
export interface CatalogItemView extends ServiceCatalogItem {
  priceForSegment: number | null;
}

export const SERVICE_TIER_LABELS: Record<ServiceCatalogItem["tier"], string> = {
  EXPRESS_WASH: "Express Wash",
  PREMIUM_WASH: "Premium Wash",
  INTERIOR_DETAILING: "Interior Detailing",
  FULL_DETAILING: "Full Detailing",
  CERAMIC_COATING: "Ceramic Coating",
  PPF_LEADGEN: "Paint Protection Film",
  MAINTENANCE_PLAN: "Maintenance Plan",
};

/** Display price: the segment price if known, else "from ₹<lowest segment>". */
export function priceLabel(
  service: CatalogItemView,
  format: (paise: number) => string
): string {
  if (service.priceForSegment != null) return format(service.priceForSegment);
  return `from ${format(Math.min(...Object.values(service.basePriceBySegment)))}`;
}
