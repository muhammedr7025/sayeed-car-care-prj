"use client";

export interface BookableSlot {
  startsAt: string;
  endsAt: string;
  peakSlot: boolean;
  surchargeApplies: boolean;
}

export interface SlotPickerProps {
  slots: BookableSlot[];
  /** The `startsAt` of the currently chosen slot. */
  selected?: string;
  onSelect: (startsAt: string) => void;
}

/** 12-hour local time from an offset-carrying ISO string ("…T14:30:00+05:30" → "2:30 PM"). */
function slotTime(iso: string): string {
  const match = /T(\d{2}):(\d{2})/.exec(iso);
  if (!match) return iso;
  const hour24 = Number(match[1]);
  const minute = match[2];
  const period = hour24 < 12 ? "AM" : "PM";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12}:${minute} ${period}`;
}

/** Time-slot picker for the booking flow (PRD §8.3). Peak slots are labelled so
 *  the surcharge is never a surprise. */
export function SlotPicker({ slots, selected, onSelect }: SlotPickerProps) {
  if (slots.length === 0) {
    return <p>No slots available for this day. Try another date.</p>;
  }
  return (
    <ul className="scc-slot-picker" aria-label="Available time slots">
      {slots.map((slot) => {
        const isSelected = slot.startsAt === selected;
        return (
          <li key={slot.startsAt}>
            <button
              type="button"
              aria-pressed={isSelected}
              className={isSelected ? "scc-slot is-selected" : "scc-slot"}
              onClick={() => onSelect(slot.startsAt)}
            >
              {slotTime(slot.startsAt)}
              {slot.peakSlot ? <span className="scc-badge"> Peak</span> : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
