#!/usr/bin/env node
// NFR-4 — schema-level PII gate. Parses packages/db/prisma/schema.prisma, and:
//   1. every column in pii-registry.json must still exist in the schema;
//   2. every PII-shaped column in the schema must be in the registry.
// Exits non-zero (with a diff) on either failure. Run by scripts/quality-checks.sh.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const schema = readFileSync(join(root, "packages/db/prisma/schema.prisma"), "utf8");
const registry = JSON.parse(readFileSync(join(root, "packages/db/pii-registry.json"), "utf8"));

// model name -> Set of scalar field names
const models = new Map();
const modelRe = /model\s+(\w+)\s*\{([^}]*)\}/g;
for (let m; (m = modelRe.exec(schema)); ) {
  const fields = new Set();
  for (const line of m[2].split("\n")) {
    const f = line.trim().match(/^(\w+)\s+\S/);
    if (f && !["@@index", "@@unique", "@@map", "@@id"].includes(f[1])) fields.add(f[1]);
  }
  models.set(m[1], fields);
}

// Unambiguous personal-data tokens — PII in any model.
const GLOBAL_PII_RE = /^(phone|email|plate|codeHash|aadhaar|pan|dob|passport)$/;
// Location / address fields that are PII only on models that hang off a customer.
const CUSTOMER_LOCATION_MODELS = new Set(["Address", "WaitlistLead"]);
const LOCATION_PII_RE = /^(line|pincode|lat|lng)$/;
// Address snapshots on partner societies are business addresses, still logged.
const BUSINESS_ADDRESS_MODELS = new Set(["Society"]);
const isPii = (model, field) =>
  GLOBAL_PII_RE.test(field) ||
  (LOCATION_PII_RE.test(field) &&
    (CUSTOMER_LOCATION_MODELS.has(model) || BUSINESS_ADDRESS_MODELS.has(model))) ||
  field === "signOffStorageKey";

const errors = [];
const registered = new Set(registry.columns.map((c) => `${c.model}.${c.field}`));

for (const c of registry.columns) {
  if (!c.disposition || !c.class) errors.push(`registry entry ${c.model}.${c.field} is missing class/disposition`);
  const fields = models.get(c.model);
  if (!fields || !fields.has(c.field)) {
    errors.push(`registry lists ${c.model}.${c.field} but the schema no longer has it — prune pii-registry.json`);
  }
}

for (const [model, fields] of models) {
  for (const field of fields) {
    if (isPii(model, field) && !registered.has(`${model}.${field}`)) {
      errors.push(`${model}.${field} looks like PII but is not in pii-registry.json — add it with a class + disposition`);
    }
  }
}

if (errors.length) {
  console.log(errors.join("\n"));
  process.exit(1);
}
