"use client";

import type { AddOn } from "@sayyed/types";
import { formatPaiseINR } from "@sayyed/ui";

export interface AddOnPickerProps {
  addOns: AddOn[];
  selectedIds: string[];
  onChange: (selectedIds: string[]) => void;
}

/** Controlled multi-select for service add-ons (PRD §8.3). */
export function AddOnPicker({ addOns, selectedIds, onChange }: AddOnPickerProps) {
  const selected = new Set(selectedIds);

  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange([...next]);
  };

  if (addOns.length === 0) {
    return <p>No add-ons available for this service.</p>;
  }

  return (
    <fieldset>
      <legend>Add-ons</legend>
      {addOns.map((addOn) => (
        <label key={addOn.id}>
          <input
            type="checkbox"
            checked={selected.has(addOn.id)}
            onChange={() => toggle(addOn.id)}
          />
          <span>
            {addOn.name} — {formatPaiseINR(addOn.pricePaise)}
          </span>
          {addOn.description ? <span>{addOn.description}</span> : null}
        </label>
      ))}
    </fieldset>
  );
}
