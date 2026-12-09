/**
 * Reset Master DB (remove all old single-tenant tables/data), create `tenants` table,
 * and provision + seed the first Tenant DB via Neon Management API v2.
 *
 * Usage (from web/):
 *   node scripts/reset-master-and-seed.mjs [slug] [name] [pin]
 *
 * Required env vars in .env.local:
 *   MASTER_DATABASE_URL (or DATABASE_URL)
 *   NEON_PROJECT_ID
 *   NEON_API_KEY
 *   TENANT_ENCRYPTION_KEY
 */
import { createCipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";

function loadEnv() {
  for (const file of [".env.local", ".env"]) {
    try {
      const raw = readFileSync(path.join(process.cwd(), file), "utf8");
      for (const line of raw.split(/\r?\n/)) {
        const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.+?)\s*$/);
        if (m && !process.env[m[1]]) {
          process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
        }
      }
    } catch {
      /* optional */
    }
  }
}

loadEnv();

const MASTER_URL = process.env.MASTER_DATABASE_URL || process.env.DATABASE_URL;
const NEON_PROJECT_ID = process.env.NEON_PROJECT_ID?.trim();
const NEON_API_KEY = process.env.NEON_API_KEY?.trim();
const ENCRYPTION_KEY = process.env.TENANT_ENCRYPTION_KEY?.trim();

if (!MASTER_URL) throw new Error("Missing MASTER_DATABASE_URL / DATABASE_URL");
if (!NEON_PROJECT_ID) throw new Error("Missing NEON_PROJECT_ID");
if (!NEON_API_KEY) throw new Error("Missing NEON_API_KEY");
if (!ENCRYPTION_KEY) throw new Error("Missing TENANT_ENCRYPTION_KEY");

const slug = (process.argv[2] || "abc-restaurant").toLowerCase();
const name = process.argv[3] || "ABC Restaurant";
const staffPin = process.argv[4] || process.env.STAFF_PIN || "1234";

function encryptSecret(plaintext) {
  const key = createHash("sha256").update(ENCRYPTION_KEY).digest();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64")}:${tag.toString("base64")}:${encrypted.toString("base64")}`;
}

async function neonFetch(p, init) {
  const res = await fetch(`https://console.neon.tech/api/v2${p}`, {
    ...init,
    headers: {
      authorization: `Bearer ${NEON_API_KEY}`,
      "content-type": "application/json",
      accept: "application/json",
      ...init?.headers,
    },
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.message ?? `Neon API error (${res.status})`);
  return json;
}

const master = new pg.Pool({ connectionString: MASTER_URL.replace(/sslmode=(require|prefer|verify-ca)\b/, "sslmode=verify-full") });

try {
  console.log("1. Clearing all existing restaurant tables & data from Master DB...");
  await master.query(`
    DROP TABLE IF EXISTS
      game_wins, game_rooms, game_players,
      guest_seen, table_requests, order_items, order_rounds,
      table_sessions, menu_photos, menu_items, menu_categories,
      restaurant_tables, app_settings, tenants
    CASCADE;
  `);

  console.log("2. Creating Master DB `tenants` registry table...");
  await master.query(`
    CREATE TABLE tenants (
      id              uuid PRIMARY KEY,
      slug            text UNIQUE NOT NULL CHECK (slug ~ '^[a-z0-9-]{2,40}$'),
      name            text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
      owner_name      text NOT NULL DEFAULT '',
      owner_email     text NOT NULL DEFAULT '',
      staff_pin       text NOT NULL DEFAULT '1234',
      neon_project_id text,
      neon_branch_id  text,
      neon_db_name    text,
      db_url_enc      text NOT NULL,
      created_at      timestamptz NOT NULL DEFAULT now()
    );
  `);

  console.log(`3. Provisioning Neon tenant DB for "${slug}"...`);
  const { branches } = await neonFetch(`/projects/${encodeURIComponent(NEON_PROJECT_ID)}/branches`);
  const branch = branches.find((b) => b.default || b.primary) ?? branches[0];
  const { roles } = await neonFetch(`/projects/${encodeURIComponent(NEON_PROJECT_ID)}/branches/${encodeURIComponent(branch.id)}/roles`);
  const ownerRole = roles.find((r) => !r.protected)?.name ?? "neondb_owner";
  const dbName = `tenant_${slug.replace(/-/g, "_")}`;

  // If this tenant DB already exists on Neon, drop it first so we start completely clean
  await fetch(`https://console.neon.tech/api/v2/projects/${encodeURIComponent(NEON_PROJECT_ID)}/branches/${encodeURIComponent(branch.id)}/databases/${encodeURIComponent(dbName)}`, {
    method: "DELETE",
    headers: { authorization: `Bearer ${NEON_API_KEY}`, accept: "application/json" },
  }).catch(() => {});

  await neonFetch(`/projects/${encodeURIComponent(NEON_PROJECT_ID)}/branches/${encodeURIComponent(branch.id)}/databases`, {
    method: "POST",
    body: JSON.stringify({ database: { name: dbName, owner_name: ownerRole } }),
  });

  const q = new URLSearchParams({ branch_id: branch.id, database_name: dbName, role_name: ownerRole, pooled: "true" });
  const { uri } = await neonFetch(`/projects/${encodeURIComponent(NEON_PROJECT_ID)}/connection_uri?${q.toString()}`);

  const dbUrlEnc = encryptSecret(uri);
  await master.query(
    `INSERT INTO tenants (id, slug, name, staff_pin, neon_project_id, neon_branch_id, neon_db_name, db_url_enc)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [randomUUID(), slug, name, staffPin, NEON_PROJECT_ID, branch.id, dbName, dbUrlEnc],
  );

  console.log("4. Tenant DB created and registered in Master DB!");
  console.log(`   Open /r/${slug}/table/1 (auto-seeds schema, menu, and 5 tables on first load).`);
} finally {
  await master.end();
}
