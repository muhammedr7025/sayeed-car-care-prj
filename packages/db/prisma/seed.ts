import { PrismaClient } from "@prisma/client";

/**
 * Dev/demo catalog seed (CAT-1). Idempotent — every row has a stable id and
 * uses `upsert`, so re-running this is always safe. Real catalog management
 * is ADM-1 (an admin CRUD UI); this just gets a local Postgres (INF-1) out
 * of "empty" so the Customer Portal has something real to browse and book
 * against without hand-inserting rows.
 *
 * Run with `pnpm --filter @sayyed/db exec prisma db seed` (needs INF-1 — a
 * running Postgres the schema has been migrated/pushed into).
 */
const prisma = new PrismaClient();

const services = [
  {
    id: "svc_express_wash",
    name: "Express Wash",
    tier: "EXPRESS_WASH" as const,
    description: "A quick exterior foam wash and dry — in and out in under an hour.",
    durationMinutes: 45,
    inclusions: ["Exterior foam wash", "Wheel rinse", "Microfibre dry"],
    basePriceHatchbackPaise: 39_900,
    basePriceSedanPaise: 44_900,
    basePriceSuvPaise: 54_900,
    basePriceLuxuryPaise: 69_900,
  },
  {
    id: "svc_premium_wash",
    name: "Premium Wash",
    tier: "PREMIUM_WASH" as const,
    description: "Exterior wash plus interior vacuum and dashboard clean.",
    durationMinutes: 75,
    inclusions: ["Exterior foam wash", "Interior vacuum", "Dashboard & console clean", "Tyre dressing"],
    basePriceHatchbackPaise: 69_900,
    basePriceSedanPaise: 79_900,
    basePriceSuvPaise: 94_900,
    basePriceLuxuryPaise: 119_900,
  },
  {
    id: "svc_interior_detailing",
    name: "Interior Detailing",
    tier: "INTERIOR_DETAILING" as const,
    description: "Deep interior clean — seats, carpets, headliner, and every crevice.",
    durationMinutes: 150,
    inclusions: ["Seat shampoo", "Carpet shampoo", "Headliner clean", "Leather/vinyl conditioning", "AC vent clean"],
    basePriceHatchbackPaise: 199_900,
    basePriceSedanPaise: 229_900,
    basePriceSuvPaise: 279_900,
    basePriceLuxuryPaise: 349_900,
  },
  {
    id: "svc_full_detailing",
    name: "Full Detailing",
    tier: "FULL_DETAILING" as const,
    description: "The complete treatment — full exterior + interior detail with clay bar and polish.",
    durationMinutes: 180,
    inclusions: [
      "Clay bar treatment",
      "Machine polish",
      "Full interior detail",
      "Engine bay wipe-down",
      "Tyre & trim dressing",
    ],
    basePriceHatchbackPaise: 250_000,
    basePriceSedanPaise: 300_000,
    basePriceSuvPaise: 380_000,
    basePriceLuxuryPaise: 500_000,
  },
  {
    id: "svc_ceramic_coating",
    name: "Ceramic Coating",
    tier: "CERAMIC_COATING" as const,
    description: "A multi-year ceramic coating for lasting gloss and protection.",
    durationMinutes: 480,
    inclusions: ["Paint correction", "Ceramic coating application", "Cure-time inspection"],
    basePriceHatchbackPaise: 1_499_900,
    basePriceSedanPaise: 1_799_900,
    basePriceSuvPaise: 2_199_900,
    basePriceLuxuryPaise: 2_999_900,
  },
];

const addOns = [
  { id: "addon_engine_bay", name: "Engine bay clean", description: "Degrease and detail the engine bay.", pricePaise: 40_000 },
  { id: "addon_pet_hair", name: "Pet-hair removal", description: "Deep removal of embedded pet hair from seats and carpets.", pricePaise: 30_000 },
  { id: "addon_headlight", name: "Headlight restoration", description: "Polish out oxidation and yellowing from headlight lenses.", pricePaise: 25_000 },
];

async function main() {
  for (const service of services) {
    await prisma.serviceCatalogItem.upsert({
      where: { id: service.id },
      create: { ...service, samplePhotoStorageKeys: [], active: true },
      update: { ...service, active: true },
    });
  }

  for (const addOn of addOns) {
    await prisma.addOn.upsert({
      where: { id: addOn.id },
      create: { ...addOn, active: true },
      update: { ...addOn, active: true },
    });
  }

  console.info(`Seeded ${services.length} catalog items and ${addOns.length} add-ons.`);
}

main()
  .catch((err: unknown) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
