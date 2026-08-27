"use client";

import { Card, Button, formatPaiseINR, formatDurationShort } from "@sayyed/ui";
import { type CatalogItemView, SERVICE_TIER_LABELS, priceLabel } from "./catalog-view";

export interface ServiceCardProps {
  service: CatalogItemView;
  selected?: boolean;
  onSelect?: (id: string) => void;
}

/** A service in the catalog list (PRD §8.3). Price is display-only — the booking
 *  total always comes from the Pricing Engine. */
export function ServiceCard({ service, selected, onSelect }: ServiceCardProps) {
  return (
    <Card className={selected ? "is-selected" : undefined}>
      <span className="scc-badge">{SERVICE_TIER_LABELS[service.tier]}</span>
      <h3>{service.name}</h3>
      <p>
        {formatDurationShort(service.durationMinutes)} · {priceLabel(service, formatPaiseINR)}
      </p>
      {onSelect ? (
        <Button
          type="button"
          variant={selected ? "primary" : "secondary"}
          aria-pressed={selected ?? false}
          onClick={() => onSelect(service.id)}
        >
          {selected ? "Selected" : "Select"}
        </Button>
      ) : null}
    </Card>
  );
}
