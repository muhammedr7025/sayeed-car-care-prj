import { createTRPCContext } from "@trpc/tanstack-react-query";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "@sayyed/api";

export const { TRPCProvider, useTRPC } = createTRPCContext<AppRouter>();

/** Inferred procedure output types, e.g. `RouterOutputs["manager"]["dashboard"]`. */
export type RouterOutputs = inferRouterOutputs<AppRouter>;
