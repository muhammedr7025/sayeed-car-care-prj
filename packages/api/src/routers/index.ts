import { router } from "../trpc";
import { authRouter } from "./auth";
import { healthRouter } from "./health";
import { pricingRouter } from "./pricing";
import { jobRouter } from "./job";
import { checklistRouter } from "./checklist";
import { vehicleRouter } from "./vehicle";
import { catalogRouter } from "./catalog";
import { slotsRouter } from "./slots";
import { bookingRouter } from "./booking";
import { paymentRouter } from "./payment";
import { addressRouter } from "./address";
import { societyRouter } from "./society";
import { shiftRouter } from "./shift";
import { managerRouter } from "./manager";
import { invoiceRouter } from "./invoice";
import { dispatchRouter } from "./dispatch";
import { qcRouter } from "./qc";
import { adminRouter } from "./admin";
import { additionalWorkRouter } from "./additional-work";
import { reviewRouter } from "./review";
import { profileRouter } from "./profile";
import { tipRouter } from "./tip";
import { consumableRouter } from "./consumable";
import { walletRouter } from "./wallet";
import { referralRouter } from "./referral";
import { subscriptionRouter } from "./subscription";
import { npsRouter } from "./nps";
import { claimRouter } from "./claim";
import { mediaRouter } from "./media";

export const appRouter = router({
  auth: authRouter,
  health: healthRouter,
  pricing: pricingRouter,
  job: jobRouter,
  checklist: checklistRouter,
  vehicle: vehicleRouter,
  catalog: catalogRouter,
  slots: slotsRouter,
  booking: bookingRouter,
  payment: paymentRouter,
  address: addressRouter,
  society: societyRouter,
  shift: shiftRouter,
  manager: managerRouter,
  invoice: invoiceRouter,
  dispatch: dispatchRouter,
  qc: qcRouter,
  admin: adminRouter,
  additionalWork: additionalWorkRouter,
  review: reviewRouter,
  profile: profileRouter,
  tip: tipRouter,
  consumable: consumableRouter,
  wallet: walletRouter,
  referral: referralRouter,
  subscription: subscriptionRouter,
  nps: npsRouter,
  claim: claimRouter,
  media: mediaRouter,
});

export type AppRouter = typeof appRouter;
