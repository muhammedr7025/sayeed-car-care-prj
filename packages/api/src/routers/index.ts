import { router } from "../trpc";
import { authRouter } from "./auth";
import { healthRouter } from "./health";
import { pricingRouter } from "./pricing";
import { jobRouter } from "./job";

export const appRouter = router({
  auth: authRouter,
  health: healthRouter,
  pricing: pricingRouter,
  job: jobRouter,
});

export type AppRouter = typeof appRouter;
