import { describe, it, expect } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { createTRPCClient, TRPCClientError, type TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import type { AppRouter } from "@sayyed/api";
import type { CatalogItemView } from "../../components/catalog/catalog-view";
import { Providers } from "../../lib/providers";
import ServicesPage from "./page";

const fullDetail: CatalogItemView = {
  id: "svc_1",
  name: "Signature Detail",
  tier: "FULL_DETAILING",
  description: "",
  durationMinutes: 210,
  inclusions: [],
  samplePhotoStorageKeys: [],
  basePriceBySegment: { HATCHBACK: 250_000, SEDAN: 300_000, SUV: 380_000, LUXURY: 500_000 },
  active: true,
  createdAt: "2026-08-01T00:00:00Z",
  priceForSegment: null,
};

const expressWash: CatalogItemView = {
  ...fullDetail,
  id: "svc_2",
  name: "Express Wash",
  tier: "EXPRESS_WASH",
};

/** Terminating link that resolves each procedure via `responder`, no network. */
function mockLink(responder: (path: string, input: unknown) => unknown): TRPCLink<AppRouter> {
  return () =>
    ({ op }) =>
      observable((observer) => {
        Promise.resolve()
          .then(() => responder(op.path, op.input))
          .then(
            (data) => {
              observer.next({ result: { type: "data", data } });
              observer.complete();
            },
            (err: unknown) => {
              observer.error(TRPCClientError.from(err instanceof Error ? err : new Error(String(err))));
            }
          );
        return () => {};
      });
}

function renderPage(responder: (path: string, input: unknown) => unknown) {
  const client = createTRPCClient<AppRouter>({ links: [mockLink(responder)] });
  return render(
    <Providers client={client}>
      <ServicesPage />
    </Providers>
  );
}

describe("ServicesPage", () => {
  it("loads and lists catalog.list results", async () => {
    renderPage((path) => {
      if (path === "catalog.list") return [fullDetail, expressWash];
      throw new Error(`unexpected path: ${path}`);
    });

    expect(screen.getByRole("status")).toHaveTextContent(/loading/i);
    expect(await screen.findByRole("heading", { name: "Signature Detail" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Express Wash" })).toBeInTheDocument();
  });

  it("re-queries catalog.list with the chosen tier", async () => {
    const calls: unknown[] = [];
    renderPage((path, input) => {
      if (path !== "catalog.list") throw new Error(`unexpected path: ${path}`);
      calls.push(input);
      const tier = (input as { tier?: string } | undefined)?.tier;
      return tier === "EXPRESS_WASH" ? [expressWash] : [fullDetail, expressWash];
    });

    await screen.findByRole("heading", { name: "Signature Detail" });
    fireEvent.change(screen.getByLabelText(/filter by category/i), { target: { value: "EXPRESS_WASH" } });

    await waitFor(() => expect(screen.queryByRole("heading", { name: "Signature Detail" })).not.toBeInTheDocument());
    expect(await screen.findByRole("heading", { name: "Express Wash" })).toBeInTheDocument();
    expect(calls).toEqual([{}, { tier: "EXPRESS_WASH" }]);
  });

  it("surfaces a query failure as an alert", async () => {
    renderPage(() => {
      throw new Error("boom");
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not load services/i);
  });
});
