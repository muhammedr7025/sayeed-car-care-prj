"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { ServiceTier } from "@sayyed/types";
import { useTRPC, type RouterOutputs } from "../../lib/trpc";
import { ServiceBrowser } from "../../components/catalog/ServiceBrowser";

type CatalogListOutput = RouterOutputs["catalog"]["list"];

/** Tiered service browse page (PRD §8.3) — public, no sign-in required.
 *  Filtering re-queries `catalog.list` server-side; the browser component
 *  only renders the page it's handed. */
export default function ServicesPage() {
  const trpc = useTRPC();
  const [tier, setTier] = useState<ServiceTier | "ALL">("ALL");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery(
    trpc.catalog.list.queryOptions(tier === "ALL" ? {} : { tier })
  );
  const services: CatalogListOutput = data ?? [];

  return (
    <main className="portal">
      <h1>Services</h1>

      {isLoading ? <p role="status">Loading services…</p> : null}
      {error ? <p role="alert">Could not load services. Please try again.</p> : null}

      {!isLoading && !error ? (
        <ServiceBrowser
          services={services}
          tier={tier}
          onTierChange={(next) => {
            setTier(next);
            setSelectedId(null);
          }}
          selectedId={selectedId}
          onSelect={setSelectedId}
        />
      ) : null}
    </main>
  );
}
