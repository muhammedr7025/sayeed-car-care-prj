import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const monorepoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

/** @type {import("next").NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Monorepo has one lockfile at the root; pin tracing so Next doesn't guess.
  outputFileTracingRoot: monorepoRoot,
  serverExternalPackages: ["@prisma/client", ".prisma/client"],
  transpilePackages: [
    "@sayyed/ui",
    "@sayyed/types",
    "@sayyed/auth",
    "@sayyed/api",
    "@sayyed/db",
    "@sayyed/api-client",
    "@sayyed/pricing-engine",
    "@sayyed/slot-availability",
    "@sayyed/booking-engine",
    "@sayyed/payments",
  ],
};

export default nextConfig;
