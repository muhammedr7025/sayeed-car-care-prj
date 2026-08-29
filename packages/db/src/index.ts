import { PrismaClient } from "@prisma/client";

export { Prisma, PrismaClient } from "@prisma/client";
export { createPrismaOtpStore, type OtpChallengeRow } from "./otp-store";
export { createPrismaVehicleRepo } from "./vehicle-repo";
export { createPrismaUserRepo } from "./user-repo";
export { createPrismaCatalogRepo } from "./catalog-repo";
export { createPrismaSchedulingRepo } from "./scheduling-repo";
export { createPrismaAddressRepo } from "./address-repo";
export { createPrismaBookingRepo } from "./booking-repo";
export { createPrismaProcessedEventStore } from "./webhook-events-repo";
export { createPrismaZoneRepo } from "./zone-repo";
export { createPrismaWaitlistRepo } from "./waitlist-repo";
export { createPrismaSocietyRepo } from "./society-repo";
export { createPrismaHubRepo } from "./hub-repo";
export { createPrismaShiftRepo } from "./shift-repo";
export { createPrismaJobRepo } from "./job-repo";
export { createPrismaPromoRepo } from "./promo-repo";
export { createPrismaPhotoRepo } from "./photo-repo";
export { createPrismaChecklistRepo } from "./checklist-repo";
export { createPrismaManagerDashboardRepo } from "./manager-dashboard-repo";
export { withRollback } from "./testing";

const globalForPrisma = globalThis as unknown as { sayyedPrisma?: PrismaClient };

/** Process-wide singleton — prevents connection exhaustion under dev hot-reload.
 *  No connection is opened until the first query. */
export const prisma: PrismaClient = globalForPrisma.sayyedPrisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.sayyedPrisma = prisma;
}
export { createPrismaInvoiceRepo } from "./invoice-repo";
export { createPrismaQcRepo } from "./qc-repo";
export { createPrismaPriceRuleRepo } from "./price-rule-repo";
export { createPrismaAuditRepo } from "./audit-repo";
export { createPrismaAdminReportsRepo } from "./admin-reports-repo";
export { createPrismaAdditionalWorkRepo } from "./additional-work-repo";
export { createPrismaReviewRepo } from "./review-repo";
export { createPrismaTipRepo } from "./tip-repo";
export { createPrismaHistoryRepo } from "./history-repo";
export { createPrismaNotificationRepo } from "./notification-repo";
export { createPrismaConsumableRepo } from "./consumable-repo";
export { createPrismaUpsellRepo } from "./upsell-repo";
export { createPrismaWalletRepo } from "./wallet-repo";
export { createPrismaReferralRepo } from "./referral-repo";
export { createPrismaPerformanceRepo } from "./performance-repo";
export { createPrismaInventoryRepo } from "./inventory-repo";
export { createPrismaSubscriptionPlanRepo } from "./subscription-plan-repo";
export { createPrismaSubscriptionRepo } from "./subscription-repo";
export { createPrismaMarketingRepo } from "./marketing-repo";
export { createPrismaCampaignRepo } from "./campaign-repo";
export { createPrismaNpsRepo } from "./nps-repo";
export { createPrismaClaimRepo } from "./claim-repo";
export { DPDP_RETENTION_DAYS, isExpired, purgeExpiredPii } from "./retention";
export type { PiiDataClass } from "./retention";
