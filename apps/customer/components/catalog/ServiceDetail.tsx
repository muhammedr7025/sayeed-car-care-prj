"use client";

import { Button, formatPaiseINR, formatDurationShort } from "@sayyed/ui";
import { type CatalogItemView, SERVICE_TIER_LABELS, priceLabel } from "./catalog-view";

export interface ServiceDetailProps {
  service: CatalogItemView;
  onBook?: () => void;
}

export function ServiceDetail({ service, onBook }: ServiceDetailProps) {
  return (
    <article>
      <span className="scc-badge">{SERVICE_TIER_LABELS[service.tier]}</span>
      <h2>{service.name}</h2>
      <p>
        {formatDurationShort(service.durationMinutes)} · {priceLabel(service, formatPaiseINR)}
      </p>
      {service.description ? <p>{service.description}</p> : null}

      {service.inclusions.length > 0 ? (
        <>
          <h3>Inclusions</h3>
          <ul>
            {service.inclusions.map((inclusion) => (
              <li key={inclusion}>{inclusion}</li>
            ))}
          </ul>
        </>
      ) : null}

      {service.samplePhotoStorageKeys.length > 0 ? (
        <ul aria-label="Sample photos">
          {service.samplePhotoStorageKeys.map((key) => (
            <li key={key}>
              <img src={`/media/${key}`} alt={`${service.name} sample`} />
            </li>
          ))}
        </ul>
      ) : null}

      {onBook ? (
        <Button type="button" onClick={onBook}>
          Book this service
        </Button>
      ) : null}
    </article>
  );
}
