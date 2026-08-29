#!/usr/bin/env node
// NFR3-1 — keeps lighthouserc.json's URL list honest against the Customer
// Portal's actual route tree. Every top-level `page.tsx` under
// apps/customer/app must have a matching entry in lighthouserc.json's
// `ci.collect.url` list (a dynamic segment like `[bookingId]` may be
// represented by any concrete placeholder value in that slot). Run by
// scripts/quality-checks.sh.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const appDir = join(root, "apps/customer/app");
const lighthouserc = JSON.parse(readFileSync(join(root, "lighthouserc.json"), "utf8"));

/** Every `page.tsx`'s route, as segments (`""` for a dynamic `[x]` segment,
 *  matched against any concrete value). */
function findRoutes(dir, segments = []) {
  const routes = [];
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry === ".next") continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      const segment = entry.startsWith("[") && entry.endsWith("]") ? null : entry;
      routes.push(...findRoutes(full, [...segments, segment]));
    } else if (entry === "page.tsx") {
      routes.push(segments);
    }
  }
  return routes;
}

const routes = findRoutes(appDir);

const urlPaths = (lighthouserc.ci?.collect?.url ?? []).map((u) => new URL(u).pathname);
const urlSegmentsList = urlPaths.map((p) => p.split("/").filter(Boolean));

function matches(routeSegments, urlSegments) {
  if (routeSegments.length !== urlSegments.length) return false;
  return routeSegments.every((seg, i) => seg === null || seg === urlSegments[i]);
}

const missing = routes
  .filter((routeSegments) => !urlSegmentsList.some((urlSegments) => matches(routeSegments, urlSegments)))
  .map((segments) => "/" + segments.map((s) => s ?? "[dynamic]").join("/"));

if (missing.length) {
  console.log(
    `lighthouserc.json's URL list is missing an entry for: ${missing.join(", ")}\n` +
      "Add a concrete URL for each route (any placeholder value for a dynamic segment) to ci.collect.url.",
  );
  process.exit(1);
}
