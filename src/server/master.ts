// Master DB & automatic Neon Tenant DB provisioning. Server-only.
//
// Master DB (MASTER_DATABASE_URL, or DATABASE_URL) holds the `tenants` registry with
// AES-256-GCM encrypted connection strings (encrypted using TENANT_ENCRYPTION_KEY).
// When a new restaurant client registers, Neon Management API v2 creates a dedicated
// tenant database automatically, initializes its schema and starter tables (the menu starts empty).

import { randomUUID } from "node:crypto";
import pg from "pg";
import { PLAN_LIST, PLANS, TRIAL_DAYS, planLimits, type BillingCycle, type PlanId, type PlanInfo, type PlanLimits, type TenantStatus } from "@/lib/plans";
import type { AdminTenant } from "@/lib/admin-types";
import { checkPasswordRules, hashPassword } from "./auth";
import { decryptSecret, encryptSecret } from "./crypto";

export const MASTER_SCHEMA_SQL = /* sql */ `
CREATE TABLE IF NOT EXISTS tenants (
  id              uuid PRIMARY KEY,
  slug            text UNIQUE NOT NULL CHECK (slug ~ '^[a-z0-9-]{2,40}$'),
  name            text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  owner_name      text NOT NULL DEFAULT '',
  owner_email     text NOT NULL DEFAULT '',
  staff_pin       text NOT NULL DEFAULT '1234',
  plan            text NOT NULL DEFAULT 'starter',
  status          text NOT NULL DEFAULT 'active',
  billing_cycle   text NOT NULL DEFAULT 'monthly',
  plan_expires_at timestamptz,
  notes           text NOT NULL DEFAULT '',
  neon_project_id text,
  neon_branch_id  text,
  neon_db_name    text,
  db_url_enc      text NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS plan text NOT NULL DEFAULT 'starter';
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS billing_cycle text NOT NULL DEFAULT 'monthly';
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS plan_expires_at timestamptz;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS notes text NOT NULL DEFAULT '';
-- restaurant login (email = owner_email) and the kind of place
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS password_hash text;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS place_type text NOT NULL DEFAULT '';
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS razorpay_sub_id text;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS autopay boolean NOT NULL DEFAULT false;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS payment_reminder_at timestamptz;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS payment_reminder_msg text NOT NULL DEFAULT '';
CREATE UNIQUE INDEX IF NOT EXISTS tenants_login_email ON tenants (lower(owner_email)) WHERE password_hash IS NOT NULL;

-- subscription payments the restaurants make to the platform (one row = one invoice)
CREATE SEQUENCE IF NOT EXISTS invoice_seq;
CREATE TABLE IF NOT EXISTS tenant_payments (
  id            uuid PRIMARY KEY,
  tenant_id     uuid REFERENCES tenants (id) ON DELETE SET NULL,
  tenant_name   text NOT NULL,
  invoice_no    text UNIQUE NOT NULL,
  amount        numeric(12, 2) NOT NULL CHECK (amount >= 0),
  method        text NOT NULL DEFAULT 'upi',
  plan          text NOT NULL,
  billing_cycle text NOT NULL,
  period_start  timestamptz NOT NULL,
  period_end    timestamptz NOT NULL,
  note          text NOT NULL DEFAULT '',
  paid_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tenant_payments_paid_at ON tenant_payments (paid_at DESC);

-- what happened on the platform: sign-ups, payments, plan / status changes …
CREATE TABLE IF NOT EXISTS admin_events (
  id          uuid PRIMARY KEY,
  at          timestamptz NOT NULL DEFAULT now(),
  tenant_id   uuid,
  tenant_name text NOT NULL DEFAULT '',
  kind        text NOT NULL,
  message     text NOT NULL
);
CREATE INDEX IF NOT EXISTS admin_events_at ON admin_events (at DESC);

-- SaaS pricing plans (editable & creatable from Super Admin → Plans & pricing)
CREATE TABLE IF NOT EXISTS plans (
  id                  text PRIMARY KEY CHECK (id ~ '^[a-z0-9-]{2,32}$'),
  name                text NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  monthly_price       integer NOT NULL CHECK (monthly_price >= 0),
  yearly_price        integer NOT NULL CHECK (yearly_price >= 0),
  summary             text NOT NULL DEFAULT '',
  badge_cls           text NOT NULL DEFAULT 'bg-surface text-ink-text',
  position            integer NOT NULL DEFAULT 0,
  razorpay_monthly_id text,
  razorpay_yearly_id  text,
  created_at          timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE plans ADD COLUMN IF NOT EXISTS razorpay_monthly_id text;
ALTER TABLE plans ADD COLUMN IF NOT EXISTS razorpay_yearly_id text;
ALTER TABLE plans ADD COLUMN IF NOT EXISTS limits jsonb;
`;

/** Free trial length for restaurants that sign up themselves. */
export { TRIAL_DAYS };


/** Records something that happened on the platform for the activity log. Never fails the caller. */
export async function logEvent(kind: string, message: string, tenant?: { id: string; name: string } | null) {
  try {
    await masterQuery(`INSERT INTO admin_events (id, tenant_id, tenant_name, kind, message) VALUES ($1, $2, $3, $4, $5)`, [
      randomUUID(),
      tenant?.id ?? null,
      tenant?.name ?? "",
      kind,
      message.slice(0, 300),
    ]);
  } catch (e) {
    console.warn("Could not write admin event:", e instanceof Error ? e.message : e);
  }
}

export interface TenantRecord {
  id: string;
  slug: string;
  name: string;
  ownerName: string;
  ownerEmail: string;
  staffPin: string;
  plan: PlanId;
  status: TenantStatus;
  billingCycle: BillingCycle;
  /** null = this restaurant still signs in with the old staff PIN */
  passwordHash: string | null;
  /** paid-up-to / trial-end time (ms), null = not set */
  planExpiresAt: number | null;
  /** when Super Admin last sent an in-app payment reminder popup (ms) */
  paymentReminderAt: number | null;
  /** optional message shown inside the restaurant's payment reminder popup */
  paymentReminderMsg: string;
  pool: pg.Pool;
}

/** A free trial whose end date has passed: the app asks for a plan and stays locked until paid. */
export const trialEnded = (t: { status: TenantStatus; planExpiresAt: number | null }, now = Date.now()) =>
  t.status === "trial" && t.planExpiresAt !== null && t.planExpiresAt < now;

export interface TenantSummary {
  id: string;
  slug: string;
  name: string;
  ownerName: string;
  ownerEmail: string;
  staffPin: string;
  plan: PlanId;
  status: TenantStatus;
  billingCycle: BillingCycle;
  planExpiresAt: string | null;
  notes: string;
  neonDbName: string | null;
  createdAt: string;
}

const g = globalThis as unknown as {
  __abcMasterPool?: pg.Pool;
  /** bump the name when MASTER_SCHEMA_SQL gains tables, so a running dev server sets them up too */
  __abcMasterReadyV6?: Promise<void>;
  __abcTenantPools?: Map<string, TenantRecord>;
};

export function makePgPool(rawUrl: string): pg.Pool {
  const connectionString = rawUrl.replace(/sslmode=(require|prefer|verify-ca)\b/, "sslmode=verify-full");
  const p = new pg.Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  });
  p.on("error", (e) => console.error("Postgres pool error", e));
  return p;
}

/* ------------------------------------------------------------------ */
/* Short network drops (Wi-Fi blips, DNS hiccups, a Neon DB waking up) */
/* ------------------------------------------------------------------ */

const TRANSIENT = new Set(["ENOTFOUND", "EAI_AGAIN", "ECONNRESET", "ECONNREFUSED", "ETIMEDOUT", "EPIPE", "ENETUNREACH", "EHOSTUNREACH", "57P01", "57P03", "08006", "08001"]);

/** A network problem that is worth trying again (not a bad query or a wrong password). */
export function isTransientDbError(e: unknown): boolean {
  const err = e as { code?: string; message?: string } | null;
  if (!err) return false;
  if (err.code && TRANSIENT.has(err.code)) return true;
  return /getaddrinfo|Connection terminated|timeout exceeded when trying to connect|socket hang up/i.test(err.message ?? "");
}

/** Runs `fn`, retrying twice (after 0.5 s and 1.5 s) when the database can't be reached. */
export async function withDbRetry<T>(fn: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      if (attempt >= 2 || !isTransientDbError(e)) throw e;
      console.warn(`Database unreachable (${(e as Error).message}), retrying…`);
      await new Promise((r) => setTimeout(r, attempt === 0 ? 500 : 1500));
    }
  }
}

/** The message staff see: plain words for network problems, the original text otherwise. */
export function friendlyDbError(e: unknown, fallback: string): string {
  if (isTransientDbError(e)) return "Can't reach the database right now — check the internet connection and try again.";
  return e instanceof Error ? e.message : fallback;
}

/** A query on the Master DB, retried through short network drops. */
export function masterQuery<R extends pg.QueryResultRow = pg.QueryResultRow>(text: string, values?: unknown[]) {
  return withDbRetry(() => masterPool().query<R>(text, values));
}

export function masterPool(): pg.Pool {
  if (g.__abcMasterPool) return g.__abcMasterPool;
  const raw = process.env.MASTER_DATABASE_URL || process.env.DATABASE_URL;
  if (!raw) throw new Error("MASTER_DATABASE_URL / DATABASE_URL is not set");
  g.__abcMasterPool = makePgPool(raw);
  return g.__abcMasterPool;
}

export function ensureMasterReady(): Promise<void> {
  g.__abcMasterReadyV6 ??= (async () => {
    const c = await withDbRetry(() => masterPool().connect());
    try {
      await c.query(MASTER_SCHEMA_SQL);
      const count = await c.query<{ n: string }>(`SELECT count(*) AS n FROM plans`);
      if (Number(count.rows[0]?.n ?? 0) === 0) {
        for (let i = 0; i < PLAN_LIST.length; i++) {
          const p = PLAN_LIST[i];
          await c.query(
            `INSERT INTO plans (id, name, monthly_price, yearly_price, summary, badge_cls, position)
             VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO NOTHING`,
            [p.id, p.name, p.monthlyPrice, p.yearlyPrice, p.summary, p.badgeCls, i],
          );
        }
      }
    } finally {
      c.release();
    }
  })().catch((e) => {
    g.__abcMasterReadyV6 = undefined;
    throw e;
  });
  return g.__abcMasterReadyV6;
}

/* ------------------------------------------------------------------ */
/* Plans & pricing (Master DB)                                         */
/* ------------------------------------------------------------------ */

export async function listPlans(): Promise<PlanInfo[]> {
  await ensureMasterReady();
  const res = await masterQuery<{
    id: string;
    name: string;
    monthly_price: number;
    yearly_price: number;
    summary: string;
    badge_cls: string;
    limits: PlanLimits | null;
  }>(`SELECT id, name, monthly_price, yearly_price, summary, badge_cls, limits FROM plans ORDER BY position ASC, created_at ASC`);
  return res.rows.map((r) => ({
    id: r.id,
    name: r.name,
    monthlyPrice: Number(r.monthly_price),
    yearlyPrice: Number(r.yearly_price),
    summary: r.summary,
    badgeCls: r.badge_cls,
    limits: r.limits ?? planLimits(r.id),
  }));
}

export async function getPlan(id: string): Promise<PlanInfo | null> {
  await ensureMasterReady();
  const res = await masterQuery<{
    id: string;
    name: string;
    monthly_price: number;
    yearly_price: number;
    summary: string;
    badge_cls: string;
    limits: PlanLimits | null;
  }>(`SELECT id, name, monthly_price, yearly_price, summary, badge_cls, limits FROM plans WHERE id = $1`, [id]);
  if (!res.rowCount) return null;
  const r = res.rows[0];
  return {
    id: r.id,
    name: r.name,
    monthlyPrice: Number(r.monthly_price),
    yearlyPrice: Number(r.yearly_price),
    summary: r.summary,
    badgeCls: r.badge_cls,
    limits: r.limits ?? planLimits(r.id),
  };
}

export async function savePlan(input: {
  id?: string;
  name: string;
  monthlyPrice: number;
  yearlyPrice: number;
  summary?: string;
  limits?: PlanLimits;
  create?: boolean;
}) {
  await ensureMasterReady();
  const name = String(input.name ?? "").trim();
  const id = (input.id ? String(input.id) : name)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  const monthlyPrice = Math.round(Number(input.monthlyPrice));
  const yearlyPrice = Math.round(Number(input.yearlyPrice));
  const summary = String(input.summary ?? "").trim().slice(0, 200);

  if (name.length < 1 || name.length > 40) throw new Error("Plan name should be 1–40 characters");
  if (!/^[a-z0-9-]{2,32}$/.test(id)) throw new Error("Plan ID should be 2–32 lowercase letters, digits, or hyphens");
  if (!Number.isFinite(monthlyPrice) || monthlyPrice < 0 || monthlyPrice > 1_000_000) throw new Error("Enter a valid monthly price");
  if (!Number.isFinite(yearlyPrice) || yearlyPrice < 0 || yearlyPrice > 10_000_000) throw new Error("Enter a valid yearly price");

  const existing = await getPlan(id);
  if (input.create && existing) throw new Error(`Plan "${id}" already exists`);

  if (existing) {
    const resetMonthly = existing.monthlyPrice !== monthlyPrice;
    const resetYearly = existing.yearlyPrice !== yearlyPrice;
    await masterQuery(
      `UPDATE plans
       SET name = $2,
           monthly_price = $3,
           yearly_price = $4,
           summary = $5,
           razorpay_monthly_id = CASE WHEN $6 THEN NULL ELSE razorpay_monthly_id END,
           razorpay_yearly_id  = CASE WHEN $7 THEN NULL ELSE razorpay_yearly_id END,
           limits = COALESCE($8::jsonb, limits)
       WHERE id = $1`,
      [id, name, monthlyPrice, yearlyPrice, summary, resetMonthly, resetYearly, input.limits ? JSON.stringify(input.limits) : null],
    );
    await logEvent("plan", `updated plan ${name} (₹${monthlyPrice}/mo, ₹${yearlyPrice}/yr)`, null);
  } else {
    const posRes = await masterQuery<{ m: number | null }>(`SELECT max(position) AS m FROM plans`);
    const pos = Number(posRes.rows[0]?.m ?? -1) + 1;
    await masterQuery(
      `INSERT INTO plans (id, name, monthly_price, yearly_price, summary, badge_cls, position, limits)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
      [id, name, monthlyPrice, yearlyPrice, summary, "bg-leaf-100 text-leaf-600", pos, JSON.stringify(input.limits ?? planLimits(id))],
    );
    await logEvent("plan", `created new plan ${name} (₹${monthlyPrice}/mo, ₹${yearlyPrice}/yr)`, null);
  }
  return listPlans();
}

export async function deletePlan(id: string) {
  await ensureMasterReady();
  const inUse = await masterQuery<{ n: string }>(`SELECT count(*) AS n FROM tenants WHERE plan = $1`, [id]);
  if (Number(inUse.rows[0]?.n ?? 0) > 0) {
    throw new Error("Move clients off this plan before deleting it");
  }
  const res = await masterQuery<{ name: string }>(`DELETE FROM plans WHERE id = $1 RETURNING name`, [id]);
  if (!res.rowCount) throw new Error("Plan not found");
  await logEvent("plan", `deleted plan ${res.rows[0].name}`, null);
  return listPlans();
}

export async function resolveTenant(slug: string): Promise<TenantRecord> {
  const clean = slug.trim().toLowerCase();
  if (!/^[a-z0-9-]{2,40}$/.test(clean)) throw new Error("Invalid restaurant URL");
  const cache = (g.__abcTenantPools ??= new Map());
  const hit = cache.get(clean);
  if (hit && Date.now() - ((hit as TenantRecord & { _cachedAt?: number })._cachedAt ?? 0) < 5000) {
    if (hit.status === "suspended") throw new Error("This restaurant account is suspended — contact support");
    return hit;
  }

  await ensureMasterReady();
  const res = await masterQuery<{
    id: string;
    slug: string;
    name: string;
    owner_name: string;
    owner_email: string;
    staff_pin: string;
    plan: PlanId;
    status: TenantStatus;
    billing_cycle: BillingCycle;
    db_url_enc: string;
    password_hash: string | null;
    plan_expires_at: Date | null;
    payment_reminder_at: Date | null;
    payment_reminder_msg: string | null;
  }>(
    `SELECT id, slug, name, owner_name, owner_email, staff_pin, plan, status, billing_cycle, db_url_enc, password_hash, plan_expires_at, payment_reminder_at, payment_reminder_msg FROM tenants WHERE slug = $1`,
    [clean],
  );

  if (!res.rowCount) throw new Error(`Restaurant "${clean}" not found`);
  const row = res.rows[0];
  if (row.status === "suspended") {
    throw new Error("This restaurant account is suspended — contact support");
  }
  const dbUrl = decryptSecret(row.db_url_enc);
  const record: TenantRecord = {
    id: row.id,
    slug: row.slug,
    name: row.name,
    ownerName: row.owner_name,
    ownerEmail: row.owner_email,
    staffPin: row.staff_pin,
    plan: row.plan in PLANS ? row.plan : "starter",
    status: row.status,
    billingCycle: row.billing_cycle === "yearly" ? "yearly" : "monthly",
    passwordHash: row.password_hash,
    planExpiresAt: row.plan_expires_at ? row.plan_expires_at.getTime() : null,
    paymentReminderAt: row.payment_reminder_at ? row.payment_reminder_at.getTime() : null,
    paymentReminderMsg: row.payment_reminder_msg ?? "",
    pool: makePgPool(dbUrl),
  };
  (record as TenantRecord & { _cachedAt?: number })._cachedAt = Date.now();
  cache.set(clean, record);
  return record;
}

export function evictTenantCache(slug: string) {
  const clean = slug.trim().toLowerCase();
  const hit = g.__abcTenantPools?.get(clean);
  if (hit) {
    void hit.pool.end().catch(() => {});
    g.__abcTenantPools?.delete(clean);
  }
}

/* ------------------------------------------------------------------ */
/* Neon Management API v2 — automatic Tenant DB creation               */
/* ------------------------------------------------------------------ */

async function neonFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const apiKey = process.env.NEON_API_KEY?.trim();
  if (!apiKey) throw new Error("NEON_API_KEY is not set — add your Neon API key to .env.local or Vercel");
  const res = await fetch(`https://console.neon.tech/api/v2${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${apiKey}`,
      "content-type": "application/json",
      accept: "application/json",
      ...init?.headers,
    },
  });
  const json = (await res.json().catch(() => null)) as (T & { message?: string; code?: string }) | null;
  if (!res.ok) {
    throw new Error(json?.message ?? `Neon API error (${res.status})`);
  }
  return json as T;
}

export async function createNeonTenantDatabase(slug: string): Promise<{
  projectId: string;
  branchId: string;
  dbName: string;
  connectionUri: string;
}> {
  const projectId = process.env.NEON_PROJECT_ID?.trim();
  if (!projectId) throw new Error("NEON_PROJECT_ID is not set — add your Neon project key to .env.local or Vercel");

  // 1. Find the primary/default branch
  const { branches } = await neonFetch<{ branches: { id: string; default?: boolean; primary?: boolean }[] }>(
    `/projects/${encodeURIComponent(projectId)}/branches`,
  );
  const branch = branches.find((b) => b.default || b.primary) ?? branches[0];
  if (!branch) throw new Error("No Neon branch found in this project");

  // 2. Find the database owner role
  const { roles } = await neonFetch<{ roles: { name: string; protected?: boolean }[] }>(
    `/projects/${encodeURIComponent(projectId)}/branches/${encodeURIComponent(branch.id)}/roles`,
  );
  const ownerRole = roles.find((r) => !r.protected)?.name ?? "neondb_owner";

  // 3. Create the tenant database on that branch
  const dbName = `tenant_${slug.replace(/-/g, "_")}`;
  await neonFetch(`/projects/${encodeURIComponent(projectId)}/branches/${encodeURIComponent(branch.id)}/databases`, {
    method: "POST",
    body: JSON.stringify({ database: { name: dbName, owner_name: ownerRole } }),
  });

  // 4. Get the pooled connection URI for the new tenant database
  const q = new URLSearchParams({
    branch_id: branch.id,
    database_name: dbName,
    role_name: ownerRole,
    pooled: "true",
  });
  const { uri } = await neonFetch<{ uri: string }>(
    `/projects/${encodeURIComponent(projectId)}/connection_uri?${q.toString()}`,
  );
  if (!uri) throw new Error("Neon did not return a connection URI for the new tenant database");

  return { projectId, branchId: branch.id, dbName, connectionUri: uri };
}

export interface RegisterTenantInput {
  name: string;
  slug: string;
  ownerName?: string;
  ownerEmail?: string;
  staffPin?: string;
  plan?: PlanId;
  status?: TenantStatus;
  billingCycle?: BillingCycle;
  notes?: string;
  /** paid-up-to / trial-end date; defaults to now + TRIAL_DAYS for a trial */
  planExpiresAt?: Date | null;
  /** "signup" = the restaurant registered itself, "created" = added by the super admin */
  source?: "signup" | "created";
  /** hashPassword() result — the restaurant signs in with ownerEmail + this password */
  passwordHash?: string | null;
  placeType?: string;
}

/**
 * Where a new restaurant's data lives: its own Neon database.
 * For local testing only, TENANT_DB_FALLBACK=schema keeps it in a schema of DATABASE_URL
 * instead, so no Neon database is created.
 */
async function provisionTenantDatabase(slug: string): Promise<{ projectId: string | null; branchId: string | null; dbName: string | null; connectionUri: string }> {
  if (process.env.TENANT_DB_FALLBACK !== "schema") return createNeonTenantDatabase(slug);
  const base = process.env.DATABASE_URL;
  if (!base) throw new Error("DATABASE_URL is not set");
  const schema = `t_${slug.replace(/-/g, "_")}`;
  const p = makePgPool(base);
  try {
    await p.query(`CREATE SCHEMA IF NOT EXISTS ${schema}`);
  } finally {
    await p.end();
  }
  const connectionUri = `${base}${base.includes("?") ? "&" : "?"}options=${encodeURIComponent(`-c search_path=${schema}`)}`;
  return { projectId: null, branchId: null, dbName: null, connectionUri };
}

export async function registerTenant(
  input: RegisterTenantInput,
  initTenantDb: (pool: pg.Pool, shopName: string) => Promise<void>,
): Promise<TenantRecord> {
  const name = input.name.trim();
  const slug = input.slug.trim().toLowerCase();
  const ownerName = (input.ownerName ?? "").trim().slice(0, 60);
  const ownerEmail = (input.ownerEmail ?? "").trim().slice(0, 100);
  const staffPin = (input.staffPin ?? "1234").trim();
  const plan: PlanId = input.plan?.trim().toLowerCase() || "starter";
  const status: TenantStatus = input.status === "trial" || input.status === "suspended" ? input.status : "active";
  const billingCycle: BillingCycle = input.billingCycle === "yearly" ? "yearly" : "monthly";
  const notes = (input.notes ?? "").trim().slice(0, 500);
  const passwordHash = input.passwordHash ?? null;
  const placeType = (input.placeType ?? "").trim().slice(0, 40);
  const planExpiresAt =
    input.planExpiresAt !== undefined ? input.planExpiresAt : status === "trial" ? new Date(Date.now() + TRIAL_DAYS * 86_400_000) : null;

  if (name.length < 2 || name.length > 80) throw new Error("Restaurant name should be 2–80 characters");
  if (!/^[a-z0-9-]{2,40}$/.test(slug)) throw new Error("URL slug should be 2–40 lowercase letters, numbers or hyphens");
  if (!/^\d{4,6}$/.test(staffPin)) throw new Error("Staff PIN should be 4–6 digits");

  await ensureMasterReady();
  const existing = await masterQuery(`SELECT 1 FROM tenants WHERE slug = $1`, [slug]);
  if (existing.rowCount) throw new Error(`"${slug}" is already registered — choose another URL slug`);
  if (passwordHash) {
    if (!ownerEmail) throw new Error("Enter an email to sign in with");
    const taken = await masterQuery(`SELECT 1 FROM tenants WHERE lower(owner_email) = lower($1) AND password_hash IS NOT NULL`, [ownerEmail]);
    if (taken.rowCount) throw new Error("That email is already used by another restaurant — sign in instead");
  }

  // Provision dedicated Neon DB + encrypt its URI
  const neon = await provisionTenantDatabase(slug);
  const dbUrlEnc = encryptSecret(neon.connectionUri);
  const id = randomUUID();

  await masterQuery(
    `INSERT INTO tenants (id, slug, name, owner_name, owner_email, staff_pin, plan, status, billing_cycle, notes, neon_project_id, neon_branch_id, neon_db_name, db_url_enc, plan_expires_at, password_hash, place_type)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
    [id, slug, name, ownerName, ownerEmail, staffPin, plan, status, billingCycle, notes, neon.projectId, neon.branchId, neon.dbName, dbUrlEnc, planExpiresAt, passwordHash, placeType],
  );
  const source = input.source ?? "created";
  await logEvent(
    source,
    source === "signup"
      ? `signed up · ${PLANS[plan]?.name ?? plan} ${status === "trial" ? `trial (${TRIAL_DAYS} days)` : status}`
      : `added by admin · ${PLANS[plan]?.name ?? plan} · ${status}`,
    { id, name },
  );

  const pool = makePgPool(neon.connectionUri);
  await initTenantDb(pool, name);

  const record: TenantRecord = {
    id,
    slug,
    name,
    ownerName,
    ownerEmail,
    staffPin,
    plan,
    status,
    billingCycle,
    passwordHash,
    planExpiresAt: planExpiresAt ? planExpiresAt.getTime() : null,
    paymentReminderAt: null,
    paymentReminderMsg: "",
    pool,
  };
  (g.__abcTenantPools ??= new Map()).set(slug, record);
  return record;
}

/* ------------------------------------------------------------------ */
/* Super Admin queries                                                 */
/* ------------------------------------------------------------------ */

export async function listTenants(): Promise<AdminTenant[]> {
  await ensureMasterReady();
  const res = await masterQuery<{
    id: string;
    slug: string;
    name: string;
    owner_name: string;
    owner_email: string;
    staff_pin: string;
    plan: PlanId;
    status: TenantStatus;
    billing_cycle: BillingCycle;
    plan_expires_at: Date | null;
    notes: string;
    neon_db_name: string | null;
    created_at: Date;
    has_login: boolean;
    last_paid_at: Date | null;
    total_paid: string | null;
    autopay: boolean;
    razorpay_sub_id: string | null;
    payment_reminder_at: Date | null;
    payment_reminder_msg: string | null;
  }>(
    `SELECT t.id, t.slug, t.name, t.owner_name, t.owner_email, t.staff_pin, t.plan, t.status, t.billing_cycle,
            t.plan_expires_at, t.notes, t.neon_db_name, t.created_at, (t.password_hash IS NOT NULL) AS has_login,
            t.autopay, t.razorpay_sub_id, t.payment_reminder_at, t.payment_reminder_msg, p.last_paid_at, p.total_paid
     FROM tenants t
     LEFT JOIN (SELECT tenant_id, max(paid_at) AS last_paid_at, sum(amount) AS total_paid FROM tenant_payments GROUP BY tenant_id) p
       ON p.tenant_id = t.id
     ORDER BY t.created_at DESC`,
  );
  return res.rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    ownerName: r.owner_name,
    ownerEmail: r.owner_email,
    staffPin: r.staff_pin,
    plan: r.plan,
    status: r.status === "trial" || r.status === "suspended" ? r.status : "active",
    billingCycle: r.billing_cycle === "yearly" ? "yearly" : "monthly",
    planExpiresAt: r.plan_expires_at ? r.plan_expires_at.toISOString() : null,
    notes: r.notes ?? "",
    neonDbName: r.neon_db_name,
    createdAt: r.created_at.toISOString(),
    hasLogin: r.has_login,
    lastPaidAt: r.last_paid_at ? r.last_paid_at.toISOString() : null,
    totalPaid: Number(r.total_paid ?? 0),
    autopay: Boolean(r.autopay),
    razorpaySubId: r.razorpay_sub_id,
    paymentReminderAt: r.payment_reminder_at ? r.payment_reminder_at.toISOString() : null,
    paymentReminderMsg: r.payment_reminder_msg ?? "",
  }));
}

const STATUS_WORD: Record<TenantStatus, string> = { active: "reactivated", trial: "moved to trial", suspended: "suspended" };

export async function updateTenant(
  id: string,
  patch: {
    name?: string;
    ownerName?: string;
    ownerEmail?: string;
    staffPin?: string;
    plan?: PlanId;
    status?: TenantStatus;
    billingCycle?: BillingCycle;
    notes?: string;
    /** "2026-12-31" or ISO — sets the paid-up-to / trial-end date; null clears it */
    planExpiresAt?: string | null;
    /** adds days to the trial (from today, or from its current end if later) */
    extendTrialDays?: number;
    /** sets a new login password (signs every device out) */
    password?: string;
  },
) {
  await ensureMasterReady();
  const cur = await masterQuery<{
    slug: string;
    name: string;
    owner_name: string;
    owner_email: string;
    staff_pin: string;
    plan: PlanId;
    status: TenantStatus;
    billing_cycle: BillingCycle;
    notes: string;
    plan_expires_at: Date | null;
  }>(`SELECT slug, name, owner_name, owner_email, staff_pin, plan, status, billing_cycle, notes, plan_expires_at FROM tenants WHERE id = $1`, [id]);

  if (!cur.rowCount) throw new Error("Client not found");
  const prev = cur.rows[0];

  const name = patch.name !== undefined ? patch.name.trim() : prev.name;
  const ownerName = patch.ownerName !== undefined ? patch.ownerName.trim().slice(0, 60) : prev.owner_name;
  const ownerEmail = patch.ownerEmail !== undefined ? patch.ownerEmail.trim().slice(0, 100) : prev.owner_email;
  const staffPin = patch.staffPin !== undefined ? patch.staffPin.trim() : prev.staff_pin;
  const plan: PlanId = patch.plan ? patch.plan.trim().toLowerCase() : prev.plan;
  let status: TenantStatus =
    patch.status === "active" || patch.status === "trial" || patch.status === "suspended" ? patch.status : prev.status;
  const billingCycle: BillingCycle =
    patch.billingCycle === "monthly" || patch.billingCycle === "yearly" ? patch.billingCycle : prev.billing_cycle;
  const notes = patch.notes !== undefined ? patch.notes.trim().slice(0, 500) : prev.notes;
  let expires = prev.plan_expires_at;
  if (patch.planExpiresAt !== undefined) {
    if (patch.planExpiresAt === null || patch.planExpiresAt === "") expires = null;
    else {
      const d = new Date(patch.planExpiresAt);
      if (Number.isNaN(d.getTime())) throw new Error("That date doesn't look right");
      expires = d;
    }
  }
  const extend = Math.round(Number(patch.extendTrialDays ?? 0));
  if (extend) {
    if (extend < 1 || extend > 90) throw new Error("Extend a trial by 1–90 days");
    const base = expires && expires.getTime() > Date.now() ? expires : new Date();
    expires = new Date(base.getTime() + extend * 86_400_000);
    status = "trial";
  }

  if (name.length < 2 || name.length > 80) throw new Error("Restaurant name should be 2–80 characters");
  if (!/^\d{4,6}$/.test(staffPin)) throw new Error("Staff PIN should be 4–6 digits");
  if (ownerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) throw new Error("That email doesn't look right");
  let newHash: string | null = null;
  if (patch.password !== undefined && patch.password !== "") {
    checkPasswordRules(String(patch.password));
    if (!ownerEmail) throw new Error("Add the owner's email first — it is the login");
    newHash = hashPassword(String(patch.password));
  }

  await masterQuery(
    `UPDATE tenants
     SET name = $2, owner_name = $3, owner_email = $4, staff_pin = $5, plan = $6, status = $7, billing_cycle = $8, notes = $9, plan_expires_at = $10
     WHERE id = $1`,
    [id, name, ownerName, ownerEmail, staffPin, plan, status, billingCycle, notes, expires],
  );
  if (newHash) {
    try {
      await masterQuery(`UPDATE tenants SET password_hash = $2 WHERE id = $1`, [id, newHash]);
    } catch (e) {
      if (/tenants_login_email/.test(e instanceof Error ? e.message : "")) throw new Error("That email already signs in to another restaurant");
      throw e;
    }
  }
  evictTenantCache(prev.slug);

  // activity log: one line per kind of change
  const who = { id, name };
  if (extend) await logEvent("trial", `trial extended by ${extend} day${extend === 1 ? "" : "s"}`, who);
  else if (status !== prev.status) await logEvent("status", STATUS_WORD[status], who);
  if (plan !== prev.plan) {
    const [pPrev, pNext] = await Promise.all([getPlan(prev.plan), getPlan(plan)]);
    await logEvent("plan", `plan changed ${pPrev?.name ?? prev.plan} → ${pNext?.name ?? plan}`, who);
  }
  if (billingCycle !== prev.billing_cycle) await logEvent("plan", `billing changed to ${billingCycle}`, who);
  if (staffPin !== prev.staff_pin) await logEvent("edit", "staff PIN changed", who);
  if (newHash) await logEvent("edit", "login password reset by admin", who);
  if (name !== prev.name || ownerName !== prev.owner_name || ownerEmail !== prev.owner_email || notes !== prev.notes)
    await logEvent("edit", "details updated", who);
}

/** Sends (or updates) an in-app payment reminder popup for a restaurant's counter screen. */
export async function sendPaymentReminder(id: string, message?: string) {
  await ensureMasterReady();
  const cleanMsg = String(message ?? "").trim().slice(0, 300);
  const res = await masterQuery<{ slug: string; name: string }>(
    `UPDATE tenants
     SET payment_reminder_at = now(),
         payment_reminder_msg = $2
     WHERE id = $1
     RETURNING slug, name`,
    [id, cleanMsg],
  );
  if (!res.rowCount) throw new Error("Client not found");
  const t = res.rows[0];
  evictTenantCache(t.slug);
  await logEvent("reminder", cleanMsg ? `payment reminder sent: “${cleanMsg.slice(0, 120)}”` : "payment reminder popup sent", { id, name: t.name });
}

/**
 * Removes a client from the Master DB. With `dropDatabase`, its Neon database (all of its
 * menu, orders and bills) is deleted too — that cannot be undone.
 */
export async function deleteTenant(id: string, opts: { dropDatabase?: boolean } = {}) {
  await ensureMasterReady();
  const cur = await masterQuery<{ slug: string; name: string; neon_project_id: string | null; neon_branch_id: string | null; neon_db_name: string | null }>(
    `SELECT slug, name, neon_project_id, neon_branch_id, neon_db_name FROM tenants WHERE id = $1`,
    [id],
  );
  if (!cur.rowCount) throw new Error("Client not found");
  const t = cur.rows[0];
  evictTenantCache(t.slug);
  if (opts.dropDatabase && t.neon_project_id && t.neon_branch_id && t.neon_db_name) {
    await neonFetch(
      `/projects/${encodeURIComponent(t.neon_project_id)}/branches/${encodeURIComponent(t.neon_branch_id)}/databases/${encodeURIComponent(t.neon_db_name)}`,
      { method: "DELETE" },
    );
  }
  await masterQuery(`DELETE FROM tenants WHERE id = $1`, [id]);
  await logEvent("deleted", opts.dropDatabase ? "removed · database deleted" : "removed · database kept", { id, name: t.name });
}

export { neonFetch };

/** The restaurant renames its web address (/r/<slug>). Old QR codes stop working. */
export async function changeTenantSlug(id: string, oldSlug: string, newSlug: string) {
  await ensureMasterReady();
  const slug = newSlug.trim().toLowerCase();
  if (!/^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/.test(slug)) throw new Error("Use small letters, numbers and dashes");
  if (slug === oldSlug) return slug;
  const taken = await masterQuery(`SELECT 1 FROM tenants WHERE slug = $1`, [slug]);
  if (taken.rowCount) throw new Error("That web address is already taken — try another");
  await masterQuery(`UPDATE tenants SET slug = $2 WHERE id = $1`, [id, slug]);
  evictTenantCache(oldSlug);
  const t = await masterQuery<{ name: string }>(`SELECT name FROM tenants WHERE id = $1`, [id]);
  await logEvent("edit", `web address changed /r/${oldSlug} → /r/${slug}`, { id, name: t.rows[0]?.name ?? slug });
  return slug;
}

/** Keeps the name in the Super Admin console in step with the shop's own settings. */
export async function syncTenantName(id: string, slug: string, name: string) {
  const clean = name.trim().slice(0, 80);
  if (clean.length < 2) return;
  await masterQuery(`UPDATE tenants SET name = $2 WHERE id = $1 AND name <> $2`, [id, clean]);
  evictTenantCache(slug);
}

/** The login and owner details a restaurant can change itself (Counter → Shop settings). */
export interface TenantAccount {
  ownerName: string;
  email: string;
  placeType: string;
}

export async function tenantAccount(id: string): Promise<TenantAccount> {
  const r = await masterQuery<{ owner_name: string; owner_email: string; place_type: string }>(
    `SELECT owner_name, owner_email, place_type FROM tenants WHERE id = $1`,
    [id],
  );
  if (!r.rowCount) throw new Error("Restaurant not found");
  const row = r.rows[0];
  return { ownerName: row.owner_name, email: row.owner_email, placeType: row.place_type || "Restaurant" };
}

/** Saves the owner's name, login email, kind of place and/or a new password hash (already checked). */
export async function updateTenantAccount(
  id: string,
  slug: string,
  change: { ownerName?: string; email?: string; placeType?: string; passwordHash?: string },
) {
  const sets: string[] = [];
  const values: unknown[] = [id];
  const add = (col: string, v: unknown) => {
    values.push(v);
    sets.push(`${col} = $${values.length}`);
  };
  if (change.ownerName !== undefined) add("owner_name", change.ownerName);
  if (change.email !== undefined) add("owner_email", change.email);
  if (change.placeType !== undefined) add("place_type", change.placeType);
  if (change.passwordHash !== undefined) add("password_hash", change.passwordHash);
  if (!sets.length) return;
  try {
    await masterQuery(`UPDATE tenants SET ${sets.join(", ")} WHERE id = $1`, values);
  } catch (e) {
    if (/tenants_login_email/.test(e instanceof Error ? e.message : "")) throw new Error("That email already signs in to another restaurant");
    throw e;
  }
  evictTenantCache(slug);
}

/** The restaurant with this ID (for links that must keep working after a web-address change). */
export async function resolveTenantById(id: string): Promise<TenantRecord> {
  await ensureMasterReady();
  const r = await masterQuery<{ slug: string }>(`SELECT slug FROM tenants WHERE id = $1`, [id]);
  if (!r.rowCount) throw new Error("Restaurant not found");
  return resolveTenant(r.rows[0].slug);
}
