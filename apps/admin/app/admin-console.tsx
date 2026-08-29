"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "@sayyed/ui";
import { useTRPC } from "../lib/trpc";

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN")}`;
const SEGMENTS = ["HATCHBACK", "SEDAN", "SUV", "LUXURY"] as const;
const SUBSCRIPTION_CADENCES = ["MONTHLY", "QUARTERLY"] as const;
const CUSTOMER_SUBSCRIPTION_STATUSES = ["ACTIVE", "PAUSED", "CANCELLED", "NONE"] as const;
const STAFF_ROLES = ["worker", "manager", "admin", "super_admin"] as const;
const parseZoneIds = (raw: string): string[] =>
  raw
    .split(",")
    .map((z) => z.trim())
    .filter(Boolean);

/**
 * Admin control plane (ADM-1/2/4/5). Every section reads and writes the same
 * repos the customer/booking flows use — no cache — so a catalog or pricing
 * edit here lands on the next quote. Every mutation is audit-logged server-side.
 */
export function AdminConsole() {
  return (
    <main className="portal">
      <h1>Admin Portal</h1>
      <CatalogSection />
      <PricingRulesSection />
      <ZonesSection />
      <RevenueSection />
      <StaffSection />
      <UpsellSection />
      <SubscriptionPlansSection />
      <CampaignsSection />
      <RetentionSection />
      <NpsSection />
      <DemandForecastSection />
      <ClaimsSection />
    </main>
  );
}

// --- ADM-1: service catalog + add-ons ---------------------------------------

function CatalogSection() {
  const trpc = useTRPC();
  const services = useQuery(trpc.admin.catalogServices.queryOptions());
  const addOns = useQuery(trpc.admin.catalogAddOns.queryOptions());
  const updateService = useMutation(trpc.admin.updateService.mutationOptions());
  const createAddOn = useMutation(trpc.admin.createAddOn.mutationOptions());

  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const priceNum = Number(price);
  const canAdd = name.trim() !== "" && price !== "" && Number.isInteger(priceNum) && priceNum > 0;

  return (
    <section aria-label="Service catalog">
      <h2>Service catalog</h2>
      {services.isLoading ? <p role="status">Loading services…</p> : null}
      {services.error ? <p role="alert">Could not load services.</p> : null}
      {services.data ? (
        <table>
          <thead>
            <tr>
              <th>Service</th>
              <th>Tier</th>
              {SEGMENTS.map((s) => (
                <th key={s}>{s}</th>
              ))}
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {services.data.map((svc) => (
              <tr key={svc.id}>
                <td>{svc.name}</td>
                <td>{svc.tier}</td>
                {SEGMENTS.map((s) => (
                  <td key={s}>{rupees(svc.basePriceBySegment[s])}</td>
                ))}
                <td>{svc.active ? "Active" : "Retired"}</td>
                <td>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={async () => {
                      await updateService.mutateAsync({ id: svc.id, patch: { active: !svc.active } });
                      await services.refetch();
                    }}
                  >
                    {svc.active ? "Retire" : "Reinstate"}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      <h3>Add-ons</h3>
      {addOns.data ? (
        <ul aria-label="Add-ons">
          {addOns.data.map((a) => (
            <li key={a.id}>
              {a.name} · {rupees(a.pricePaise)} · {a.active ? "active" : "retired"}
            </li>
          ))}
        </ul>
      ) : null}

      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!canAdd) return;
          await createAddOn.mutateAsync({
            name: name.trim(),
            description: "",
            pricePaise: priceNum,
            active: true,
          });
          setName("");
          setPrice("");
          await addOns.refetch();
        }}
      >
        <label htmlFor="addon-name">Add-on name</label>
        <input id="addon-name" value={name} onChange={(e) => setName(e.target.value)} />
        <label htmlFor="addon-price">Price (paise)</label>
        <input
          id="addon-price"
          inputMode="numeric"
          value={price}
          onChange={(e) => setPrice(e.target.value.replace(/\D/g, ""))}
        />
        <Button type="submit" disabled={!canAdd}>
          Add add-on
        </Button>
      </form>
    </section>
  );
}

// --- ADM-2: dynamic pricing rules + audit log -----------------------------

function PricingRulesSection() {
  const trpc = useTRPC();
  const rules = useQuery(trpc.admin.priceRules.queryOptions());
  const auditLog = useQuery(trpc.admin.auditLog.queryOptions({ limit: 20 }));
  const updateRule = useMutation(trpc.admin.updatePriceRule.mutationOptions());

  return (
    <section aria-label="Pricing rules">
      <h2>Pricing rules</h2>
      {rules.isLoading ? <p role="status">Loading pricing rules…</p> : null}
      {rules.data ? (
        <table>
          <thead>
            <tr>
              <th>Kind</th>
              <th>Detail</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rules.data.map((rule) => (
              <tr key={rule.id}>
                <td>{rule.kind}</td>
                <td>{ruleDetail(rule)}</td>
                <td>{rule.active ? "Active" : "Inactive"}</td>
                <td>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={async () => {
                      await updateRule.mutateAsync({ id: rule.id, patch: { active: !rule.active } });
                      await rules.refetch();
                      await auditLog.refetch();
                    }}
                  >
                    {rule.active ? "Deactivate" : "Activate"}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      <h3>Recent changes</h3>
      {auditLog.data ? (
        <ol aria-label="Audit log">
          {auditLog.data.map((entry) => (
            <li key={entry.id}>
              {entry.action} · {entry.entityType} {entry.entityId} ·{" "}
              {new Date(entry.createdAt).toLocaleString("en-IN")}
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}

function ruleDetail(rule: {
  kind: string;
  amountPaise?: number;
  percentOff?: number | null;
  amountOffPaise?: number | null;
  zoneId?: string;
  code?: string;
}): string {
  if (rule.amountPaise != null) return rupees(rule.amountPaise);
  if (rule.percentOff != null) return `${rule.percentOff}% off`;
  if (rule.amountOffPaise != null) return `${rupees(rule.amountOffPaise)} off`;
  return rule.code ?? "—";
}

// --- ADM-4: zones & societies -------------------------------------------------

function ZonesSection() {
  const trpc = useTRPC();
  const createZone = useMutation(trpc.admin.createZone.mutationOptions());
  const createSociety = useMutation(trpc.admin.createSociety.mutationOptions());
  const [zoneName, setZoneName] = useState("");
  const [hubId, setHubId] = useState("");
  const [fence, setFence] = useState("12.90,77.55\n12.99,77.55\n12.99,77.65");
  const [utcOffsetMinutes, setUtcOffsetMinutes] = useState("");
  const [dayStart, setDayStart] = useState("");
  const [dayEnd, setDayEnd] = useState("");
  const [zoneDone, setZoneDone] = useState<string | null>(null);
  const [zoneErr, setZoneErr] = useState<string | null>(null);

  const points = fence
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split(",");
      return { lat: Number((parts[0] ?? "").trim()), lng: Number((parts[1] ?? "").trim()) };
    });
  const fenceValid = points.length >= 3 && points.every((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
  const canCreateZone = zoneName.trim() !== "" && hubId.trim() !== "" && fenceValid;

  return (
    <section aria-label="Zones and societies">
      <h2>Zones &amp; societies</h2>

      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!canCreateZone) return;
          setZoneErr(null);
          // CITY-3 — every override field is optional; omit the whole
          // `schedulingConfig` object (not an empty one) when nothing was
          // filled in, so a zone with no overrides is indistinguishable
          // from one created before this ticket existed.
          const schedulingConfig: Record<string, unknown> = {
            ...(utcOffsetMinutes.trim() ? { utcOffsetMinutes: Number(utcOffsetMinutes) } : {}),
            ...(dayStart.trim() ? { dayStart: dayStart.trim() } : {}),
            ...(dayEnd.trim() ? { dayEnd: dayEnd.trim() } : {}),
          };
          try {
            const zone = await createZone.mutateAsync({
              name: zoneName.trim(),
              hubId: hubId.trim(),
              geofence: points,
              ...(Object.keys(schedulingConfig).length > 0 ? { schedulingConfig } : {}),
            });
            setZoneDone(zone.id);
            setZoneName("");
          } catch (err) {
            setZoneErr(err instanceof Error ? err.message : "Could not create the zone.");
          }
        }}
      >
        <label htmlFor="zone-name">Zone name</label>
        <input id="zone-name" value={zoneName} onChange={(e) => setZoneName(e.target.value)} />
        <label htmlFor="zone-hub">Hub id</label>
        <input id="zone-hub" value={hubId} onChange={(e) => setHubId(e.target.value)} />
        <label htmlFor="zone-fence">Geofence (one &quot;lat,lng&quot; per line, min 3)</label>
        <textarea id="zone-fence" value={fence} onChange={(e) => setFence(e.target.value)} />

        <h3>Scheduling override (optional — a new city&apos;s timezone or hours)</h3>
        <label htmlFor="zone-utc-offset">UTC offset (minutes)</label>
        <input
          id="zone-utc-offset"
          inputMode="numeric"
          value={utcOffsetMinutes}
          onChange={(e) => setUtcOffsetMinutes(e.target.value.replace(/[^-\d]/g, ""))}
        />
        <label htmlFor="zone-day-start">Day start (HH:MM)</label>
        <input id="zone-day-start" value={dayStart} onChange={(e) => setDayStart(e.target.value)} />
        <label htmlFor="zone-day-end">Day end (HH:MM)</label>
        <input id="zone-day-end" value={dayEnd} onChange={(e) => setDayEnd(e.target.value)} />

        {zoneErr ? <p role="alert">{zoneErr}</p> : null}
        {zoneDone ? <p role="status">Zone {zoneDone} created.</p> : null}
        <Button type="submit" disabled={!canCreateZone}>
          Create zone
        </Button>
      </form>

      <SocietyForm
        onCreate={(input) => createSociety.mutateAsync(input)}
      />
    </section>
  );
}

function SocietyForm({
  onCreate,
}: {
  onCreate: (input: {
    name: string;
    zoneId: string;
    line: string;
    pincode: string;
    geo: { lat: number; lng: number };
  }) => Promise<unknown>;
}) {
  const [name, setName] = useState("");
  const [zoneId, setZoneId] = useState("");
  const [line, setLine] = useState("");
  const [pincode, setPincode] = useState("");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const latN = Number(lat);
  const lngN = Number(lng);
  const canCreate =
    name.trim() !== "" &&
    zoneId.trim() !== "" &&
    line.trim() !== "" &&
    /^\d{6}$/.test(pincode) &&
    Number.isFinite(latN) &&
    Number.isFinite(lngN);

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!canCreate) return;
        setErr(null);
        try {
          await onCreate({ name: name.trim(), zoneId: zoneId.trim(), line: line.trim(), pincode, geo: { lat: latN, lng: lngN } });
          setDone(true);
          setName("");
        } catch (error) {
          setErr(error instanceof Error ? error.message : "Could not add the society.");
        }
      }}
    >
      <h3>Add a society</h3>
      <label htmlFor="soc-name">Name</label>
      <input id="soc-name" value={name} onChange={(e) => setName(e.target.value)} />
      <label htmlFor="soc-zone">Zone id</label>
      <input id="soc-zone" value={zoneId} onChange={(e) => setZoneId(e.target.value)} />
      <label htmlFor="soc-line">Address line</label>
      <input id="soc-line" value={line} onChange={(e) => setLine(e.target.value)} />
      <label htmlFor="soc-pin">Pincode</label>
      <input
        id="soc-pin"
        inputMode="numeric"
        value={pincode}
        onChange={(e) => setPincode(e.target.value.replace(/\D/g, "").slice(0, 6))}
      />
      <label htmlFor="soc-lat">Latitude</label>
      <input id="soc-lat" inputMode="decimal" value={lat} onChange={(e) => setLat(e.target.value)} />
      <label htmlFor="soc-lng">Longitude</label>
      <input id="soc-lng" inputMode="decimal" value={lng} onChange={(e) => setLng(e.target.value)} />
      {err ? <p role="alert">{err}</p> : null}
      {done ? <p role="status">Society added.</p> : null}
      <Button type="submit" disabled={!canCreate}>
        Add society
      </Button>
    </form>
  );
}

// --- ADM-5: revenue dashboard ----------------------------------------------

function RevenueSection() {
  const trpc = useTRPC();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const range = from && to ? { from: `${from}T00:00:00+05:30`, to: `${to}T00:00:00+05:30` } : null;
  const revenue = useQuery({
    ...trpc.admin.revenue.queryOptions(range ?? { from: "", to: "" }),
    enabled: range != null,
  });

  return (
    <section aria-label="Revenue">
      <h2>Revenue</h2>
      <label htmlFor="rev-from">From</label>
      <input id="rev-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
      <label htmlFor="rev-to">To</label>
      <input id="rev-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />

      {revenue.isLoading ? <p role="status">Loading revenue…</p> : null}
      {revenue.error ? <p role="alert">{revenue.error.message}</p> : null}
      {revenue.data ? (
        <>
          <p>
            <strong>{rupees(revenue.data.totalPaise)}</strong> across {revenue.data.bookingCount} bookings
          </p>
          <h3>By zone</h3>
          <table>
            <tbody>
              {revenue.data.byZone.map((b) => (
                <tr key={b.key}>
                  <td>{b.key}</td>
                  <td>{rupees(b.totalPaise)}</td>
                  <td>{b.bookingCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3>By service</h3>
          <table>
            <tbody>
              {revenue.data.byService.map((b) => (
                <tr key={b.key}>
                  <td>{b.key}</td>
                  <td>{rupees(b.totalPaise)}</td>
                  <td>{b.bookingCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : null}
    </section>
  );
}

// --- ADM-6: RBAC — staff accounts, zone assignment, role changes -----------

function StaffSection() {
  const trpc = useTRPC();
  const createStaff = useMutation(trpc.admin.createStaffAccount.mutationOptions());
  const updateRole = useMutation(trpc.admin.updateStaffRole.mutationOptions());

  const [phone, setPhone] = useState("");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState<(typeof STAFF_ROLES)[number]>("worker");
  const [zoneIds, setZoneIds] = useState("");
  const [createErr, setCreateErr] = useState<string | null>(null);
  const [createdId, setCreatedId] = useState<string | null>(null);

  const canCreate = /^\+91[6-9]\d{9}$/.test(phone) && fullName.trim() !== "";

  const [userId, setUserId] = useState("");
  const [newRole, setNewRole] = useState<(typeof STAFF_ROLES)[number]>("manager");
  const [newZoneIds, setNewZoneIds] = useState("");
  const [updateErr, setUpdateErr] = useState<string | null>(null);
  const [updateOk, setUpdateOk] = useState(false);

  return (
    <section aria-label="Staff accounts">
      <h2>Staff accounts</h2>

      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!canCreate) return;
          setCreateErr(null);
          setCreatedId(null);
          try {
            const created = await createStaff.mutateAsync({
              phone,
              fullName: fullName.trim(),
              role,
              zoneIds: parseZoneIds(zoneIds),
            });
            setCreatedId(created.id);
            setPhone("");
            setFullName("");
            setZoneIds("");
          } catch (err) {
            setCreateErr(err instanceof Error ? err.message : "Could not create this account.");
          }
        }}
      >
        <h3>Create a staff account</h3>
        <label htmlFor="staff-phone">Phone (+91XXXXXXXXXX)</label>
        <input id="staff-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
        <label htmlFor="staff-name">Full name</label>
        <input id="staff-name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
        <label htmlFor="staff-role">Role</label>
        <select id="staff-role" value={role} onChange={(e) => setRole(e.target.value as (typeof STAFF_ROLES)[number])}>
          {STAFF_ROLES.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        {role === "manager" ? (
          <>
            <label htmlFor="staff-zones">Zone ids (comma-separated)</label>
            <input id="staff-zones" value={zoneIds} onChange={(e) => setZoneIds(e.target.value)} />
          </>
        ) : null}
        {createErr ? <p role="alert">{createErr}</p> : null}
        {createdId ? <p role="status">Account {createdId} created.</p> : null}
        <Button type="submit" disabled={!canCreate}>
          Create account
        </Button>
      </form>

      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (userId.trim() === "") return;
          setUpdateErr(null);
          setUpdateOk(false);
          try {
            await updateRole.mutateAsync({
              userId: userId.trim(),
              role: newRole,
              zoneIds: newRole === "manager" ? parseZoneIds(newZoneIds) : undefined,
            });
            setUpdateOk(true);
          } catch (err) {
            setUpdateErr(err instanceof Error ? err.message : "Could not update this account.");
          }
        }}
      >
        <h3>Change a role or zone assignment</h3>
        <label htmlFor="role-user-id">User id</label>
        <input id="role-user-id" value={userId} onChange={(e) => setUserId(e.target.value)} />
        <label htmlFor="role-new-role">New role</label>
        <select
          id="role-new-role"
          value={newRole}
          onChange={(e) => setNewRole(e.target.value as (typeof STAFF_ROLES)[number])}
        >
          {STAFF_ROLES.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        {newRole === "manager" ? (
          <>
            <label htmlFor="role-new-zones">New zone ids (comma-separated)</label>
            <input id="role-new-zones" value={newZoneIds} onChange={(e) => setNewZoneIds(e.target.value)} />
          </>
        ) : null}
        {updateErr ? <p role="alert">{updateErr}</p> : null}
        {updateOk ? <p role="status">Account updated.</p> : null}
        <Button type="submit" disabled={userId.trim() === ""}>
          Update account
        </Button>
      </form>
    </section>
  );
}

// --- ADM-3: upsell catalog — what a worker may pitch mid-job ---------------

function UpsellSection() {
  const trpc = useTRPC();
  const items = useQuery(trpc.admin.upsellItems.queryOptions());
  const createItem = useMutation(trpc.admin.createUpsellItem.mutationOptions());
  const updateItem = useMutation(trpc.admin.updateUpsellItem.mutationOptions());

  const [name, setName] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [error, setError] = useState<string | null>(null);

  const minNum = Number(minPrice);
  const maxNum = Number(maxPrice);
  const canCreate =
    name.trim() !== "" &&
    Number.isInteger(minNum) &&
    minNum > 0 &&
    Number.isInteger(maxNum) &&
    maxNum >= minNum;

  return (
    <section aria-label="Upsell catalog">
      <h2>Upsell catalog</h2>
      {items.isLoading ? <p role="status">Loading upsell items…</p> : null}
      {items.data ? (
        <table>
          <thead>
            <tr>
              <th>Item</th>
              <th>Band</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {items.data.map((item) => (
              <tr key={item.id}>
                <td>{item.name}</td>
                <td>
                  {rupees(item.minPricePaise)}–{rupees(item.maxPricePaise)}
                </td>
                <td>{item.active ? "Active" : "Retired"}</td>
                <td>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={async () => {
                      await updateItem.mutateAsync({ id: item.id, patch: { active: !item.active } });
                      await items.refetch();
                    }}
                  >
                    {item.active ? "Retire" : "Reinstate"}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!canCreate) return;
          setError(null);
          try {
            await createItem.mutateAsync({
              name: name.trim(),
              description: "",
              minPricePaise: minNum,
              maxPricePaise: maxNum,
              active: true,
            });
            setName("");
            setMinPrice("");
            setMaxPrice("");
            await items.refetch();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not add this upsell item.");
          }
        }}
      >
        <h3>Add an upsell item</h3>
        <label htmlFor="upsell-name">Name</label>
        <input id="upsell-name" value={name} onChange={(e) => setName(e.target.value)} />
        <label htmlFor="upsell-min">Minimum price (paise)</label>
        <input
          id="upsell-min"
          inputMode="numeric"
          value={minPrice}
          onChange={(e) => setMinPrice(e.target.value.replace(/\D/g, ""))}
        />
        <label htmlFor="upsell-max">Maximum price (paise)</label>
        <input
          id="upsell-max"
          inputMode="numeric"
          value={maxPrice}
          onChange={(e) => setMaxPrice(e.target.value.replace(/\D/g, ""))}
        />
        {error ? <p role="alert">{error}</p> : null}
        <Button type="submit" disabled={!canCreate}>
          Add upsell item
        </Button>
      </form>
    </section>
  );
}

// --- SUB-1/SUB-7: subscription plan catalog --------------------------------

function SubscriptionPlansSection() {
  const trpc = useTRPC();
  const plans = useQuery(trpc.admin.subscriptionPlans.queryOptions());
  const createPlan = useMutation(trpc.admin.createSubscriptionPlan.mutationOptions());
  const updatePlan = useMutation(trpc.admin.updateSubscriptionPlan.mutationOptions());

  const [name, setName] = useState("");
  const [cadence, setCadence] = useState<(typeof SUBSCRIPTION_CADENCES)[number]>("MONTHLY");
  const [includedCredits, setIncludedCredits] = useState("");
  const [price, setPrice] = useState("");
  const [error, setError] = useState<string | null>(null);

  const creditsNum = Number(includedCredits);
  const priceNum = Number(price);
  const canCreate =
    name.trim() !== "" &&
    Number.isInteger(creditsNum) &&
    creditsNum > 0 &&
    Number.isInteger(priceNum) &&
    priceNum >= 0;

  return (
    <section aria-label="Subscription plans">
      <h2>Subscription plans</h2>
      {plans.isLoading ? <p role="status">Loading subscription plans…</p> : null}
      {plans.data ? (
        <table>
          <thead>
            <tr>
              <th>Plan</th>
              <th>Cadence</th>
              <th>Credits</th>
              <th>Price</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {plans.data.map((plan) => (
              <tr key={plan.id}>
                <td>{plan.name}</td>
                <td>{plan.cadence}</td>
                <td>{plan.includedCredits}</td>
                <td>{rupees(plan.pricePaise)}</td>
                <td>{plan.active ? "Active" : "Retired"}</td>
                <td>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={async () => {
                      await updatePlan.mutateAsync({ id: plan.id, patch: { active: !plan.active } });
                      await plans.refetch();
                    }}
                  >
                    {plan.active ? "Retire" : "Reinstate"}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!canCreate) return;
          setError(null);
          try {
            await createPlan.mutateAsync({
              name: name.trim(),
              cadence,
              includedCredits: creditsNum,
              pricePaise: priceNum,
              active: true,
            });
            setName("");
            setIncludedCredits("");
            setPrice("");
            await plans.refetch();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not add this subscription plan.");
          }
        }}
      >
        <h3>Add a subscription plan</h3>
        <label htmlFor="plan-name">Name</label>
        <input id="plan-name" value={name} onChange={(e) => setName(e.target.value)} />
        <label htmlFor="plan-cadence">Cadence</label>
        <select
          id="plan-cadence"
          value={cadence}
          onChange={(e) => setCadence(e.target.value as (typeof SUBSCRIPTION_CADENCES)[number])}
        >
          {SUBSCRIPTION_CADENCES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <label htmlFor="plan-credits">Included credits</label>
        <input
          id="plan-credits"
          inputMode="numeric"
          value={includedCredits}
          onChange={(e) => setIncludedCredits(e.target.value.replace(/\D/g, ""))}
        />
        <label htmlFor="plan-price">Price (paise)</label>
        <input
          id="plan-price"
          inputMode="numeric"
          value={price}
          onChange={(e) => setPrice(e.target.value.replace(/\D/g, ""))}
        />
        {error ? <p role="alert">{error}</p> : null}
        <Button type="submit" disabled={!canCreate}>
          Add plan
        </Button>
      </form>
    </section>
  );
}

// --- MKT-1/2/4: segment builder + campaigns --------------------------------

function CampaignsSection() {
  const trpc = useTRPC();
  const campaigns = useQuery(trpc.admin.campaigns.queryOptions());
  const createCampaign = useMutation(trpc.admin.createCampaign.mutationOptions());
  const sendCampaign = useMutation(trpc.admin.sendCampaign.mutationOptions());

  const [zoneId, setZoneId] = useState("");
  const [vehicleSegment, setVehicleSegment] = useState<(typeof SEGMENTS)[number] | "">("");
  const [subscriptionStatus, setSubscriptionStatus] = useState<(typeof CUSTOMER_SUBSCRIPTION_STATUSES)[number] | "">("");
  const [churnRiskDays, setChurnRiskDays] = useState("");
  const [campaignName, setCampaignName] = useState("");
  const [messageBody, setMessageBody] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [sendResult, setSendResult] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);

  const segmentFilter: Record<string, unknown> = {
    ...(zoneId.trim() ? { zoneId: zoneId.trim() } : {}),
    ...(vehicleSegment ? { vehicleSegment } : {}),
    ...(subscriptionStatus ? { subscriptionStatus } : {}),
    ...(churnRiskDays.trim() && Number(churnRiskDays) > 0 ? { churnRiskDays: Number(churnRiskDays) } : {}),
  };
  const segmentCount = useQuery(trpc.admin.campaignSegmentCount.queryOptions({ segmentFilter }));

  const canCreate = campaignName.trim() !== "" && messageBody.trim() !== "";

  return (
    <section aria-label="Campaigns">
      <h2>Campaigns</h2>

      <h3>Segment builder</h3>
      <label htmlFor="campaign-zone">Zone id</label>
      <input id="campaign-zone" value={zoneId} onChange={(e) => setZoneId(e.target.value)} />

      <label htmlFor="campaign-vehicle-segment">Vehicle segment</label>
      <select
        id="campaign-vehicle-segment"
        value={vehicleSegment}
        onChange={(e) => setVehicleSegment(e.target.value as (typeof SEGMENTS)[number] | "")}
      >
        <option value="">Any</option>
        {SEGMENTS.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>

      <label htmlFor="campaign-sub-status">Subscription status</label>
      <select
        id="campaign-sub-status"
        value={subscriptionStatus}
        onChange={(e) => setSubscriptionStatus(e.target.value as (typeof CUSTOMER_SUBSCRIPTION_STATUSES)[number] | "")}
      >
        <option value="">Any</option>
        {CUSTOMER_SUBSCRIPTION_STATUSES.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>

      <label htmlFor="campaign-churn-days">Churn risk (days since last booking)</label>
      <input
        id="campaign-churn-days"
        inputMode="numeric"
        value={churnRiskDays}
        onChange={(e) => setChurnRiskDays(e.target.value.replace(/\D/g, ""))}
      />

      {segmentCount.data ? <p>{segmentCount.data.count} matching customers</p> : null}

      <h3>Create a campaign</h3>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!canCreate) return;
          setCreateError(null);
          try {
            await createCampaign.mutateAsync({ name: campaignName.trim(), segmentFilter, messageBody: messageBody.trim() });
            setCampaignName("");
            setMessageBody("");
            await campaigns.refetch();
          } catch (err) {
            setCreateError(err instanceof Error ? err.message : "Could not create this campaign.");
          }
        }}
      >
        <label htmlFor="campaign-name">Campaign name</label>
        <input id="campaign-name" value={campaignName} onChange={(e) => setCampaignName(e.target.value)} />
        <label htmlFor="campaign-message">Message</label>
        <textarea id="campaign-message" value={messageBody} onChange={(e) => setMessageBody(e.target.value)} />
        {createError ? <p role="alert">{createError}</p> : null}
        <Button type="submit" disabled={!canCreate}>
          Create campaign
        </Button>
      </form>

      <h3>Existing campaigns</h3>
      {campaigns.data ? (
        <ul>
          {campaigns.data.map((c) => (
            <li key={c.id}>
              {c.name}
              <Button
                type="button"
                variant="ghost"
                onClick={async () => {
                  setSendError(null);
                  setSendResult(null);
                  try {
                    const result = await sendCampaign.mutateAsync({ campaignId: c.id });
                    setSendResult(
                      `Sent to ${result.sent} customers (${result.skipped} already sent, ${result.matched} matched).`
                    );
                  } catch (err) {
                    setSendError(err instanceof Error ? err.message : "Could not send this campaign.");
                  }
                }}
              >
                Send
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {sendError ? <p role="alert">{sendError}</p> : null}
      {sendResult ? <p role="status">{sendResult}</p> : null}
    </section>
  );
}

// --- MKT-3/4: cohort retention curve ---------------------------------------

function RetentionSection() {
  const trpc = useTRPC();
  const retention = useQuery(trpc.admin.retentionCurve.queryOptions({}));
  const maxMonths = Math.max(0, ...(retention.data ?? []).map((c) => c.curve.length - 1));

  return (
    <section aria-label="Retention">
      <h2>Retention</h2>
      {retention.isLoading ? <p role="status">Loading retention…</p> : null}
      {retention.data ? (
        retention.data.length === 0 ? (
          <p>Not enough customer history yet to compute retention.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Cohort</th>
                <th>Size</th>
                {Array.from({ length: maxMonths + 1 }, (_, n) => (
                  <th key={n}>+{n}mo</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {retention.data.map((cohort) => (
                <tr key={cohort.cohortMonth}>
                  <td>{cohort.cohortMonth}</td>
                  <td>{cohort.cohortSize}</td>
                  {cohort.curve.map((point) => (
                    <td key={point.monthsSinceSignup}>{point.retainedPct}%</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )
      ) : null}
    </section>
  );
}

// --- NPS-3/4: net promoter score -------------------------------------------

function NpsSection() {
  const trpc = useTRPC();
  const [zoneId, setZoneId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const range = from && to ? { from: `${from}T00:00:00+05:30`, to: `${to}T00:00:00+05:30` } : null;
  const nps = useQuery({
    ...trpc.nps.score.queryOptions({ ...(zoneId.trim() ? { zoneId: zoneId.trim() } : {}), ...(range ?? { from: "", to: "" }) }),
    enabled: range != null,
  });

  return (
    <section aria-label="NPS">
      <h2>NPS</h2>
      <label htmlFor="nps-zone">Zone id (optional — blank for city-wide)</label>
      <input id="nps-zone" value={zoneId} onChange={(e) => setZoneId(e.target.value)} />
      <label htmlFor="nps-from">From</label>
      <input id="nps-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
      <label htmlFor="nps-to">To</label>
      <input id="nps-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />

      {nps.isLoading ? <p role="status">Loading NPS…</p> : null}
      {nps.error ? <p role="alert">{nps.error.message}</p> : null}
      {nps.data ? (
        <p>
          NPS score: <strong>{nps.data.npsScore}</strong> ({nps.data.promoters} promoters, {nps.data.passives}{" "}
          passives, {nps.data.detractors} detractors)
        </p>
      ) : null}
    </section>
  );
}

// --- FCT-2/3: demand forecast -----------------------------------------------

function DemandForecastSection() {
  const trpc = useTRPC();
  const [zoneId, setZoneId] = useState("");
  const forecast = useQuery({
    ...trpc.admin.demandForecast.queryOptions({ zoneId: zoneId.trim() }),
    enabled: zoneId.trim() !== "",
  });

  return (
    <section aria-label="Demand forecast">
      <h2>Demand forecast</h2>
      <label htmlFor="forecast-zone">Zone id</label>
      <input id="forecast-zone" value={zoneId} onChange={(e) => setZoneId(e.target.value)} />

      {forecast.isLoading ? <p role="status">Loading forecast…</p> : null}
      {forecast.error ? <p role="alert">{forecast.error.message}</p> : null}
      {forecast.data ? (
        forecast.data.length === 0 ? (
          <p>No forecast available for this zone yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Forecast bookings</th>
              </tr>
            </thead>
            <tbody>
              {forecast.data.map((point) => (
                <tr key={point.date}>
                  <td>{point.date}</td>
                  <td>{point.forecastCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )
      ) : null}
    </section>
  );
}

// --- CLAIM-8: damage-claim resolution queue ---

function ClaimsSection() {
  const trpc = useTRPC();
  const queue = useQuery(trpc.claim.adminQueue.queryOptions());
  const resolve = useMutation(trpc.claim.resolve.mutationOptions());
  const compensate = useMutation(trpc.claim.compensate.mutationOptions());

  return (
    <section aria-label="Damage claims">
      <h2>Damage claims</h2>
      {queue.isLoading ? <p role="status">Loading claims…</p> : null}
      {queue.error ? <p role="alert">{queue.error.message}</p> : null}
      {queue.data && queue.data.length === 0 ? <p>Nothing awaiting a decision.</p> : null}
      {queue.data
        ? queue.data.map((claim) => (
            <ClaimRow
              key={claim.id}
              claim={claim}
              onApprove={async (compensationPaise) => {
                await resolve.mutateAsync({ claimId: claim.id, approve: true, compensationPaise });
                await compensate.mutateAsync({ claimId: claim.id });
                await queue.refetch();
              }}
              onReject={async () => {
                await resolve.mutateAsync({ claimId: claim.id, approve: false });
                await queue.refetch();
              }}
            />
          ))
        : null}
    </section>
  );
}

function ClaimRow({
  claim,
  onApprove,
  onReject,
}: {
  claim: { id: string; bookingId: string; description: string; managerRecommendsApprove: boolean | null };
  onApprove: (compensationPaise: number) => Promise<void>;
  onReject: () => Promise<void>;
}) {
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const paise = Math.round(Number(amount) * 100);

  async function approve() {
    if (!amount.trim() || !Number.isFinite(paise) || paise <= 0) return;
    setBusy(true);
    setError(null);
    try {
      await onApprove(paise);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not approve this claim.");
    } finally {
      setBusy(false);
    }
  }

  async function reject() {
    setBusy(true);
    setError(null);
    try {
      await onReject();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reject this claim.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <article>
      <p>
        <strong>Claim {claim.id}</strong> · booking {claim.bookingId}
        {claim.managerRecommendsApprove != null
          ? ` · manager recommends ${claim.managerRecommendsApprove ? "approve" : "reject"}`
          : ""}
      </p>
      <p>{claim.description}</p>

      <label htmlFor={`claim-amount-${claim.id}`}>Compensation (₹)</label>
      <input
        id={`claim-amount-${claim.id}`}
        type="number"
        min="0"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
      />

      {error ? <p role="alert">{error}</p> : null}

      <Button type="button" disabled={busy || !amount.trim()} onClick={() => void approve()}>
        Approve &amp; pay
      </Button>
      <Button type="button" disabled={busy} onClick={() => void reject()}>
        Reject
      </Button>
    </article>
  );
}
