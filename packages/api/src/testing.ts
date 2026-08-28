import { createInMemoryProcessedEventStore } from "@sayyed/payments";
import type { Context } from "./context";
import {
  type Repos,
  createInMemoryVehicleRepo,
  createInMemoryCatalogRepo,
  createInMemorySchedulingRepo,
  createInMemoryAddressRepo,
  createInMemoryBookingRepo,
  createInMemoryZoneRepo,
  createInMemoryWaitlistRepo,
  createInMemorySocietyRepo,
  createInMemoryUserRepo,
  createInMemoryHubRepo,
  createInMemoryShiftRepo,
  createInMemoryJobRepo,
  createInMemoryPromoRepo,
  createInMemoryPhotoRepo,
  createInMemoryChecklistRepo,
  createInMemoryManagerDashboardRepo,
  createInMemoryInvoiceRepo,
  createInMemoryQcRepo,
  createInMemoryPriceRuleRepo,
  createInMemoryAuditRepo,
  createInMemoryAdminReportsRepo,
  createInMemoryAdditionalWorkRepo,
  createInMemoryReviewRepo,
  createInMemoryTipRepo,
  createInMemoryConsumableRepo,
  createInMemoryUpsellRepo,
  createInMemoryHistoryRepo,
  createInMemoryNotificationRepo,
} from "./repos";

/** A full in-memory `Repos` bundle; override only the ports a test drives. */
export function makeTestRepos(overrides: Partial<Repos> = {}): Repos {
  return {
    vehicle: createInMemoryVehicleRepo(),
    catalog: createInMemoryCatalogRepo(),
    scheduling: createInMemorySchedulingRepo(),
    address: createInMemoryAddressRepo(),
    booking: createInMemoryBookingRepo(),
    zone: createInMemoryZoneRepo(),
    waitlist: createInMemoryWaitlistRepo(),
    society: createInMemorySocietyRepo(),
    user: createInMemoryUserRepo(),
    hub: createInMemoryHubRepo(),
    shift: createInMemoryShiftRepo(),
    job: createInMemoryJobRepo(),
    promo: createInMemoryPromoRepo(),
    photo: createInMemoryPhotoRepo(),
    checklist: createInMemoryChecklistRepo(),
    managerDashboard: createInMemoryManagerDashboardRepo(),
    invoice: createInMemoryInvoiceRepo(),
    qc: createInMemoryQcRepo(),
    priceRule: createInMemoryPriceRuleRepo(),
    audit: createInMemoryAuditRepo(),
    adminReports: createInMemoryAdminReportsRepo(),
    additionalWork: createInMemoryAdditionalWorkRepo(),
    review: createInMemoryReviewRepo(),
    tip: createInMemoryTipRepo(),
    consumable: createInMemoryConsumableRepo(),
    upsell: createInMemoryUpsellRepo(),
    history: createInMemoryHistoryRepo(),
    notification: createInMemoryNotificationRepo(),
    processedEvents: createInMemoryProcessedEventStore(),
    ...overrides,
  };
}

/** A fully-formed `Context` for router tests. Override only what a test needs. */
export function makeTestContext(overrides: Partial<Context> = {}): Context {
  return {
    principal: null,
    prisma: null,
    otp: null,
    repos: null,
    payments: null,
    invoiceDelivery: null,
    notificationSender: null,
    now: () => 1_700_000_000_000,
    ...overrides,
  };
}
