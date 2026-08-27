const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

/** Integer paise → localised rupee string, e.g. 250000 → "₹2,500". */
export function formatPaiseINR(paise: number): string {
  return inr.format(Math.round(paise) / 100);
}

/** Minutes → "45 min" / "3 hr" / "3 hr 30 min". */
export function formatDurationShort(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours === 0) return `${mins} min`;
  if (mins === 0) return `${hours} hr`;
  return `${hours} hr ${mins} min`;
}
