import { router } from "../trpc";
import { authRouter } from "./auth";
import { healthRouter } from "./health";
import { pricingRouter } from "./pricing";
import { jobRouter } from "./job";
import { vehicleRouter } from "./vehicle";
import { catalogRouter } from "./catalog";
import { slotsRouter } from "./slots";
import { bookingRouter } from "./booking";

export const appRouter = router({
  auth: authRouter,
  health: healthRouter,
  pricing: pricingRouter,
  job: jobRouter,
  vehicle: vehicleRouter,
  catalog: catalogRouter,
  slots: slotsRouter,
  booking: bookingRouter,
});

export type AppRouter = typeof appRouter;
