"use client";

import type { ServiceTier } from "@sayyed/types";
import { ServiceCard } from "./ServiceCard";
import { ServiceDetail } from "./ServiceDetail";
import { SERVICE_TIER_LABELS, type CatalogItemView } from "./catalog-view";

const ALL_TIERS = Object.keys(SERVICE_TIER_LABELS) as ServiceTier[];

export interface ServiceBrowserProps {
  services: CatalogItemView[];
  tier: ServiceTier | "ALL";
  onTierChange: (tier: ServiceTier | "ALL") => void;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onBook?: (id: string) => void;
}

/** The tiered catalog browse page (PRD §8.3) — a tier filter over
 *  `catalog.list` results plus a detail panel for the selected service.
 *  Filtering happens server-side (the parent re-queries on `onTierChange`);
 *  this component only renders what it is given. Price is always the
 *  catalog's display price (`priceForSegment`/"from ₹…") — never recomputed
 *  here (non-negotiable #3). */
export function ServiceBrowser({ services, tier, onTierChange, selectedId, onSelect, onBook }: ServiceBrowserProps) {
  const selected = services.find((service) => service.id === selectedId) ?? null;

  return (
    <div className="scc-service-browser">
      <label htmlFor="service-tier-filter">Filter by category</label>
      <select
        id="service-tier-filter"
        value={tier}
        onChange={(event) => onTierChange(event.target.value as ServiceTier | "ALL")}
      >
        <option value="ALL">All categories</option>
        {ALL_TIERS.map((t) => (
          <option key={t} value={t}>
            {SERVICE_TIER_LABELS[t]}
          </option>
        ))}
      </select>

      {services.length === 0 ? (
        <p>No services available in this category yet.</p>
      ) : (
        <ul aria-label="Services">
          {services.map((service) => (
            <li key={service.id}>
              <ServiceCard service={service} selected={service.id === selectedId} onSelect={onSelect} />
            </li>
          ))}
        </ul>
      )}

      {selected ? (
        <ServiceDetail service={selected} onBook={onBook ? () => onBook(selected.id) : undefined} />
      ) : null}
    </div>
  );
}
