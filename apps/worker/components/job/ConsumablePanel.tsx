"use client";

import { useEffect, useState } from "react";
import { Button } from "@sayyed/ui";
import { CONSUMABLE_ITEMS, type ConsumableItem } from "@sayyed/types";
import { getTranslations, type MessageKey } from "@/i18n";

export interface ConsumableApi {
  forJob: () => Promise<{ item: ConsumableItem; quantity: number }[]>;
  logUsage: (args: { item: ConsumableItem; quantity: number }) => Promise<unknown>;
}

export interface ConsumablePanelProps {
  api: ConsumableApi;
}

const itemLabel = (item: ConsumableItem) => item.replace(/_/g, " ").toLowerCase();

/** Consumable-usage log (WKR-2, inventory-light) — logged while the job is
 *  actively worked; feeds a manager's per-zone restock alerts. */
export function ConsumablePanel({ api }: ConsumablePanelProps) {
  const t = getTranslations();
  const [logged, setLogged] = useState<{ item: ConsumableItem; quantity: number }[]>([]);
  const [item, setItem] = useState<ConsumableItem>(CONSUMABLE_ITEMS[0]);
  const [quantity, setQuantity] = useState("1");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .forJob()
      .then((entries) => {
        if (!cancelled) setLogged(entries);
      })
      .catch(() => {
        if (!cancelled) setError("consumable.loadError");
      });
    return () => {
      cancelled = true;
    };
  }, [api]);

  const quantityNumber = Number(quantity);
  const canLog = Number.isInteger(quantityNumber) && quantityNumber > 0 && !busy;

  async function handleLog() {
    if (!canLog) return;
    setBusy(true);
    setError(null);
    try {
      await api.logUsage({ item, quantity: quantityNumber });
      setLogged(await api.forJob());
      setQuantity("1");
    } catch {
      setError("consumable.logError");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label={t("consumable.title")}>
      <h3>{t("consumable.title")}</h3>

      {logged.length > 0 ? (
        <ul aria-label={t("consumable.logged")}>
          {logged.map((entry, i) => (
            <li key={i}>
              {itemLabel(entry.item)} · {entry.quantity}
            </li>
          ))}
        </ul>
      ) : null}

      <label htmlFor="consumable-item">{t("consumable.item")}</label>
      <select id="consumable-item" value={item} onChange={(e) => setItem(e.target.value as ConsumableItem)}>
        {CONSUMABLE_ITEMS.map((c) => (
          <option key={c} value={c}>
            {itemLabel(c)}
          </option>
        ))}
      </select>

      <label htmlFor="consumable-quantity">{t("consumable.quantity")}</label>
      <input
        id="consumable-quantity"
        inputMode="numeric"
        value={quantity}
        onChange={(e) => setQuantity(e.target.value.replace(/\D/g, ""))}
      />

      {error ? <p role="alert">{t(error)}</p> : null}

      <Button type="button" disabled={!canLog} onClick={() => void handleLog()}>
        {t("consumable.log")}
      </Button>
    </section>
  );
}
