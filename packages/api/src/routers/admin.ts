import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { ServiceCatalogItemSchema, AddOnSchema } from "@sayyed/types";
import { router, adminProcedure } from "../trpc";
import { assertRepos } from "../repos";

const NewServiceSchema = ServiceCatalogItemSchema.omit({ id: true, createdAt: true });
const ServicePatchSchema = NewServiceSchema.partial();
const NewAddOnSchema = AddOnSchema.omit({ id: true, createdAt: true });
const AddOnPatchSchema = NewAddOnSchema.partial();

/**
 * Admin-only service-catalog CRUD (ADM-1). Every read/write goes straight
 * to `CatalogRepo` — `pricing.quote` reads the same repo with no cache, so
 * a price change here is reflected on the customer's very next quote.
 * `active: false` is the "delete" — a service a booking still references is
 * never hard-deleted.
 */
export const adminRouter = router({
  catalogServices: adminProcedure.query(async ({ ctx }) => {
    assertRepos(ctx);
    return ctx.repos.catalog.listAllServices();
  }),

  createService: adminProcedure.input(NewServiceSchema).mutation(async ({ ctx, input }) => {
    assertRepos(ctx);
    return ctx.repos.catalog.createService(input);
  }),

  updateService: adminProcedure
    .input(z.object({ id: z.string().min(1), patch: ServicePatchSchema }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const existing = await ctx.repos.catalog.getById(input.id);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "unknown service" });
      return ctx.repos.catalog.updateService(input.id, input.patch);
    }),

  catalogAddOns: adminProcedure.query(async ({ ctx }) => {
    assertRepos(ctx);
    return ctx.repos.catalog.listAllAddOns();
  }),

  createAddOn: adminProcedure.input(NewAddOnSchema).mutation(async ({ ctx, input }) => {
    assertRepos(ctx);
    return ctx.repos.catalog.createAddOn(input);
  }),

  updateAddOn: adminProcedure
    .input(z.object({ id: z.string().min(1), patch: AddOnPatchSchema }))
    .mutation(async ({ ctx, input }) => {
      assertRepos(ctx);
      const [existing] = await ctx.repos.catalog.addOnsByIds([input.id]);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "unknown add-on" });
      return ctx.repos.catalog.updateAddOn(input.id, input.patch);
    }),
});
