import { describe, it, expect } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { createTRPCClient, TRPCClientError, type TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import type { AppRouter } from "@sayyed/api";
import { Providers } from "../lib/providers";
import { AdminConsole } from "./admin-console";
import { expectNoA11yViolations } from "../test/axe";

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
            },
          );
        return () => {};
      });
}

const service = {
  id: "svc_1",
  name: "Full Detailing",
  tier: "FULL_DETAILING",
  description: "",
  durationMinutes: 180,
  inclusions: [],
  samplePhotoStorageKeys: [],
  basePriceBySegment: { HATCHBACK: 300_000, SEDAN: 350_000, SUV: 400_000, LUXURY: 500_000 },
  active: true,
  createdAt: "2026-08-01T00:00:00.000Z",
};
const rule = { id: "pr_1", kind: "ZONE_SURCHARGE", zoneId: "z1", amountPaise: 15_000, active: true };

function baseResponder(overrides: Record<string, unknown> = {}) {
  const calls: { path: string; input: unknown }[] = [];
  const responder = (path: string, input: unknown) => {
    calls.push({ path, input });
    if (path in overrides) return (overrides as Record<string, (i: unknown) => unknown>)[path]!(input);
    switch (path) {
      case "admin.catalogServices":
        return [service];
      case "admin.catalogAddOns":
        return [{ id: "ao_1", name: "Pet hair", description: "", pricePaise: 40_000, active: true }];
      case "admin.priceRules":
        return [rule];
      case "admin.auditLog":
        return [
          { id: "a1", actorId: "u1", action: "priceRule.update", entityType: "PriceRule", entityId: "pr_1", before: null, after: null, createdAt: "2026-08-27T10:00:00.000Z" },
        ];
      case "admin.upsellItems":
        return [];
      case "admin.subscriptionPlans":
        return [];
      case "admin.campaigns":
        return [];
      case "admin.retentionCurve":
        return [];
      case "nps.score":
        return { promoters: 0, passives: 0, detractors: 0, npsScore: 0 };
      case "admin.demandForecast":
        return [];
      case "claim.adminQueue":
        return [];
      case "admin.updateService":
      case "admin.updatePriceRule":
      case "admin.createAddOn":
      case "admin.createZone":
      case "admin.revenue":
      case "admin.createUpsellItem":
      case "admin.updateUpsellItem":
      case "admin.createSubscriptionPlan":
      case "admin.updateSubscriptionPlan":
        return {};
      default:
        throw new Error(`unexpected path: ${path}`);
    }
  };
  return { responder, calls };
}

function renderConsole(responder: (p: string, i: unknown) => unknown) {
  const client = createTRPCClient<AppRouter>({ links: [mockLink(responder)] });
  return render(
    <Providers client={client}>
      <AdminConsole />
    </Providers>,
  );
}

describe("AdminConsole", () => {
  it("renders every section and lists the catalog", async () => {
    const { responder } = baseResponder();
    renderConsole(responder);
    expect(screen.getByRole("heading", { name: /service catalog/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /pricing rules/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /zones & societies/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^revenue$/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /staff accounts/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /upsell catalog/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /subscription plans/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^campaigns$/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^retention$/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^nps$/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /demand forecast/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /damage claims/i })).toBeInTheDocument();
    expect(await screen.findByText(/Full Detailing/)).toBeInTheDocument();
  });

  it("retires a service through admin.updateService", async () => {
    const { responder, calls } = baseResponder();
    renderConsole(responder);
    fireEvent.click(await screen.findByRole("button", { name: /retire/i }));
    await waitFor(() =>
      expect(calls.find((c) => c.path === "admin.updateService")?.input).toEqual({
        id: "svc_1",
        patch: { active: false },
      }),
    );
  });

  it("adds an add-on through admin.createAddOn", async () => {
    const { responder, calls } = baseResponder();
    renderConsole(responder);
    const catalogRegion = await screen.findByRole("region", { name: /service catalog/i });
    fireEvent.change(within(catalogRegion).getByLabelText(/add-on name/i), { target: { value: "Engine bay" } });
    fireEvent.change(within(catalogRegion).getByLabelText(/price \(paise\)/i), { target: { value: "50000" } });
    fireEvent.click(within(catalogRegion).getByRole("button", { name: /add add-on/i }));
    await waitFor(() =>
      expect(calls.find((c) => c.path === "admin.createAddOn")?.input).toMatchObject({
        name: "Engine bay",
        pricePaise: 50000,
      }),
    );
  });

  it("toggles a pricing rule through admin.updatePriceRule", async () => {
    const { responder, calls } = baseResponder();
    renderConsole(responder);
    fireEvent.click(await screen.findByRole("button", { name: /deactivate/i }));
    await waitFor(() =>
      expect(calls.find((c) => c.path === "admin.updatePriceRule")?.input).toEqual({
        id: "pr_1",
        patch: { active: false },
      }),
    );
  });

  it("creates a zone from the geofence textarea", async () => {
    const { responder, calls } = baseResponder();
    renderConsole(responder);
    fireEvent.change(screen.getByLabelText(/zone name/i), { target: { value: "Indiranagar" } });
    fireEvent.change(screen.getByLabelText(/hub id/i), { target: { value: "hub_1" } });
    fireEvent.click(screen.getByRole("button", { name: /create zone/i }));
    await waitFor(() => {
      const call = calls.find((c) => c.path === "admin.createZone");
      expect(call?.input).toMatchObject({ name: "Indiranagar", hubId: "hub_1" });
      expect((call?.input as { geofence: unknown[] }).geofence).toHaveLength(3);
    });
  });

  it("omits schedulingConfig entirely when no override fields are filled in (CITY-3)", async () => {
    const { responder, calls } = baseResponder();
    renderConsole(responder);
    fireEvent.change(screen.getByLabelText(/zone name/i), { target: { value: "Indiranagar" } });
    fireEvent.change(screen.getByLabelText(/hub id/i), { target: { value: "hub_1" } });
    fireEvent.click(screen.getByRole("button", { name: /create zone/i }));
    await waitFor(() => {
      const call = calls.find((c) => c.path === "admin.createZone");
      expect(call?.input).not.toHaveProperty("schedulingConfig");
    });
  });

  it("passes a UTC offset override through to admin.createZone (CITY-3)", async () => {
    const { responder, calls } = baseResponder();
    renderConsole(responder);
    fireEvent.change(screen.getByLabelText(/zone name/i), { target: { value: "Kochi" } });
    fireEvent.change(screen.getByLabelText(/hub id/i), { target: { value: "hub_kochi" } });
    fireEvent.change(screen.getByLabelText(/utc offset/i), { target: { value: "330" } });
    fireEvent.click(screen.getByRole("button", { name: /create zone/i }));
    await waitFor(() => {
      const call = calls.find((c) => c.path === "admin.createZone");
      expect(call?.input).toMatchObject({ schedulingConfig: { utcOffsetMinutes: 330 } });
    });
  });

  it("queries revenue once a date range is set", async () => {
    const { responder, calls } = baseResponder({
      "admin.revenue": () => ({
        totalPaise: 1_200_000,
        bookingCount: 4,
        byZone: [{ key: "z1", totalPaise: 1_200_000, bookingCount: 4 }],
        byService: [{ key: "svc_1", totalPaise: 1_200_000, bookingCount: 4 }],
      }),
    });
    renderConsole(responder);
    const region = screen.getByRole("region", { name: /^revenue$/i });
    fireEvent.change(within(region).getByLabelText(/^from$/i), { target: { value: "2026-08-01" } });
    fireEvent.change(within(region).getByLabelText(/^to$/i), { target: { value: "2026-08-28" } });
    await waitFor(() => expect(calls.some((c) => c.path === "admin.revenue")).toBe(true));
    expect(await screen.findByText(/across 4 bookings/i)).toBeInTheDocument();
  });

  it("creates a staff account through admin.createStaffAccount", async () => {
    const { responder, calls } = baseResponder({
      "admin.createStaffAccount": () => ({ id: "usr_9", role: "worker", fullName: "Asha Rao", phone: "+919886100000", zoneIds: [], verified: true, createdAt: "2026-08-28T00:00:00Z" }),
    });
    renderConsole(responder);
    fireEvent.change(screen.getByLabelText(/phone \(\+91/i), { target: { value: "+919886100000" } });
    fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: "Asha Rao" } });
    fireEvent.click(screen.getByRole("button", { name: /^create account$/i }));
    await waitFor(() =>
      expect(calls.find((c) => c.path === "admin.createStaffAccount")?.input).toMatchObject({
        phone: "+919886100000",
        fullName: "Asha Rao",
        role: "worker",
      }),
    );
    expect(await screen.findByText(/usr_9 created/i)).toBeInTheDocument();
  });

  it("changes a role/zone assignment through admin.updateStaffRole", async () => {
    const { responder, calls } = baseResponder({
      "admin.updateStaffRole": () => ({ id: "usr_9", role: "manager", fullName: "Asha Rao", phone: "+919886100000", zoneIds: ["z1"], verified: true, createdAt: "2026-08-28T00:00:00Z" }),
    });
    renderConsole(responder);
    fireEvent.change(screen.getByLabelText(/user id/i), { target: { value: "usr_9" } });
    fireEvent.change(screen.getByLabelText(/^new zone ids/i), { target: { value: "z1" } });
    fireEvent.click(screen.getByRole("button", { name: /^update account$/i }));
    await waitFor(() =>
      expect(calls.find((c) => c.path === "admin.updateStaffRole")?.input).toEqual({
        userId: "usr_9",
        role: "manager",
        zoneIds: ["z1"],
      }),
    );
    expect(await screen.findByText(/account updated/i)).toBeInTheDocument();
  });

  it("adds an upsell item through admin.createUpsellItem", async () => {
    const { responder, calls } = baseResponder({
      "admin.createUpsellItem": () => ({ id: "up_1", name: "Ceramic spot treatment", description: "", minPricePaise: 50_000, maxPricePaise: 150_000, active: true, createdAt: "2026-08-28T00:00:00Z" }),
    });
    renderConsole(responder);
    const upsellRegion = await screen.findByRole("region", { name: /upsell catalog/i });
    fireEvent.change(within(upsellRegion).getByLabelText(/^name$/i), { target: { value: "Ceramic spot treatment" } });
    fireEvent.change(within(upsellRegion).getByLabelText(/minimum price/i), { target: { value: "50000" } });
    fireEvent.change(within(upsellRegion).getByLabelText(/maximum price/i), { target: { value: "150000" } });
    fireEvent.click(within(upsellRegion).getByRole("button", { name: /^add upsell item$/i }));
    await waitFor(() =>
      expect(calls.find((c) => c.path === "admin.createUpsellItem")?.input).toMatchObject({
        name: "Ceramic spot treatment",
        minPricePaise: 50000,
        maxPricePaise: 150000,
      }),
    );
  });

  it("retires an upsell item through admin.updateUpsellItem", async () => {
    const { responder, calls } = baseResponder({
      "admin.upsellItems": () => [{ id: "up_1", name: "Ceramic spot treatment", description: "", minPricePaise: 50_000, maxPricePaise: 150_000, active: true, createdAt: "2026-08-28T00:00:00Z" }],
    });
    renderConsole(responder);
    const upsellRegion = screen.getByRole("region", { name: /upsell catalog/i });
    fireEvent.click(await within(upsellRegion).findByRole("button", { name: /^retire$/i }));
    await waitFor(() =>
      expect(calls.find((c) => c.path === "admin.updateUpsellItem")?.input).toEqual({
        id: "up_1",
        patch: { active: false },
      }),
    );
  });

  it("adds a subscription plan through admin.createSubscriptionPlan (SUB-7)", async () => {
    const { responder, calls } = baseResponder({
      "admin.createSubscriptionPlan": () => ({
        id: "plan_1",
        name: "Monthly Shine",
        cadence: "MONTHLY",
        includedCredits: 4,
        pricePaise: 500_00,
        active: true,
        createdAt: "2026-08-28T00:00:00Z",
      }),
    });
    renderConsole(responder);
    const region = await screen.findByRole("region", { name: /subscription plans/i });
    fireEvent.change(within(region).getByLabelText(/^name$/i), { target: { value: "Monthly Shine" } });
    fireEvent.change(within(region).getByLabelText(/cadence/i), { target: { value: "MONTHLY" } });
    fireEvent.change(within(region).getByLabelText(/included credits/i), { target: { value: "4" } });
    fireEvent.change(within(region).getByLabelText(/price \(paise\)/i), { target: { value: "50000" } });
    fireEvent.click(within(region).getByRole("button", { name: /^add plan$/i }));
    await waitFor(() =>
      expect(calls.find((c) => c.path === "admin.createSubscriptionPlan")?.input).toMatchObject({
        name: "Monthly Shine",
        cadence: "MONTHLY",
        includedCredits: 4,
        pricePaise: 50000,
      }),
    );
  });

  it("retires a subscription plan through admin.updateSubscriptionPlan (SUB-7)", async () => {
    const { responder, calls } = baseResponder({
      "admin.subscriptionPlans": () => [
        { id: "plan_1", name: "Monthly Shine", cadence: "MONTHLY", includedCredits: 4, pricePaise: 500_00, active: true, createdAt: "2026-08-28T00:00:00Z" },
      ],
    });
    renderConsole(responder);
    const region = screen.getByRole("region", { name: /subscription plans/i });
    fireEvent.click(await within(region).findByRole("button", { name: /^retire$/i }));
    await waitFor(() =>
      expect(calls.find((c) => c.path === "admin.updateSubscriptionPlan")?.input).toEqual({
        id: "plan_1",
        patch: { active: false },
      }),
    );
  });

  it("shows a live segment count as the segment builder changes (MKT-4)", async () => {
    const { responder, calls } = baseResponder({
      "admin.campaignSegmentCount": ({ segmentFilter }: { segmentFilter: Record<string, unknown> }) =>
        segmentFilter.vehicleSegment === "SUV" ? { count: 7 } : { count: 0 },
    });
    renderConsole(responder);
    const region = await screen.findByRole("region", { name: /campaigns/i });

    fireEvent.change(within(region).getByLabelText(/vehicle segment/i), { target: { value: "SUV" } });
    expect(await within(region).findByText(/7.*matching/i)).toBeInTheDocument();
    expect(calls.some((c) => c.path === "admin.campaignSegmentCount")).toBe(true);
  });

  it("creates a campaign from the built segment through admin.createCampaign", async () => {
    const { responder, calls } = baseResponder({
      "admin.campaignSegmentCount": () => ({ count: 3 }),
      "admin.createCampaign": () => ({
        id: "camp_1",
        name: "Win back SUVs",
        segmentFilter: { vehicleSegment: "SUV" },
        messageBody: "Come back!",
        createdAt: "2026-08-28T00:00:00Z",
      }),
    });
    renderConsole(responder);
    const region = await screen.findByRole("region", { name: /campaigns/i });

    fireEvent.change(within(region).getByLabelText(/vehicle segment/i), { target: { value: "SUV" } });
    fireEvent.change(within(region).getByLabelText(/campaign name/i), { target: { value: "Win back SUVs" } });
    fireEvent.change(within(region).getByLabelText(/message/i), { target: { value: "Come back!" } });
    fireEvent.click(within(region).getByRole("button", { name: /^create campaign$/i }));

    await waitFor(() =>
      expect(calls.find((c) => c.path === "admin.createCampaign")?.input).toMatchObject({
        name: "Win back SUVs",
        messageBody: "Come back!",
        segmentFilter: { vehicleSegment: "SUV" },
      }),
    );
  });

  it("sends a campaign through admin.sendCampaign and shows the result", async () => {
    const { responder, calls } = baseResponder({
      "admin.campaigns": () => [
        { id: "camp_1", name: "Win back SUVs", segmentFilter: { vehicleSegment: "SUV" }, messageBody: "Come back!", createdAt: "2026-08-28T00:00:00Z" },
      ],
      "admin.sendCampaign": () => ({ matched: 3, sent: 3, skipped: 0 }),
    });
    renderConsole(responder);
    const region = await screen.findByRole("region", { name: /campaigns/i });

    fireEvent.click(await within(region).findByRole("button", { name: /^send$/i }));
    await waitFor(() =>
      expect(calls.find((c) => c.path === "admin.sendCampaign")?.input).toEqual({ campaignId: "camp_1" }),
    );
    expect(await within(region).findByText(/sent.*3/i)).toBeInTheDocument();
  });

  it("renders the retention curve", async () => {
    const { responder } = baseResponder({
      "admin.retentionCurve": () => [
        {
          cohortMonth: "2026-06",
          cohortSize: 10,
          curve: [
            { monthsSinceSignup: 0, retainedPct: 100, cohortSize: 10 },
            { monthsSinceSignup: 1, retainedPct: 60, cohortSize: 10 },
          ],
        },
      ],
    });
    renderConsole(responder);
    const region = await screen.findByRole("region", { name: /retention/i });
    expect(await within(region).findByText(/2026-06/)).toBeInTheDocument();
    expect(within(region).getByText(/60/)).toBeInTheDocument();
  });

  it("shows the NPS score once a date range is chosen", async () => {
    const { responder, calls } = baseResponder({
      "nps.score": ({ zoneId, from, to }: { zoneId?: string; from: string; to: string }) => {
        expect(from).toBe("2026-08-01T00:00:00+05:30");
        expect(to).toBe("2026-08-28T00:00:00+05:30");
        expect(zoneId).toBeUndefined();
        return { promoters: 5, passives: 2, detractors: 3, npsScore: 20 };
      },
    });
    renderConsole(responder);
    const region = await screen.findByRole("region", { name: /^nps$/i });
    fireEvent.change(within(region).getByLabelText(/^from$/i), { target: { value: "2026-08-01" } });
    fireEvent.change(within(region).getByLabelText(/^to$/i), { target: { value: "2026-08-28" } });
    expect(await within(region).findByText(/20/)).toBeInTheDocument();
    expect(calls.some((c) => c.path === "nps.score")).toBe(true);
  });

  it("shows a zone's forecast and re-fetches when the zone id changes", async () => {
    const { responder, calls } = baseResponder({
      "admin.demandForecast": ({ zoneId }: { zoneId: string }) => [
        { date: "2026-08-23", forecastCount: zoneId === "z1" ? 4 : 9 },
      ],
    });
    renderConsole(responder);
    const region = await screen.findByRole("region", { name: /demand forecast/i });

    fireEvent.change(within(region).getByLabelText(/zone id/i), { target: { value: "z1" } });
    expect(await within(region).findByText(/4/)).toBeInTheDocument();

    fireEvent.change(within(region).getByLabelText(/zone id/i), { target: { value: "z2" } });
    expect(await within(region).findByText(/9/)).toBeInTheDocument();
    expect(calls.filter((c) => c.path === "admin.demandForecast")).toHaveLength(2);
  });

  it("approves a claim with a compensation amount through resolve + compensate", async () => {
    const claim = {
      id: "claim_1",
      bookingId: "bk_1",
      description: "Scratch on the rear bumper",
      status: "UNDER_REVIEW",
      managerRecommendsApprove: true,
    };
    let approved = false;
    const { responder, calls } = baseResponder({
      "claim.adminQueue": () => (approved ? [] : [claim]),
      "claim.resolve": () => {
        approved = true;
        return { ...claim, status: "APPROVED", compensationPaise: 50_000 };
      },
      "claim.compensate": () => ({ ...claim, status: "COMPENSATED" }),
    });
    renderConsole(responder);
    const region = await screen.findByRole("region", { name: /damage claims/i });
    expect(await within(region).findByText(/Scratch on the rear bumper/)).toBeInTheDocument();
    expect(within(region).getByText(/manager recommends approve/i)).toBeInTheDocument();

    fireEvent.change(within(region).getByLabelText(/compensation/i), { target: { value: "500" } });
    fireEvent.click(within(region).getByRole("button", { name: /approve & pay/i }));

    await waitFor(() =>
      expect(calls.find((c) => c.path === "claim.resolve")?.input).toEqual({
        claimId: "claim_1",
        approve: true,
        compensationPaise: 50_000,
      }),
    );
    expect(calls.some((c) => c.path === "claim.compensate")).toBe(true);
    expect(await within(region).findByText(/nothing awaiting a decision/i)).toBeInTheDocument();
  });

  it("rejects a claim through claim.resolve", async () => {
    const claim = {
      id: "claim_1",
      bookingId: "bk_1",
      description: "Scratch on the rear bumper",
      status: "UNDER_REVIEW",
      managerRecommendsApprove: false,
    };
    let rejected = false;
    const { responder, calls } = baseResponder({
      "claim.adminQueue": () => (rejected ? [] : [claim]),
      "claim.resolve": () => {
        rejected = true;
        return { ...claim, status: "REJECTED", compensationPaise: null };
      },
    });
    renderConsole(responder);
    const region = await screen.findByRole("region", { name: /damage claims/i });
    fireEvent.click(await within(region).findByRole("button", { name: /^reject$/i }));

    await waitFor(() =>
      expect(calls.find((c) => c.path === "claim.resolve")?.input).toEqual({ claimId: "claim_1", approve: false }),
    );
    expect(calls.some((c) => c.path === "claim.compensate")).toBe(false);
    expect(await within(region).findByText(/nothing awaiting a decision/i)).toBeInTheDocument();
  });

  it("has no accessibility violations across every section", async () => {
    const { responder } = baseResponder();
    const { container } = renderConsole(responder);
    expect(await screen.findByText(/Full Detailing/)).toBeInTheDocument();
    await screen.findByRole("region", { name: /demand forecast/i });
    await screen.findByRole("region", { name: /damage claims/i });
    await expectNoA11yViolations(container);
  });
});
