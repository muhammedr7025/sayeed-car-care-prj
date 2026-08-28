"use client";

import { useEffect, useState } from "react";
import { Button } from "@sayyed/ui";
import type { UpsellItem } from "@sayyed/types";
import { getTranslations, type MessageKey } from "@/i18n";

export interface RaiseAdditionalWorkApi {
  upsellCatalog: () => Promise<UpsellItem[]>;
  raise: (
    args: { upsellItemId: string; quotedPricePaise: number } | { customDescription: string; quotedPricePaise: number },
  ) => Promise<{ requiresManagerApproval: boolean }>;
}

export interface RaiseAdditionalWorkPanelProps {
  api: RaiseAdditionalWorkApi;
}

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN")}`;
const upsellOptionLabel = (item: UpsellItem) =>
  `${item.name} (${rupees(item.minPricePaise)}–${rupees(item.maxPricePaise)})`;
const bandHintText = (item: UpsellItem, bandHintLabel: string) =>
  `${bandHintLabel} ${rupees(item.minPricePaise)}–${rupees(item.maxPricePaise)}`;

/** Worker pitches additional work mid-job (AWR-1, ADM-3). Picking a catalog
 *  upsell item hints at its price band; a quote outside that band — or any
 *  custom (non-catalog) quote over the flat threshold — needs a manager's
 *  sign-off before the customer ever sees it, which this confirms inline. */
export function RaiseAdditionalWorkPanel({ api }: RaiseAdditionalWorkPanelProps) {
  const t = getTranslations();
  const [catalog, setCatalog] = useState<UpsellItem[]>([]);
  const [upsellItemId, setUpsellItemId] = useState("");
  const [customDescription, setCustomDescription] = useState("");
  const [price, setPrice] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const [result, setResult] = useState<{ requiresManagerApproval: boolean } | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .upsellCatalog()
      .then((items) => {
        if (!cancelled) setCatalog(items);
      })
      .catch(() => {
        if (!cancelled) setError("additionalWork.loadError");
      });
    return () => {
      cancelled = true;
    };
  }, [api]);

  const selected = catalog.find((c) => c.id === upsellItemId) ?? null;
  const priceNumber = Number(price);
  const canSubmit =
    !busy &&
    Number.isInteger(priceNumber) &&
    priceNumber > 0 &&
    (upsellItemId !== "" || customDescription.trim() !== "");

  async function submit() {
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      const outcome = await api.raise(
        upsellItemId !== ""
          ? { upsellItemId, quotedPricePaise: priceNumber }
          : { customDescription: customDescription.trim(), quotedPricePaise: priceNumber },
      );
      setResult(outcome);
    } catch {
      setError("additionalWork.raiseError");
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    return (
      <p role="status">
        {result.requiresManagerApproval ? t("additionalWork.pendingApproval") : t("additionalWork.submitted")}
      </p>
    );
  }

  return (
    <section aria-label={t("additionalWork.title")}>
      <h3>{t("additionalWork.title")}</h3>

      <label htmlFor="aw-item">{t("additionalWork.item")}</label>
      <select
        id="aw-item"
        value={upsellItemId}
        onChange={(e) => {
          setUpsellItemId(e.target.value);
          if (e.target.value) setCustomDescription("");
        }}
      >
        <option value="">{t("additionalWork.customOption")}</option>
        {catalog.map((item) => (
          <option key={item.id} value={item.id}>
            {upsellOptionLabel(item)}
          </option>
        ))}
      </select>

      {upsellItemId === "" ? (
        <>
          <label htmlFor="aw-description">{t("additionalWork.customDescription")}</label>
          <textarea
            id="aw-description"
            value={customDescription}
            onChange={(e) => setCustomDescription(e.target.value)}
          />
        </>
      ) : null}

      <label htmlFor="aw-price">{t("additionalWork.price")}</label>
      <input
        id="aw-price"
        inputMode="numeric"
        value={price}
        onChange={(e) => setPrice(e.target.value.replace(/\D/g, ""))}
      />
      {selected ? <p>{bandHintText(selected, t("additionalWork.bandHint"))}</p> : null}

      {error ? <p role="alert">{t(error)}</p> : null}

      <Button type="button" disabled={!canSubmit} onClick={() => void submit()}>
        {busy ? t("additionalWork.submitting") : t("additionalWork.submit")}
      </Button>
    </section>
  );
}
