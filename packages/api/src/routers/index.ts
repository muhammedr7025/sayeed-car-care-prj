import { router } from "../trpc";
import { authRouter } from "./auth";
import { healthRouter } from "./health";
import { pricingRouter } from "./pricing";
import { jobRouter } from "./job";
import { vehicleRouter } from "./vehicle";
import { catalogRouter } from "./catalog";

export const appRouter = router({
  auth: authRouter,
  health: healthRouter,
  pricing: pricingRouter,
  job: jobRouter,
  vehicle: vehicleRouter,
  catalog: catalogRouter,
});

export type AppRouter = typeof appRouter;
