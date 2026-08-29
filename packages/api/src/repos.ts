import { TRPCError } from "@trpc/server";
import type {
  Vehicle,
  VehicleRepo,
  ServiceCatalogItem,
  AddOn,
  CatalogRepo,
  SchedulingRepo,
  AddressRepo,
  Address,
  BookingRepo,
  Booking,
  BookingStatus,
  ProcessedEventStore,
  ZoneRepo,
  ZoneRecord,
  NewZone,
  WaitlistRepo,
  NewWaitlistLead,
  SocietyRepo,
  Society,
  UserRepo,
  User,
  HubRepo,
  HubLocation,
  ShiftRepo,
  NewShiftCheckIn,
  ShiftCheckIn,
  JobRepo,
  JobQueueEntry,
  JobDetail,
  JobStatus,
  PromoRepo,
  PromoLookup,
  PhotoRepo,
  NewPhotoAsset,
  PhotoAsset,
  ChecklistRepo,
  ChecklistTemplate,
  ChecklistCompletion,
  ManagerDashboardRepo,
  ZoneDashboardSnapshot,
  JobBoardCard,
  RoutableJob,
  GeoPoint,
  InvoiceRepo,
  Invoice,
  QcRepo,
  QcFlagReason,
  CoachingNote,
  PriceRule,
  PriceRuleRepo,
  AuditRepo,
  AuditEntry,
  AdminReportsRepo,
  RevenueBucket,
  AdditionalWorkRepo,
  AdditionalWorkRequest,
  ReviewRepo,
  Review,
  HistoryRepo,
  ServiceHistoryEntry,
  NotificationRepo,
  NotificationEvent,
  NotificationChannel,
  MarketingRepo,
  CustomerSegmentProfile,
  CustomerActivity,
  CampaignRepo,
  Campaign,
  NewCampaign,
  NpsRepo,
  NpsResponse,
  ClaimRepo,
  DamageClaim,
  DamageClaimStatus,
  TipRepo,
  Tip,
  ConsumableRepo,
  ConsumableUsageEntry,
  ConsumableItem,
  RestockAlert,
  UpsellRepo,
  UpsellItem,
  UpsellItemPatch,
  WalletRepo,
  WalletLedgerEntry,
  WalletLedgerInput,
  ReferralRepo,
  ReferralCode,
  ReferralRedemption,
  NewReferralRedemption,
  PerformanceRepo,
  AdditionalWorkStatus,
  InventoryRepo,
  InventoryStockLevel,
  SubscriptionPlanRepo,
  SubscriptionPlan,
  NewSubscriptionPlan,
  SubscriptionRepo,
  Subscription,
} from "@sayyed/types";
import {
  RESTOCK_THRESHOLDS,
  InsufficientWalletBalanceError,
  PUNCTUALITY_GRACE_MINUTES,
  InsufficientStockError,
  ActiveSubscriptionExistsError,
  NoCreditsRemainingError,
} from "@sayyed/types";


/** The persistence ports the routers use. Assembled per portal in the route handler. */
export interface Repos {
  vehicle: VehicleRepo;
  catalog: CatalogRepo;
  scheduling: SchedulingRepo;
  address: AddressRepo;
  booking: BookingRepo;
  zone: ZoneRepo;
  waitlist: WaitlistRepo;
  society: SocietyRepo;
  user: UserRepo;
  hub: HubRepo;
  shift: ShiftRepo;
  job: JobRepo;
  promo: PromoRepo;
  photo: PhotoRepo;
  checklist: ChecklistRepo;
  managerDashboard: ManagerDashboardRepo;
  invoice: InvoiceRepo;
  qc: QcRepo;
  priceRule: PriceRuleRepo;
  audit: AuditRepo;
  adminReports: AdminReportsRepo;
  additionalWork: AdditionalWorkRepo;
  review: ReviewRepo;
  tip: TipRepo;
  consumable: ConsumableRepo;
  upsell: UpsellRepo;
  wallet: WalletRepo;
  referral: ReferralRepo;
  performance: PerformanceRepo;
  inventory: InventoryRepo;
  subscriptionPlan: SubscriptionPlanRepo;
  subscription: SubscriptionRepo;
  history: HistoryRepo;
  notification: NotificationRepo;
  marketing: MarketingRepo;
  campaign: CampaignRepo;
  nps: NpsRepo;
  claim: ClaimRepo;
  /** Payment-webhook idempotency (PRD §8.4). */
  processedEvents: ProcessedEventStore;
}

/** Throws `NOT_IMPLEMENTED` unless the context carries a repos bundle. */
export function assertRepos<T extends { repos: Repos | null }>(
  ctx: T
): asserts ctx is T & { repos: Repos } {
  if (!ctx.repos) {
    throw new TRPCError({ code: "NOT_IMPLEMENTED", message: "repositories not configured" });
  }
}

/** In-memory `VehicleRepo` for tests and local dev. */
export function createInMemoryVehicleRepo(seed: Vehicle[] = []): VehicleRepo {
  const byId = new Map<string, Vehicle>(seed.map((v) => [v.id, v]));
  let counter = seed.length;

  return {
    async listByOwner(ownerId) {
      return [...byId.values()].filter((v) => v.ownerId === ownerId);
    },
    async getById(id) {
      return byId.get(id) ?? null;
    },
    async create(input) {
      counter += 1;
      const vehicle: Vehicle = {
        ...input,
        id: `veh_${counter}`,
        createdAt: new Date().toISOString(),
      };
      byId.set(vehicle.id, vehicle);
      return vehicle;
    },
    async deleteOwned(id, ownerId) {
      const found = byId.get(id);
      if (!found || found.ownerId !== ownerId) return false;
      byId.delete(id);
      return true;
    },
    async addPhoto(id, storageKey) {
      const found = byId.get(id);
      if (!found) throw new Error(`vehicle ${id} not found`);
      const updated: Vehicle = { ...found, photoStorageKeys: [...found.photoStorageKeys, storageKey] };
      byId.set(id, updated);
      return updated;
    },
  };
}

/** In-memory `CatalogRepo` for tests and local dev. */
export function createInMemoryCatalogRepo(
  seed: ServiceCatalogItem[] = [],
  addOnSeed: AddOn[] = []
): CatalogRepo {
  const items = [...seed];
  const addOns = new Map<string, AddOn>(addOnSeed.map((a) => [a.id, a]));
  let counter = seed.length + addOnSeed.length;
  return {
    async listActive(filter) {
      return items.filter((i) => i.active && (!filter?.tier || i.tier === filter.tier));
    },
    async getById(id) {
      return items.find((i) => i.id === id) ?? null;
    },
    async addOnsByIds(ids) {
      return ids.map((id) => addOns.get(id)).filter((a): a is AddOn => a != null);
    },
    async listActiveAddOns() {
      return [...addOns.values()].filter((a) => a.active);
    },
    async listAllServices() {
      return [...items];
    },
    async createService(input) {
      counter += 1;
      const svc: ServiceCatalogItem = { ...input, id: `svc_${counter}`, createdAt: new Date().toISOString() };
      items.push(svc);
      return svc;
    },
    async updateService(id, patch) {
      const idx = items.findIndex((i) => i.id === id);
      if (idx === -1) throw new Error(`service ${id} not found`);
      items[idx] = { ...items[idx], ...patch } as ServiceCatalogItem;
      return items[idx] as ServiceCatalogItem;
    },
    async listAllAddOns() {
      return [...addOns.values()];
    },
    async createAddOn(input) {
      counter += 1;
      const addOn: AddOn = { ...input, id: `ao_${counter}`, createdAt: new Date().toISOString() };
      addOns.set(addOn.id, addOn);
      return addOn;
    },
    async updateAddOn(id, patch) {
      const found = addOns.get(id);
      if (!found) throw new Error(`add-on ${id} not found`);
      const updated: AddOn = { ...found, ...patch };
      addOns.set(id, updated);
      return updated;
    },
  };
}

export interface InMemorySchedulingSeed {
  activeZoneIds?: readonly string[];
  capacityByZone?: Readonly<Record<string, number>>;
  assignments?: readonly { zoneId: string; startsAt: string; endsAt: string }[];
  payAfterZoneIds?: readonly string[];
  schedulingConfigByZone?: Readonly<Record<string, Record<string, unknown>>>;
}

/** In-memory `SchedulingRepo` for tests and local dev. */
export function createInMemorySchedulingRepo(seed: InMemorySchedulingSeed = {}): SchedulingRepo {
  const active = new Set(seed.activeZoneIds ?? []);
  const capacity = seed.capacityByZone ?? {};
  const assignments = seed.assignments ?? [];
  const payAfterZones = new Set(seed.payAfterZoneIds ?? []);
  const schedulingConfigByZone = seed.schedulingConfigByZone ?? {};

  return {
    async isZoneActive(zoneId) {
      return active.has(zoneId);
    },
    async zoneCapacity(zoneId) {
      return capacity[zoneId] ?? 0;
    },
    async zonePayAfterEnabled(zoneId) {
      return payAfterZones.has(zoneId);
    },
    async overlappingAssignments(zoneId, startsAtIso, endsAtIso) {
      const start = Date.parse(startsAtIso);
      const end = Date.parse(endsAtIso);
      return assignments.filter(
        (a) => a.zoneId === zoneId && Date.parse(a.startsAt) < end && Date.parse(a.endsAt) > start
      ).length;
    },
    async zoneSchedulingConfig(zoneId) {
      return schedulingConfigByZone[zoneId] ?? null;
    },
  };
}

type AddressSeed = Partial<Address> & { id: string; ownerId: string; zoneId: string | null };

/** In-memory `AddressRepo` for tests and local dev. */
export function createInMemoryAddressRepo(seed: AddressSeed[] = []): AddressRepo {
  const byId = new Map<string, Address>(
    seed.map((a) => [
      a.id,
      {
        id: a.id,
        ownerId: a.ownerId,
        line: a.line ?? "Test address",
        pincode: a.pincode ?? "560001",
        geo: a.geo ?? { lat: 12.9716, lng: 77.5946 },
        zoneId: a.zoneId,
        ...(a.societyId ? { societyId: a.societyId } : {}),
        ...(a.towerOrBlock ? { towerOrBlock: a.towerOrBlock } : {}),
        ...(a.flatOrUnit ? { flatOrUnit: a.flatOrUnit } : {}),
        ...(a.parkingSlot ? { parkingSlot: a.parkingSlot } : {}),
        createdAt: a.createdAt ?? new Date().toISOString(),
      },
    ])
  );
  let counter = seed.length;

  return {
    async create(input) {
      counter += 1;
      const address: Address = { ...input, id: `addr_${counter}`, createdAt: new Date().toISOString() };
      byId.set(address.id, address);
      return address;
    },
    async getOwned(id, ownerId) {
      const found = byId.get(id);
      return found && found.ownerId === ownerId ? { id: found.id, zoneId: found.zoneId } : null;
    },
    async listByOwner(ownerId) {
      return [...byId.values()].filter((a) => a.ownerId === ownerId);
    },
    async getZoneId(id) {
      return byId.get(id)?.zoneId ?? null;
    },
  };
}

/** In-memory `ZoneRepo` for tests and local dev. */
export function createInMemoryZoneRepo(seed: ZoneRecord[] = []): ZoneRepo & { created: NewZone[] } {
  const zones: (ZoneRecord & { name?: string; hubId?: string })[] = [...seed];
  const created: NewZone[] = [];
  let counter = seed.length;
  return {
    created,
    async list() {
      return zones;
    },
    async create(input) {
      counter += 1;
      created.push(input);
      const zone = { id: `zone_${counter}`, active: true, geofence: input.geofence, name: input.name, hubId: input.hubId };
      zones.push(zone);
      return zone;
    },
  };
}

/** In-memory `WaitlistRepo` for tests and local dev — `.leads` exposes what was captured. */
export function createInMemoryWaitlistRepo(): WaitlistRepo & { leads: NewWaitlistLead[] } {
  const leads: NewWaitlistLead[] = [];
  return {
    leads,
    async addLead(lead) {
      leads.push(lead);
    },
  };
}

/** In-memory `SocietyRepo` for tests and local dev. */
export function createInMemorySocietyRepo(seed: Society[] = []): SocietyRepo {
  const societies = [...seed];
  let counter = seed.length;
  const make = (input: Omit<Society, "id" | "createdAt">): Society => {
    counter += 1;
    return { ...input, id: `soc_${counter}`, createdAt: new Date().toISOString() };
  };
  return {
    async listByZone(zoneId) {
      return societies.filter((s) => s.zoneId === zoneId);
    },
    async search(query) {
      const needle = query.trim().toLowerCase();
      if (!needle) return [];
      return societies.filter((s) => s.name.toLowerCase().includes(needle));
    },
    async getById(id) {
      return societies.find((s) => s.id === id) ?? null;
    },
    async create(input) {
      const s = make(input);
      societies.push(s);
      return s;
    },
    async createMany(inputs) {
      const created = inputs.map(make);
      societies.push(...created);
      return created;
    },
  };
}

/** In-memory `UserRepo` for tests and local dev. */
export function createInMemoryUserRepo(seed: User[] = []): UserRepo {
  const byPhone = new Map<string, User>(seed.map((u) => [u.phone, u]));
  let counter = seed.length;

  const byId = new Map<string, User>(seed.map((u) => [u.id, u]));
  return {
    async findByPhone(phone) {
      return byPhone.get(phone) ?? null;
    },
    async findById(id) {
      return byId.get(id) ?? null;
    },
    async findByEmail(email) {
      for (const u of byId.values()) if (u.email === email) return u;
      return null;
    },
    async updateProfile(id, patch) {
      const current = byId.get(id);
      if (!current) throw new Error(`no user ${id}`);
      const next: User = { ...current };
      if (patch.fullName !== undefined) next.fullName = patch.fullName;
      if (patch.email !== undefined) {
        if (patch.email === null) delete next.email;
        else next.email = patch.email;
      }
      byId.set(id, next);
      byPhone.set(next.phone, next);
      return next;
    },
    async createCustomer({ phone, fullName }) {
      counter += 1;
      const user: User = {
        id: `usr_${counter}`,
        role: "customer",
        fullName: fullName ?? "New Customer",
        phone,
        zoneIds: [],
        verified: false,
        createdAt: new Date().toISOString(),
      };
      byPhone.set(phone, user);
      byId.set(user.id, user);
      return user;
    },
    async createStaff({ phone, fullName, role, zoneIds }) {
      counter += 1;
      const user: User = {
        id: `usr_${counter}`,
        role,
        fullName,
        phone,
        zoneIds: zoneIds ?? [],
        verified: true,
        createdAt: new Date().toISOString(),
      };
      byPhone.set(phone, user);
      byId.set(user.id, user);
      return user;
    },
    async updateRole(id, patch) {
      const current = byId.get(id);
      if (!current) throw new Error(`no user ${id}`);
      const next: User = {
        ...current,
        ...(patch.role !== undefined ? { role: patch.role } : {}),
        ...(patch.zoneIds !== undefined ? { zoneIds: patch.zoneIds } : {}),
      };
      byId.set(id, next);
      byPhone.set(next.phone, next);
      return next;
    },
  };
}

/** In-memory `HubRepo` for tests and local dev. */
export function createInMemoryHubRepo(seed: HubLocation[] = []): HubRepo {
  const byId = new Map<string, HubLocation>(seed.map((h) => [h.id, h]));
  const meta = new Map<string, { name: string; managerId: string }>();
  let counter = seed.length;
  return {
    async getById(id) {
      return byId.get(id) ?? null;
    },
    async create({ name, managerId, geo }) {
      counter += 1;
      const id = `hub_${counter}`;
      byId.set(id, { id, geo });
      meta.set(id, { name, managerId });
      return { id, name, managerId, geo };
    },
    async setManager(hubId, managerId) {
      const loc = byId.get(hubId);
      const m = meta.get(hubId);
      if (!loc || !m) throw new Error(`hub ${hubId} not found`);
      meta.set(hubId, { ...m, managerId });
      return { id: hubId, name: m.name, managerId, geo: loc.geo };
    },
  };
}

/** In-memory `ShiftRepo` for tests and local dev — `.checkIns` exposes what was recorded. */
export function createInMemoryShiftRepo(seed: ShiftCheckIn[] = []): ShiftRepo & { checkIns: ShiftCheckIn[] } {
  const checkIns = [...seed];
  let counter = seed.length;
  return {
    checkIns,
    async checkIn(input: NewShiftCheckIn) {
      counter += 1;
      const record: ShiftCheckIn = {
        id: `shift_${counter}`,
        workerId: input.workerId,
        hubId: input.hubId,
        geo: input.geo,
        selfieStorageKey: input.selfieStorageKey,
        checkedInAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
      };
      checkIns.push(record);
      return record;
    },
    async findOpenShift(workerId) {
      const open = checkIns.filter((c) => c.workerId === workerId && !c.checkedOutAt);
      return open[open.length - 1] ?? null;
    },
    async checkOut(shiftId, checkedOutAtIso) {
      const index = checkIns.findIndex((c) => c.id === shiftId);
      if (index === -1) throw new Error(`shift ${shiftId} not found`);
      const updated = { ...checkIns[index], checkedOutAt: checkedOutAtIso } as ShiftCheckIn;
      checkIns[index] = updated;
      return updated;
    },
    async workerIdsForHub(hubId) {
      return [...new Set(checkIns.filter((c) => c.hubId === hubId).map((c) => c.workerId))];
    },
  };
}

/** In-memory `JobRepo` for tests and local dev. */
function jobEntryToDetail(e: JobQueueEntry): JobDetail {
  return {
    id: e.jobId,
    bookingId: e.bookingId,
    workerId: e.workerId,
    status: e.status,
    addressGeo: e.addressGeo,
    addressLine: e.addressLine,
    serviceItemId: e.serviceItemId,
    startedAt: e.startedAt ?? null,
    durationMinutes: e.durationMinutes ?? null,
    signedOffAt: e.signedOffAt ?? null,
    lastKnownGeo: e.lastKnownGeo ?? null,
    lastLocationAt: e.lastLocationAt ?? null,
  };
}

export function createInMemoryJobRepo(seed: JobQueueEntry[] = []): JobRepo {
  const entries = [...seed];
  function update(jobId: string, patch: Partial<JobQueueEntry>): JobDetail {
    const index = entries.findIndex((e) => e.jobId === jobId);
    if (index === -1) throw new Error(`job ${jobId} not found`);
    entries[index] = { ...entries[index], ...patch } as JobQueueEntry;
    return jobEntryToDetail(entries[index] as JobQueueEntry);
  }
  return {
    async listQueueForWorker(workerId, rangeStartIso, rangeEndIso) {
      const start = Date.parse(rangeStartIso);
      const end = Date.parse(rangeEndIso);
      return entries
        .filter((e) => {
          const startsAtMs = Date.parse(e.slotStartsAt);
          return e.workerId === workerId && startsAtMs >= start && startsAtMs < end;
        })
        .sort((a, b) => Date.parse(a.slotStartsAt) - Date.parse(b.slotStartsAt));
    },
    async getStatusByBookingId(bookingId) {
      return entries.find((e) => e.bookingId === bookingId)?.status ?? null;
    },
    async getById(jobId) {
      const found = entries.find((e) => e.jobId === jobId);
      return found ? jobEntryToDetail(found) : null;
    },
    async getByBookingId(bookingId) {
      const found = entries.find((e) => e.bookingId === bookingId);
      return found ? jobEntryToDetail(found) : null;
    },
    async setStatus(jobId, status, atIso) {
      return update(jobId, { status, ...(status === "IN_PROGRESS" ? { startedAt: atIso } : {}) });
    },
    async setDurationMinutes(jobId, minutes) {
      return update(jobId, { durationMinutes: minutes });
    },
    async assignWorker(bookingId, workerId) {
      const index = entries.findIndex((e) => e.bookingId === bookingId);
      if (index !== -1) {
        entries[index] = { ...entries[index], workerId } as JobQueueEntry;
        return jobEntryToDetail(entries[index] as JobQueueEntry);
      }
      const created: JobQueueEntry = {
        jobId: `job_${bookingId}`,
        bookingId,
        workerId,
        status: "ASSIGNED",
        slotStartsAt: new Date().toISOString(),
        customerDisplayName: "",
        customerPhone: "",
        vehicleSegment: "SEDAN",
        vehicleMakeModel: "",
        addressLine: "",
        addressGeo: { lat: 0, lng: 0 },
        serviceItemId: "",
      };
      entries.push(created);
      return jobEntryToDetail(created);
    },
    async recordSignOff(jobId, method, atIso, storageKey) {
      return update(jobId, { signedOffAt: atIso, signOffMethod: method, ...(storageKey ? { signOffStorageKey: storageKey } : {}) });
    },
    async getCustomerPhoneForSignOffOtp(jobId) {
      return entries.find((e) => e.jobId === jobId)?.customerPhone ?? null;
    },
    async updateLocation(jobId, geo, atIso) {
      return update(jobId, { lastKnownGeo: geo, lastLocationAt: atIso });
    },
  };
}

/** In-memory `ChecklistRepo` for tests and local dev. */
export function createInMemoryChecklistRepo(
  templates: ChecklistTemplate[] = [],
  completions: ChecklistCompletion[] = []
): ChecklistRepo & { completions: ChecklistCompletion[] } {
  let counter = completions.length;

  return {
    completions,
    async getTemplateForServiceItem(serviceItemId) {
      const matches = templates.filter((t) => t.serviceItemId === serviceItemId);
      if (matches.length === 0) return null;
      return matches.reduce((latest, t) => (t.version > latest.version ? t : latest));
    },
    async getCompletion(jobId) {
      return completions.find((c) => c.jobId === jobId) ?? null;
    },
    async setStepCompletion(jobId, templateId, stepKey, completed) {
      const index = completions.findIndex((c) => c.jobId === jobId);
      const current = index === -1 ? undefined : completions[index];
      const completedStepKeys = new Set(current?.completedStepKeys ?? []);
      if (completed) completedStepKeys.add(stepKey);
      else completedStepKeys.delete(stepKey);

      const updated: ChecklistCompletion = {
        id: current?.id ?? `checklist_${(counter += 1)}`,
        jobId,
        templateId,
        completedStepKeys: [...completedStepKeys],
        ...(current?.completedAt ? { completedAt: current.completedAt } : {}),
      };
      if (index === -1) completions.push(updated);
      else completions[index] = updated;
      return updated;
    },
    async markComplete(jobId, atIso) {
      const index = completions.findIndex((c) => c.jobId === jobId);
      if (index === -1) throw new Error(`no checklist completion for job ${jobId}`);
      const updated: ChecklistCompletion = { ...completions[index], completedAt: atIso } as ChecklistCompletion;
      completions[index] = updated;
      return updated;
    },
  };
}

/** In-memory `PhotoRepo` for tests and local dev — `.photos` exposes what was recorded. */
export function createInMemoryPhotoRepo(seed: PhotoAsset[] = []): PhotoRepo & { photos: PhotoAsset[] } {
  const photos = [...seed];
  let counter = seed.length;
  return {
    photos,
    async addPhoto(input: NewPhotoAsset) {
      const existing = photos.find((p) => p.jobId === input.jobId && p.sha256 === input.sha256);
      if (existing) return existing;
      counter += 1;
      const photo: PhotoAsset = {
        id: `photo_${counter}`,
        jobId: input.jobId,
        kind: input.kind,
        angle: input.angle,
        storageKey: input.storageKey,
        sha256: input.sha256,
        capturedAt: input.capturedAt,
      };
      photos.push(photo);
      return photo;
    },
    async capturedAngles(jobId, kind) {
      return [...new Set(photos.filter((p) => p.jobId === jobId && p.kind === kind).map((p) => p.angle))];
    },
    async listByJob(jobId, kind) {
      return photos.filter((p) => p.jobId === jobId && p.kind === kind);
    },
  };
}

export interface InMemoryPromoSeed extends PromoLookup {
  active: boolean;
  expiresAtIso: string;
}

/** In-memory `PromoRepo` for tests and local dev. */
export function createInMemoryPromoRepo(seed: InMemoryPromoSeed[] = []): PromoRepo {
  const byCode = new Map(seed.map((p) => [p.code.toUpperCase(), p]));
  return {
    async findActiveByCode(code, nowMs) {
      const found = byCode.get(code.toUpperCase());
      if (!found || !found.active || Date.parse(found.expiresAtIso) <= nowMs) return null;
      const { code: promoCode, percentOff, amountOffPaise } = found;
      return { code: promoCode, ...(percentOff != null ? { percentOff } : {}), ...(amountOffPaise != null ? { amountOffPaise } : {}) };
    },
  };
}

/** In-memory `BookingRepo` for tests and local dev. */
export function createInMemoryBookingRepo(seed: Booking[] = []): BookingRepo {
  const byId = new Map<string, Booking>(seed.map((b) => [b.id, b]));
  let counter = seed.length;

  return {
    async createDraft(draft) {
      counter += 1;
      const booking: Booking = {
        id: `bk_${counter}`,
        customerId: draft.customerId,
        vehicleId: draft.vehicleId,
        addressId: draft.addressId,
        serviceItemId: draft.serviceItemId,
        addOnIds: [...draft.addOnIds],
        slotStartsAt: draft.slotStartsAt,
        slotEndsAt: draft.slotEndsAt,
        status: "DRAFT",
        priceTraceId: draft.priceTraceId,
        totalPaise: draft.totalPaise,
        paymentMode: "PAY_NOW",
        walletAppliedPaise: draft.walletAppliedPaise ?? 0,
        ...(draft.promoCode ? { promoCode: draft.promoCode } : {}),
        ...(draft.subscriptionId ? { subscriptionId: draft.subscriptionId } : {}),
        createdAt: new Date().toISOString(),
      };
      byId.set(booking.id, booking);
      return booking;
    },
    async getOwned(id, customerId) {
      const found = byId.get(id);
      return found && found.customerId === customerId ? found : null;
    },
    async getById(id) {
      return byId.get(id) ?? null;
    },
    async setStatus(id: string, status: BookingStatus) {
      const found = byId.get(id);
      if (!found) throw new Error(`booking ${id} not found`);
      const updated = { ...found, status };
      byId.set(id, updated);
      return updated;
    },
    async confirmPayAfter(id: string) {
      const found = byId.get(id);
      if (!found) throw new Error(`booking ${id} not found`);
      const updated: Booking = { ...found, status: "CONFIRMED", paymentMode: "PAY_AFTER" };
      byId.set(id, updated);
      return updated;
    },
  };
}

/** One booking's zone-dashboard-relevant facts (MGR-1) — internal seed
 *  shape for the in-memory repo only; the real Prisma repo reads the same
 *  facts via `Booking.address.zoneId` + `Booking.job`. */
export interface ManagerDashboardBookingSeed {
  bookingId: string;
  zoneId: string;
  slotStartsAt: string;
  jobStatus?: JobStatus;
  arrivedAt?: string;
  /** Present once a Job exists for this booking (MGR-4's board only shows
   *  dispatched work — a booking with no job yet has nothing to put on a
   *  status column). */
  jobId?: string;
  workerId?: string;
  workerName?: string;
  vehicleMakeModel?: string;
  /** Present once the booking's address is geocoded — needed for `listRoutableJobs` (RTE-2). */
  addressGeo?: GeoPoint;
  /** The service's planned duration — needed for `listRoutableJobs` (RTE-2). */
  durationMinutes?: number;
}

/** In-memory `ManagerDashboardRepo` for tests and local dev. */
export function createInMemoryManagerDashboardRepo(
  seed: ManagerDashboardBookingSeed[] = []
): ManagerDashboardRepo {
  return {
    async getZoneDashboard({ zoneId, rangeStartIso, rangeEndIso, nowIso, slaGraceMinutes }) {
      const start = Date.parse(rangeStartIso);
      const end = Date.parse(rangeEndIso);
      const now = Date.parse(nowIso);
      const graceMs = slaGraceMinutes * 60_000;

      const today = seed.filter((b) => {
        const slotMs = Date.parse(b.slotStartsAt);
        return b.zoneId === zoneId && slotMs >= start && slotMs < end;
      });

      const bookingsToday = today.length;
      const jobsInProgress = today.filter(
        (b) => b.jobStatus === "IN_PROGRESS" || b.jobStatus === "ADDITIONAL_WORK"
      ).length;
      const completedToday = today.filter((b) => b.jobStatus === "COMPLETED").length;
      const pendingToday = bookingsToday - completedToday;
      const slaBreaches = today.filter((b) => {
        const threshold = Date.parse(b.slotStartsAt) + graceMs;
        const comparisonMs = b.arrivedAt ? Date.parse(b.arrivedAt) : now;
        return comparisonMs > threshold;
      }).length;

      const snapshot: ZoneDashboardSnapshot = {
        bookingsToday,
        jobsInProgress,
        completedToday,
        pendingToday,
        slaBreaches,
        openEscalations: 0,
      };
      return snapshot;
    },
    async listJobBoard({ zoneId, rangeStartIso, rangeEndIso }) {
      const start = Date.parse(rangeStartIso);
      const end = Date.parse(rangeEndIso);
      const cards: JobBoardCard[] = [];
      for (const b of seed) {
        const slotMs = Date.parse(b.slotStartsAt);
        if (b.zoneId !== zoneId || slotMs < start || slotMs >= end) continue;
        if (!b.jobId || !b.jobStatus) continue;
        cards.push({
          jobId: b.jobId,
          bookingId: b.bookingId,
          status: b.jobStatus,
          workerId: b.workerId ?? null,
          workerName: b.workerName ?? null,
          vehicleMakeModel: b.vehicleMakeModel ?? "",
          slotStartsAt: b.slotStartsAt,
        });
      }
      return cards;
    },
    async listRoutableJobs({ zoneId, rangeStartIso, rangeEndIso }) {
      const start = Date.parse(rangeStartIso);
      const end = Date.parse(rangeEndIso);
      const jobs: RoutableJob[] = [];
      for (const b of seed) {
        const slotMs = Date.parse(b.slotStartsAt);
        if (b.zoneId !== zoneId || slotMs < start || slotMs >= end) continue;
        if (b.jobStatus !== "ASSIGNED" || !b.jobId || !b.addressGeo || b.durationMinutes == null) continue;
        jobs.push({ jobId: b.jobId, addressGeo: b.addressGeo, durationMinutes: b.durationMinutes });
      }
      return jobs;
    },
  };
}

/** In-memory `InvoiceRepo` for tests and local dev. */
export function createInMemoryInvoiceRepo(seed: Invoice[] = []): InvoiceRepo & { invoices: Invoice[] } {
  const invoices = [...seed];
  return {
    invoices,
    async getByBookingId(bookingId) {
      return invoices.find((i) => i.bookingId === bookingId) ?? null;
    },
    async countInFinancialYear(financialYear) {
      return invoices.filter((i) => i.number.includes(`/${financialYear}/`)).length;
    },
    async save({ invoice, pdfStorageKey }) {
      const stored: Invoice = { ...invoice, pdfStorageKey };
      const idx = invoices.findIndex((i) => i.bookingId === invoice.bookingId);
      if (idx === -1) invoices.push(stored);
      else invoices[idx] = stored;
      return stored;
    },
  };
}

/** In-memory `QcRepo` seed — one flagged (or not) job with its review-relevant facts. */
export interface QcJobSeed {
  jobId: string;
  bookingId: string;
  zoneId: string;
  workerId: string | null;
  status: JobStatus;
  flagged: boolean;
  flagReason: QcFlagReason;
  reviewedAt: string | null;
  beforePhotoUrls: string[];
  afterPhotoUrls: string[];
  checklistComplete: boolean;
}

/** In-memory `QcRepo` for tests and local dev. */
export function createInMemoryQcRepo(
  jobs: QcJobSeed[] = [],
  notes: CoachingNote[] = []
): QcRepo & { jobs: QcJobSeed[]; notes: CoachingNote[] } {
  const store = [...jobs];
  const noteStore = [...notes];
  let counter = notes.length;
  return {
    jobs: store,
    notes: noteStore,
    async listFlaggedForZone(zoneId) {
      return store
        .filter((j) => j.zoneId === zoneId && j.flagged && j.reviewedAt === null)
        .map((j) => ({
          jobId: j.jobId,
          bookingId: j.bookingId,
          workerId: j.workerId,
          status: j.status,
          flagReason: j.flagReason,
          beforePhotoUrls: j.beforePhotoUrls,
          afterPhotoUrls: j.afterPhotoUrls,
          checklistComplete: j.checklistComplete,
          reviewedAt: j.reviewedAt,
        }));
    },
    async flag(jobId, reason) {
      const job = store.find((j) => j.jobId === jobId);
      if (job) {
        job.flagged = true;
        job.flagReason = reason;
      }
    },
    async markReviewed(jobId, atIso) {
      const job = store.find((j) => j.jobId === jobId);
      if (job) job.reviewedAt = atIso;
    },
    async addCoachingNote(input) {
      counter += 1;
      const note: CoachingNote = { ...input, id: `note_${counter}`, createdAt: new Date().toISOString() };
      noteStore.push(note);
      return note;
    },
    async listCoachingNotes(workerId) {
      return noteStore.filter((n) => n.workerId === workerId);
    },
  };
}

/** In-memory `PriceRuleRepo` for tests and local dev. */
export function createInMemoryPriceRuleRepo(seed: PriceRule[] = []): PriceRuleRepo {
  const rules = [...seed];
  let counter = seed.length;
  return {
    async list() {
      return [...rules];
    },
    async create(rule) {
      counter += 1;
      const created = { ...rule, id: `pr_${counter}` } as PriceRule;
      rules.push(created);
      return created;
    },
    async update(id, patch) {
      const idx = rules.findIndex((r) => r.id === id);
      if (idx === -1) throw new Error(`price rule ${id} not found`);
      rules[idx] = { ...rules[idx], ...patch } as PriceRule;
      return rules[idx] as PriceRule;
    },
  };
}

/** In-memory `AuditRepo` for tests and local dev — `.entries` exposes what was recorded. */
export function createInMemoryAuditRepo(): AuditRepo & { entries: AuditEntry[] } {
  const entries: AuditEntry[] = [];
  let counter = 0;
  return {
    entries,
    async record(entry) {
      counter += 1;
      const recorded: AuditEntry = { ...entry, id: `audit_${counter}`, createdAt: new Date().toISOString() };
      entries.unshift(recorded);
      return recorded;
    },
    async listRecent(limit) {
      return entries.slice(0, limit);
    },
  };
}

/** In-memory `AdminReportsRepo` seed — one revenue-relevant booking fact. */
export interface RevenueBookingSeed {
  zoneId: string;
  serviceItemId: string;
  totalPaise: number;
  createdAtIso: string;
  status: BookingStatus;
  /** For `dailyBookingCounts` (FCT-2) — optional so existing revenue-only
   *  seeds need no changes. */
  slotStartsAtIso?: string;
}

const REVENUE_STATUSES: readonly BookingStatus[] = [
  "CONFIRMED",
  "WORKER_ASSIGNED",
  "IN_SERVICE",
  "COMPLETED",
];

/** In-memory `AdminReportsRepo` for tests and local dev. */
export function createInMemoryAdminReportsRepo(seed: RevenueBookingSeed[] = []): AdminReportsRepo {
  const rows = [...seed];
  return {
    async revenueSummary({ fromIso, toIso }) {
      const from = Date.parse(fromIso);
      const to = Date.parse(toIso);
      const recognised = rows.filter((r) => {
        const t = Date.parse(r.createdAtIso);
        return REVENUE_STATUSES.includes(r.status) && t >= from && t < to;
      });
      const bucket = (keyOf: (r: RevenueBookingSeed) => string): RevenueBucket[] => {
        const map = new Map<string, RevenueBucket>();
        for (const r of recognised) {
          const key = keyOf(r);
          const b = map.get(key) ?? { key, totalPaise: 0, bookingCount: 0 };
          b.totalPaise += r.totalPaise;
          b.bookingCount += 1;
          map.set(key, b);
        }
        return [...map.values()].sort((a, b) => b.totalPaise - a.totalPaise);
      };
      return {
        totalPaise: recognised.reduce((s, r) => s + r.totalPaise, 0),
        bookingCount: recognised.length,
        byZone: bucket((r) => r.zoneId),
        byService: bucket((r) => r.serviceItemId),
      };
    },
    async dailyBookingCounts({ zoneId, fromDate, toDate }) {
      const counts = new Map<string, number>();
      for (const r of rows) {
        if (r.zoneId !== zoneId || !r.slotStartsAtIso || !REVENUE_STATUSES.includes(r.status)) continue;
        const date = r.slotStartsAtIso.slice(0, 10);
        if (date < fromDate || date > toDate) continue;
        counts.set(date, (counts.get(date) ?? 0) + 1);
      }
      return [...counts.entries()].map(([date, bookingCount]) => ({ date, bookingCount })).sort((a, b) => a.date.localeCompare(b.date));
    },
  };
}

/** In-memory `AdditionalWorkRepo` for tests and local dev. */
export function createInMemoryAdditionalWorkRepo(
  seed: AdditionalWorkRequest[] = []
): AdditionalWorkRepo & { requests: AdditionalWorkRequest[] } {
  const requests = [...seed];
  let counter = seed.length;
  return {
    requests,
    async raise(input) {
      counter += 1;
      const req: AdditionalWorkRequest = {
        id: `awr_${counter}`,
        jobId: input.jobId,
        ...(input.catalogItemId ? { catalogItemId: input.catalogItemId } : {}),
        ...(input.upsellItemId ? { upsellItemId: input.upsellItemId } : {}),
        ...(input.customDescription ? { customDescription: input.customDescription } : {}),
        quotedPricePaise: input.quotedPricePaise,
        photoIds: input.photoIds ?? [],
        status: "PENDING",
        requiresManagerApproval: input.requiresManagerApproval,
        expiresAt: input.expiresAt,
      };
      requests.push(req);
      return req;
    },
    async getById(id) {
      return requests.find((r) => r.id === id) ?? null;
    },
    async listForJob(jobId) {
      return requests.filter((r) => r.jobId === jobId);
    },
    async setStatus(id, status, patch) {
      const idx = requests.findIndex((r) => r.id === id);
      if (idx === -1) throw new Error(`additional-work request ${id} not found`);
      requests[idx] = {
        ...requests[idx],
        status,
        ...(patch?.customerRespondedAt ? { customerRespondedAt: patch.customerRespondedAt } : {}),
      } as AdditionalWorkRequest;
      return requests[idx] as AdditionalWorkRequest;
    },
    async setManagerApproved(id, managerId) {
      const idx = requests.findIndex((r) => r.id === id);
      if (idx === -1) throw new Error(`additional-work request ${id} not found`);
      requests[idx] = { ...requests[idx], managerApprovedById: managerId } as AdditionalWorkRequest;
      return requests[idx] as AdditionalWorkRequest;
    },
    async expireStale(nowIso) {
      const now = Date.parse(nowIso);
      let n = 0;
      for (const r of requests) {
        if (r.status === "PENDING" && Date.parse(r.expiresAt) <= now) {
          r.status = "EXPIRED";
          n += 1;
        }
      }
      return n;
    },
  };
}

/** In-memory `ReviewRepo` for tests and local dev. */
export function createInMemoryReviewRepo(seed: Review[] = []): ReviewRepo & { reviews: Review[] } {
  const reviews = [...seed];
  let counter = seed.length;
  return {
    reviews,
    async getByBooking(bookingId) {
      return reviews.find((r) => r.bookingId === bookingId) ?? null;
    },
    async create(input) {
      counter += 1;
      const review: Review = {
        id: `rev_${counter}`,
        bookingId: input.bookingId,
        workerId: input.workerId,
        customerId: input.customerId,
        rating: input.rating,
        tags: input.tags,
        ...(input.comment ? { comment: input.comment } : {}),
        createdAt: new Date().toISOString(),
      };
      reviews.push(review);
      return review;
    },
    async workerSummary(workerId) {
      const mine = reviews.filter((r) => r.workerId === workerId);
      const tagCounts: Record<string, number> = {};
      for (const r of mine) for (const t of r.tags) tagCounts[t] = (tagCounts[t] ?? 0) + 1;
      return {
        workerId,
        reviewCount: mine.length,
        averageRating: mine.length ? mine.reduce((s, r) => s + r.rating, 0) / mine.length : 0,
        tagCounts,
      };
    },
  };
}

/** In-memory `TipRepo` for tests and local dev (TIP-1). */
export function createInMemoryTipRepo(seed: Tip[] = []): TipRepo & { tips: Tip[] } {
  const tips = [...seed];
  let counter = seed.length;
  return {
    tips,
    async getByBookingId(bookingId) {
      return tips.find((t) => t.bookingId === bookingId) ?? null;
    },
    async record({ bookingId, amountPaise }) {
      if (tips.some((t) => t.bookingId === bookingId)) {
        throw new Error(`a tip already exists for booking ${bookingId}`);
      }
      counter += 1;
      const tip: Tip = {
        id: `tip_${counter}`,
        bookingId,
        amountPaise,
        createdAt: new Date().toISOString(),
      };
      tips.push(tip);
      return tip;
    },
  };
}

/** In-memory `ConsumableRepo` for tests and local dev (WKR-2). `jobZones` maps
 *  `jobId -> zoneId` — a Prisma repo resolves that via Job -> Booking ->
 *  Address.zoneId live; a fixture just states it up front. */
export function createInMemoryConsumableRepo(
  seed: ConsumableUsageEntry[] = [],
  jobZones: Record<string, string> = {},
  jobWorkers: Record<string, string> = {},
): ConsumableRepo & { entries: ConsumableUsageEntry[] } {
  const entries = [...seed];
  let counter = seed.length;
  return {
    entries,
    async logUsage({ jobId, item, quantity }) {
      counter += 1;
      const entry: ConsumableUsageEntry = {
        id: `cu_${counter}`,
        jobId,
        item,
        quantity,
        loggedAt: new Date().toISOString(),
      };
      entries.push(entry);
      return entry;
    },
    async forJob(jobId) {
      return entries.filter((e) => e.jobId === jobId);
    },
    async usageSummaryForZone({ zoneId, fromIso, toIso }) {
      const totals = new Map<ConsumableItem, number>();
      for (const e of entries) {
        if (jobZones[e.jobId] !== zoneId) continue;
        if (e.loggedAt < fromIso || e.loggedAt >= toIso) continue;
        totals.set(e.item, (totals.get(e.item) ?? 0) + e.quantity);
      }
      const alerts: RestockAlert[] = [];
      for (const [item, totalQuantity] of totals) {
        alerts.push({ item, totalQuantity, restockNeeded: totalQuantity >= RESTOCK_THRESHOLDS[item] });
      }
      return alerts.sort((a, b) => b.totalQuantity - a.totalQuantity);
    },
    async usageByWorkerForZone({ zoneId, item, fromIso, toIso }) {
      const byWorker = new Map<string, { totalQuantity: number; jobIds: Set<string> }>();
      for (const e of entries) {
        if (e.item !== item) continue;
        if (jobZones[e.jobId] !== zoneId) continue;
        if (e.loggedAt < fromIso || e.loggedAt >= toIso) continue;
        const workerId = jobWorkers[e.jobId];
        if (!workerId) continue;
        const acc = byWorker.get(workerId) ?? { totalQuantity: 0, jobIds: new Set<string>() };
        acc.totalQuantity += e.quantity;
        acc.jobIds.add(e.jobId);
        byWorker.set(workerId, acc);
      }
      return [...byWorker.entries()].map(([workerId, v]) => ({
        workerId,
        totalQuantity: v.totalQuantity,
        jobCount: v.jobIds.size,
      }));
    },
  };
}

/** In-memory `UpsellRepo` for tests and local dev (ADM-3). */
export function createInMemoryUpsellRepo(seed: UpsellItem[] = []): UpsellRepo & { items: UpsellItem[] } {
  const items = [...seed];
  let counter = seed.length;
  return {
    items,
    async listActive() {
      return items.filter((i) => i.active);
    },
    async listAll() {
      return items;
    },
    async getById(id) {
      return items.find((i) => i.id === id) ?? null;
    },
    async create(item) {
      counter += 1;
      const created: UpsellItem = { ...item, id: `up_${counter}`, createdAt: new Date().toISOString() };
      items.push(created);
      return created;
    },
    async update(id, patch: UpsellItemPatch) {
      const index = items.findIndex((i) => i.id === id);
      if (index === -1) throw new Error(`upsell item ${id} not found`);
      items[index] = { ...items[index], ...patch } as UpsellItem;
      return items[index] as UpsellItem;
    },
  };
}

/** In-memory `WalletRepo` for tests and local dev (WAL-1..3). */
export function createInMemoryWalletRepo(
  seed: WalletLedgerEntry[] = [],
): WalletRepo & { entries: WalletLedgerEntry[] } {
  const entries = [...seed];
  let counter = seed.length;

  function currentBalance(customerId: string): number {
    return entries.filter((e) => e.customerId === customerId).reduce((sum, e) => sum + e.amountPaise, 0);
  }

  function write(input: WalletLedgerInput, signedAmount: number): WalletLedgerEntry {
    counter += 1;
    const entry: WalletLedgerEntry = {
      id: `wal_${counter}`,
      customerId: input.customerId,
      amountPaise: signedAmount,
      reason: input.reason,
      ...(input.refId ? { refId: input.refId } : {}),
      createdAt: new Date().toISOString(),
    };
    entries.push(entry);
    return entry;
  }

  return {
    entries,
    async balance(customerId) {
      return currentBalance(customerId);
    },
    async history(customerId) {
      return entries.filter((e) => e.customerId === customerId);
    },
    async credit(input) {
      return write(input, Math.abs(input.amountPaise));
    },
    async debit(input) {
      const requested = Math.abs(input.amountPaise);
      const available = currentBalance(input.customerId);
      if (requested > available) {
        throw new InsufficientWalletBalanceError(input.customerId, available, requested);
      }
      return write(input, -requested);
    },
  };
}

/** In-memory `ReferralRepo` for tests and local dev (REF-1/2). */
export function createInMemoryReferralRepo(
  codes: ReferralCode[] = [],
  redemptions: ReferralRedemption[] = [],
): ReferralRepo & { codes: ReferralCode[]; redemptions: ReferralRedemption[] } {
  let codeCounter = codes.length;
  let redemptionCounter = redemptions.length;

  return {
    codes,
    redemptions,
    async getOrCreateForCustomer(customerId, generateCode) {
      const existing = codes.find((c) => c.customerId === customerId);
      if (existing) return existing;

      let code = generateCode();
      while (codes.some((c) => c.code === code)) code = generateCode();

      codeCounter += 1;
      const created: ReferralCode = {
        id: `refc_${codeCounter}`,
        customerId,
        code,
        createdAt: new Date().toISOString(),
      };
      codes.push(created);
      return created;
    },
    async findByCode(code) {
      return codes.find((c) => c.code === code) ?? null;
    },
    async hasRedeemed(customerId) {
      return redemptions.some((r) => r.referredCustomerId === customerId);
    },
    async recordRedemption(input: NewReferralRedemption) {
      if (redemptions.some((r) => r.referredCustomerId === input.referredCustomerId)) {
        throw new Error(`${input.referredCustomerId} has already redeemed a referral code`);
      }
      redemptionCounter += 1;
      const redemption: ReferralRedemption = {
        id: `refr_${redemptionCounter}`,
        ...input,
        createdAt: new Date().toISOString(),
      };
      redemptions.push(redemption);
      return redemption;
    },
    async redemptionsForReferrer(customerId) {
      return redemptions.filter((r) => r.referrerCustomerId === customerId);
    },
  };
}

/** Flat per-job fixture for the in-memory `PerformanceRepo` (PERF-1) — a
 *  Prisma repo does the real Job/Booking/AdditionalWorkRequest joins live. */
export interface WorkerJobPerfSeed {
  workerId: string;
  status: JobStatus;
  completedAtIso: string | null;
  arrivedAtIso: string | null;
  slotStartsAtIso: string;
}

export interface WorkerAdditionalWorkSeed {
  workerId: string;
  createdAtIso: string;
  status: AdditionalWorkStatus;
}

/** In-memory `PerformanceRepo` for tests and local dev (PERF-1). */
export function createInMemoryPerformanceRepo(
  jobs: WorkerJobPerfSeed[] = [],
  requests: WorkerAdditionalWorkSeed[] = [],
): PerformanceRepo {
  return {
    async metricsForWorker(workerId, { fromIso, toIso }) {
      const from = Date.parse(fromIso);
      const to = Date.parse(toIso);
      const inRange = (iso: string) => {
        const t = Date.parse(iso);
        return t >= from && t < to;
      };

      const completedJobs = jobs.filter(
        (j) => j.workerId === workerId && j.status === "COMPLETED" && j.completedAtIso && inRange(j.completedAtIso),
      );

      const withArrival = completedJobs.filter((j) => j.arrivedAtIso);
      const onTime = withArrival.filter(
        (j) => Date.parse(j.arrivedAtIso!) - Date.parse(j.slotStartsAtIso) <= PUNCTUALITY_GRACE_MINUTES * 60_000,
      );
      const punctualityPct = withArrival.length === 0 ? 0 : Math.round((onTime.length / withArrival.length) * 100);

      const workerRequests = requests.filter((r) => r.workerId === workerId && inRange(r.createdAtIso));
      const approved = workerRequests.filter((r) => r.status === "APPROVED");
      const upsellConversionPct =
        workerRequests.length === 0 ? 0 : Math.round((approved.length / workerRequests.length) * 100);

      return {
        workerId,
        jobsCompleted: completedJobs.length,
        punctualityPct,
        upsellConversionPct,
      };
    },
  };
}

/** In-memory `InventoryRepo` for tests and local dev (INV2-1). A (hub, item)
 *  pair only appears in `levels` once it's been restocked at least once —
 *  that absence is what makes it "untracked". */
export function createInMemoryInventoryRepo(seed: InventoryStockLevel[] = []): InventoryRepo {
  const levels = [...seed];

  return {
    async levelFor(hubId, item) {
      const row = levels.find((l) => l.hubId === hubId && l.item === item);
      return row ? row.quantityOnHand : null;
    },
    async levelsForHub(hubId) {
      return levels.filter((l) => l.hubId === hubId);
    },
    async decrement(hubId, item, quantity) {
      const row = levels.find((l) => l.hubId === hubId && l.item === item);
      if (!row) return null; // untracked — no constraint
      if (quantity > row.quantityOnHand) {
        throw new InsufficientStockError(hubId, item, row.quantityOnHand, quantity);
      }
      row.quantityOnHand -= quantity;
      return row;
    },
    async restock(hubId, item, quantity) {
      const row = levels.find((l) => l.hubId === hubId && l.item === item);
      if (row) {
        row.quantityOnHand += quantity;
        return row;
      }
      const created: InventoryStockLevel = { hubId, item, quantityOnHand: quantity };
      levels.push(created);
      return created;
    },
  };
}

/** In-memory `SubscriptionPlanRepo` for tests and local dev (SUB-1). */
export function createInMemorySubscriptionPlanRepo(
  seed: SubscriptionPlan[] = [],
): SubscriptionPlanRepo & { plans: SubscriptionPlan[] } {
  const plans = [...seed];
  let counter = seed.length;
  return {
    plans,
    async listActive() {
      return plans.filter((p) => p.active);
    },
    async listAll() {
      return plans;
    },
    async getById(id) {
      return plans.find((p) => p.id === id) ?? null;
    },
    async create(plan: NewSubscriptionPlan) {
      counter += 1;
      const created: SubscriptionPlan = { ...plan, id: `plan_${counter}`, createdAt: new Date().toISOString() };
      plans.push(created);
      return created;
    },
    async update(id, patch) {
      const index = plans.findIndex((p) => p.id === id);
      if (index === -1) throw new Error(`subscription plan ${id} not found`);
      plans[index] = { ...plans[index], ...patch } as SubscriptionPlan;
      return plans[index] as SubscriptionPlan;
    },
  };
}

/** In-memory `SubscriptionRepo` for tests and local dev (SUB-2). */
export function createInMemorySubscriptionRepo(
  seed: Subscription[] = [],
): SubscriptionRepo & { subscriptions: Subscription[] } {
  const subscriptions = [...seed];
  let counter = seed.length;
  return {
    subscriptions,
    async getActiveForCustomer(customerId) {
      return subscriptions.find((s) => s.customerId === customerId && s.status === "ACTIVE") ?? null;
    },
    async getCurrentForCustomer(customerId) {
      return (
        subscriptions.find(
          (s) => s.customerId === customerId && (s.status === "ACTIVE" || s.status === "PAUSED")
        ) ?? null
      );
    },
    async getById(id) {
      return subscriptions.find((s) => s.id === id) ?? null;
    },
    async create(input) {
      if (subscriptions.some((s) => s.customerId === input.customerId && s.status === "ACTIVE")) {
        throw new ActiveSubscriptionExistsError(input.customerId);
      }
      counter += 1;
      const created: Subscription = {
        id: `sub_${counter}`,
        customerId: input.customerId,
        planId: input.planId,
        status: "ACTIVE",
        currentPeriodEnd: input.currentPeriodEnd,
        creditsRemaining: input.creditsRemaining,
        pausedAt: null,
        createdAt: new Date().toISOString(),
      };
      subscriptions.push(created);
      return created;
    },
    async patch(id, patch) {
      const index = subscriptions.findIndex((s) => s.id === id);
      if (index === -1) throw new Error(`subscription ${id} not found`);
      subscriptions[index] = { ...subscriptions[index], ...patch } as Subscription;
      return subscriptions[index] as Subscription;
    },
    async redeemCredit(id) {
      const index = subscriptions.findIndex((s) => s.id === id);
      if (index === -1) throw new Error(`subscription ${id} not found`);
      const sub = subscriptions[index] as Subscription;
      if (sub.creditsRemaining <= 0) throw new NoCreditsRemainingError(id);
      subscriptions[index] = { ...sub, creditsRemaining: sub.creditsRemaining - 1 };
      return subscriptions[index] as Subscription;
    },
  };
}

/** In-memory `HistoryRepo` seed keyed by vehicle. */
export interface HistorySeed {
  [vehicleId: string]: ServiceHistoryEntry[];
}

/** In-memory `HistoryRepo` for tests and local dev. */
export function createInMemoryHistoryRepo(seed: HistorySeed = {}): HistoryRepo {
  return {
    async forVehicle(vehicleId) {
      return [...(seed[vehicleId] ?? [])].sort((a, b) => b.completedAtIso.localeCompare(a.completedAtIso));
    },
  };
}

/** In-memory `NotificationRepo` for tests and local dev — `.records` exposes what was recorded. */
export function createInMemoryNotificationRepo(): NotificationRepo & {
  records: { dedupeKey: string; event: NotificationEvent; channels: NotificationChannel[]; payload: Record<string, unknown> }[];
} {
  const records: {
    dedupeKey: string;
    event: NotificationEvent;
    channels: NotificationChannel[];
    payload: Record<string, unknown>;
  }[] = [];
  return {
    records,
    async recordIfNew({ bookingId, event, channels, payload }) {
      const dedupeKey = `${bookingId}:${event}`;
      if (records.some((r) => r.dedupeKey === dedupeKey)) return false;
      records.push({ dedupeKey, event, channels, payload });
      return true;
    },
  };
}

/** In-memory `MarketingRepo` for tests and local dev (MKT-2/3) — each seed IS
 *  the array its method returns; no assembly logic to fake. */
export function createInMemoryMarketingRepo(
  profiles: CustomerSegmentProfile[] = [],
  activity: CustomerActivity[] = []
): MarketingRepo {
  return {
    async customerProfiles() {
      return profiles;
    },
    async customerActivity() {
      return activity;
    },
  };
}

/** In-memory `CampaignRepo` for tests and local dev (MKT-2). */
export function createInMemoryCampaignRepo(
  seed: Campaign[] = []
): CampaignRepo & { campaigns: Campaign[]; sends: { campaignId: string; customerId: string }[] } {
  const campaigns = [...seed];
  const sends: { campaignId: string; customerId: string }[] = [];
  let counter = seed.length;
  return {
    campaigns,
    sends,
    async create(input: NewCampaign) {
      counter += 1;
      const created: Campaign = { id: `camp_${counter}`, createdAt: new Date().toISOString(), ...input };
      campaigns.push(created);
      return created;
    },
    async getById(id) {
      return campaigns.find((c) => c.id === id) ?? null;
    },
    async listAll() {
      return campaigns;
    },
    async recordSendIfNew(campaignId, customerId) {
      if (sends.some((s) => s.campaignId === campaignId && s.customerId === customerId)) return false;
      sends.push({ campaignId, customerId });
      return true;
    },
  };
}

/** In-memory `NpsRepo` for tests and local dev (NPS-2). `bookingZones`
 *  mirrors `ConsumableRepo`'s `jobZones` side-map convention — this repo
 *  has no join to `Address.zoneId` of its own. */
export function createInMemoryNpsRepo(
  seed: NpsResponse[] = [],
  bookingZones: Record<string, string> = {}
): NpsRepo & { responses: NpsResponse[] } {
  const responses = [...seed];
  let counter = seed.length;
  return {
    responses,
    async getByBooking(bookingId) {
      return responses.find((r) => r.bookingId === bookingId) ?? null;
    },
    async create(input) {
      counter += 1;
      const response: NpsResponse = {
        id: `nps_${counter}`,
        bookingId: input.bookingId,
        customerId: input.customerId,
        score: input.score,
        ...(input.comment ? { comment: input.comment } : {}),
        createdAt: new Date().toISOString(),
      };
      responses.push(response);
      return response;
    },
    async scoresInRange({ zoneId, fromIso, toIso }) {
      return responses
        .filter((r) => zoneId == null || bookingZones[r.bookingId] === zoneId)
        .filter((r) => r.createdAt >= fromIso && r.createdAt < toIso)
        .map((r) => ({ score: r.score }));
    },
  };
}

const ACTIVE_CLAIM_STATUSES: readonly DamageClaimStatus[] = ["OPEN", "UNDER_REVIEW"];

/** In-memory `ClaimRepo` for tests and local dev (CLAIM-1). `bookingZones`
 *  mirrors `ConsumableRepo`/`NpsRepo`'s zone side-map convention. */
export function createInMemoryClaimRepo(
  seed: DamageClaim[] = [],
  bookingZones: Record<string, string> = {}
): ClaimRepo & { claims: DamageClaim[] } {
  const claims = [...seed];
  let counter = seed.length;
  return {
    claims,
    async create(input) {
      counter += 1;
      const claim: DamageClaim = {
        id: `claim_${counter}`,
        bookingId: input.bookingId,
        jobId: input.jobId,
        customerId: input.customerId,
        description: input.description,
        status: "OPEN",
        managerId: null,
        managerRecommendsApprove: null,
        compensationPaise: null,
        resolvedByAdminId: null,
        createdAt: new Date().toISOString(),
      };
      claims.push(claim);
      return claim;
    },
    async getById(id) {
      return claims.find((c) => c.id === id) ?? null;
    },
    async getActiveForBooking(bookingId) {
      return claims.find((c) => c.bookingId === bookingId && ACTIVE_CLAIM_STATUSES.includes(c.status)) ?? null;
    },
    async listForCustomer(customerId) {
      return claims.filter((c) => c.customerId === customerId);
    },
    async listForZone(zoneId, statuses) {
      return claims.filter((c) => bookingZones[c.bookingId] === zoneId && statuses.includes(c.status));
    },
    async listAll(statuses) {
      return claims.filter((c) => statuses.includes(c.status));
    },
    async patch(id, patch) {
      const index = claims.findIndex((c) => c.id === id);
      if (index === -1) throw new Error(`claim ${id} not found`);
      const updated = { ...claims[index], ...patch } as DamageClaim;
      claims[index] = updated;
      return updated;
    },
  };
}
