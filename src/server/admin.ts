// Super Admin data: subscription payments & invoices, the activity log, the revenue overview, and
// how each restaurant is using the app (read from its own Neon database). Server-only.

import { randomUUID } from "node:crypto";
import type { AdminEvent, AdminHealth, AdminOverview, AdminPayment, AdminUsageView, RevenueMonth, SubscriptionMethod, TenantUsage } from "@/lib/admin-types";
import { addPeriod, PLANS, periodPrice, type BillingCycle, type PlanId } from "@/lib/plans";
import { startOfDay } from "./clock";
import { ensureMasterReady, evictTenantCache, getPlan, listPlans, listTenants, logEvent, masterQuery, neonFetch, resolveTenant } from "./master";

const METHODS = new Set<SubscriptionMethod>(["upi", "bank", "card", "cash", "online", "other"]);

/* ------------------------------------------------------------------ */
/* Payments                                                            */
/* ------------------------------------------------------------------ */

/**
 * The restaurant paid its subscription: writes an invoice and moves its paid-up-to date one
 * billing period forward (from today, or from the current date if it is still in the future).
 * A trial or suspended client becomes active.
 */
export async function recordPayment(input: { tenantId: string; amount?: number; method?: string; note?: string; paidAt?: string }) {
  await ensureMasterReady();
  const cur = await masterQuery<{ slug: string; name: string; plan: PlanId; billing_cycle: BillingCycle; status: string; plan_expires_at: Date | null }>(
    `SELECT slug, name, plan, billing_cycle, status, plan_expires_at FROM tenants WHERE id = $1`,
    [input.tenantId],
  );
  if (!cur.rowCount) throw new Error("Client not found");
  const t = cur.rows[0];
  const cycle: BillingCycle = t.billing_cycle === "yearly" ? "yearly" : "monthly";
  const planRow = await getPlan(t.plan);
  const plan: PlanId = planRow?.id ?? (t.plan in PLANS ? t.plan : "starter");
  const defaultAmt = planRow ? (cycle === "yearly" ? planRow.yearlyPrice : planRow.monthlyPrice) : periodPrice(plan, cycle);
  const amount = input.amount === undefined || input.amount === null ? defaultAmt : Math.round(Number(input.amount) * 100) / 100;
  if (!Number.isFinite(amount) || amount < 0 || amount > 10_000_000) throw new Error("Enter the amount received");
  const method = (METHODS.has(input.method as SubscriptionMethod) ? input.method : "upi") as SubscriptionMethod;
  const paidAt = input.paidAt ? new Date(input.paidAt) : new Date();
  if (Number.isNaN(paidAt.getTime()) || paidAt.getTime() > Date.now() + 86_400_000) throw new Error("That payment date doesn't look right");

  const now = new Date();
  const start = t.plan_expires_at && t.plan_expires_at.getTime() > now.getTime() && t.status !== "trial" ? t.plan_expires_at : now;
  const end = addPeriod(start, cycle);
  const id = randomUUID();
  const seq = await masterQuery<{ n: string }>(`SELECT nextval('invoice_seq') AS n`);
  const invoiceNo = `INV-${paidAt.getFullYear()}-${String(seq.rows[0].n).padStart(4, "0")}`;

  await masterQuery(
    `INSERT INTO tenant_payments (id, tenant_id, tenant_name, invoice_no, amount, method, plan, billing_cycle, period_start, period_end, note, paid_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [id, input.tenantId, t.name, invoiceNo, amount.toFixed(2), method, plan, cycle, start, end, String(input.note ?? "").trim().slice(0, 200), paidAt],
  );
  await masterQuery(`UPDATE tenants SET plan_expires_at = $2, status = 'active' WHERE id = $1`, [input.tenantId, end]);
  evictTenantCache(t.slug);
  await logEvent("payment", `paid ₹${amount.toLocaleString("en-IN")} · ${planRow?.name ?? PLANS[plan]?.name ?? plan} ${cycle} · ${invoiceNo}`, { id: input.tenantId, name: t.name });
  return invoiceNo;
}

/** Deletes a payment recorded by mistake. The paid-up-to date is not moved back automatically. */
export async function deletePayment(id: string) {
  await ensureMasterReady();
  const res = await masterQuery<{ tenant_id: string | null; tenant_name: string; invoice_no: string }>(
    `DELETE FROM tenant_payments WHERE id = $1 RETURNING tenant_id, tenant_name, invoice_no`,
    [id],
  );
  if (!res.rowCount) throw new Error("Payment not found");
  const r = res.rows[0];
  await logEvent("payment", `invoice ${r.invoice_no} deleted`, r.tenant_id ? { id: r.tenant_id, name: r.tenant_name } : null);
}

/* ------------------------------------------------------------------ */
/* Overview                                                            */
/* ------------------------------------------------------------------ */

const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

export async function adminOverview(): Promise<AdminOverview> {
  await ensureMasterReady();
  const now = Date.now();
  const from = new Date(now);
  from.setDate(1);
  from.setHours(0, 0, 0, 0);
  from.setMonth(from.getMonth() - 11);

  const [tenants, pay, ev, rev, churn] = await Promise.all([
    listTenants(),
    masterQuery<{
      id: string;
      tenant_id: string | null;
      tenant_name: string;
      invoice_no: string;
      amount: string;
      method: SubscriptionMethod;
      plan: PlanId;
      billing_cycle: BillingCycle;
      period_start: Date;
      period_end: Date;
      note: string;
      paid_at: Date;
    }>(`SELECT * FROM tenant_payments ORDER BY paid_at DESC LIMIT 500`),
    masterQuery<{ id: string; at: Date; tenant_id: string | null; tenant_name: string; kind: AdminEvent["kind"]; message: string }>(
      `SELECT * FROM admin_events ORDER BY at DESC LIMIT 300`,
    ),
    masterQuery<{ m: Date; total: string }>(
      `SELECT date_trunc('month', paid_at) AS m, sum(amount) AS total FROM tenant_payments WHERE paid_at >= $1 GROUP BY 1`,
      [from],
    ),
    masterQuery<{ m: Date; n: string }>(
      `SELECT date_trunc('month', at) AS m, count(*) AS n FROM admin_events
       WHERE at >= $1 AND (kind = 'deleted' OR (kind = 'status' AND message = 'suspended')) GROUP BY 1`,
      [from],
    ),
  ]);

  const revenue: RevenueMonth[] = [];
  for (let i = 0; i < 12; i++) {
    const d = new Date(from);
    d.setMonth(from.getMonth() + i);
    revenue.push({ month: monthKey(d), collected: 0, newClients: 0, churned: 0 });
  }
  const at = (d: Date) => revenue.find((r) => r.month === monthKey(d));
  for (const r of rev.rows) {
    const m = at(new Date(r.m));
    if (m) m.collected = Number(r.total);
  }
  for (const r of churn.rows) {
    const m = at(new Date(r.m));
    if (m) m.churned = Number(r.n);
  }
  for (const t of tenants) {
    const m = at(new Date(t.createdAt));
    if (m) m.newClients++;
  }

  const plans = await listPlans();

  return {
    now,
    tenants,
    plans,
    revenue,
    payments: pay.rows.map((p) => ({
      id: p.id,
      tenantId: p.tenant_id,
      tenantName: p.tenant_name,
      invoiceNo: p.invoice_no,
      amount: Number(p.amount),
      method: p.method,
      plan: p.plan,
      billingCycle: p.billing_cycle,
      periodStart: p.period_start.toISOString(),
      periodEnd: p.period_end.toISOString(),
      note: p.note,
      paidAt: p.paid_at.toISOString(),
    })) satisfies AdminPayment[],
    events: ev.rows.map((e) => ({
      id: e.id,
      at: e.at.toISOString(),
      tenantId: e.tenant_id,
      tenantName: e.tenant_name,
      kind: e.kind,
      message: e.message,
    })),
  };
}

/* ------------------------------------------------------------------ */
/* Usage & health                                                      */
/* ------------------------------------------------------------------ */

const g = globalThis as unknown as { __abcUsage?: { at: number; view: AdminUsageView } };

const timeout = <T>(p: Promise<T>, ms: number, what: string) =>
  Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`${what} took too long`)), ms))]);

/** Orders, sales and last activity of one restaurant, from its own database. */
async function usageOf(slug: string, now: number): Promise<TenantUsage> {
  const t0 = Date.now();
  try {
    const t = await resolveTenant(slug);
    const today = startOfDay(now);
    const days = Array.from({ length: 7 }, (_, i) => new Date(today - (6 - i) * 86_400_000));
    const counts = days.map((_, i) => `count(*) FILTER (WHERE placed_at >= $${i + 1} AND placed_at < $${i + 2}) AS d${i}`).join(", ");
    const res = await timeout(
      t.pool.query(
        `SELECT ${counts},
           (SELECT coalesce(sum(pay_amount), 0) FROM table_sessions WHERE paid_at >= $7) AS sales_today,
           (SELECT max(placed_at) FROM order_rounds) AS last_order,
           (SELECT count(*) FROM restaurant_tables) AS tables
         FROM order_rounds WHERE placed_at >= $1`,
        [...days, new Date(today + 86_400_000)],
      ),
      8000,
      "The restaurant's database",
    );
    const row = res.rows[0] as Record<string, unknown>;
    const series = days.map((_, i) => Number(row[`d${i}`] ?? 0));
    return {
      ok: true,
      latencyMs: Date.now() - t0,
      ordersToday: series[6] ?? 0,
      orders7d: series,
      salesToday: Number(row.sales_today ?? 0),
      lastOrderAt: row.last_order ? new Date(row.last_order as string).toISOString() : null,
      tables: Number(row.tables ?? 0),
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Unreachable";
    return {
      ok: false,
      error: /relation .* does not exist/i.test(msg)
        ? "Not set up yet — opens on first visit"
        : /suspended/i.test(msg)
          ? "Suspended — not checked"
          : msg,
      latencyMs: null,
      ordersToday: 0,
      orders7d: [0, 0, 0, 0, 0, 0, 0],
      salesToday: 0,
      lastOrderAt: null,
      tables: 0,
    };
  }
}

function envChecks(): AdminHealth["env"] {
  const set = (k: string) => Boolean(process.env[k]?.trim());
  return [
    { key: "MASTER_DATABASE_URL", ok: set("MASTER_DATABASE_URL") || set("DATABASE_URL"), note: set("MASTER_DATABASE_URL") ? "Master DB" : "Using DATABASE_URL as the Master DB" },
    { key: "NEON_API_KEY", ok: set("NEON_API_KEY"), note: "Creates a database for each new restaurant" },
    { key: "NEON_PROJECT_ID", ok: set("NEON_PROJECT_ID"), note: "Neon project the restaurant databases live in" },
    { key: "TENANT_ENCRYPTION_KEY", ok: set("TENANT_ENCRYPTION_KEY"), note: "Locks the database addresses — never change it" },
    { key: "SUPER_ADMIN_ID", ok: set("SUPER_ADMIN_ID"), note: set("SUPER_ADMIN_ID") ? "Custom admin ID" : "Using the default ID “admin”" },
    {
      key: "SUPER_ADMIN_PASSWORD",
      ok: set("SUPER_ADMIN_PASSWORD") && process.env.SUPER_ADMIN_PASSWORD !== "admin123",
      note: set("SUPER_ADMIN_PASSWORD") ? (process.env.SUPER_ADMIN_PASSWORD === "admin123" ? "Still the default password — change it" : "Custom password") : "Using the default password — set one",
    },
  ];
}

/** Usage of every restaurant + system health. Cached for a minute (it opens one connection per restaurant). */
export async function adminUsage(force = false): Promise<AdminUsageView> {
  const now = Date.now();
  if (!force && g.__abcUsage && now - g.__abcUsage.at < 60_000) return g.__abcUsage.view;

  let masterOk = true;
  let masterMs: number | null = null;
  const m0 = Date.now();
  let tenants: { id: string; slug: string }[] = [];
  try {
    await ensureMasterReady();
    await masterQuery("SELECT 1");
    masterMs = Date.now() - m0;
    tenants = (await masterQuery<{ id: string; slug: string }>(`SELECT id, slug FROM tenants`)).rows;
  } catch {
    masterOk = false;
  }

  let neon: AdminHealth["neon"] = "not-set";
  let neonError: string | undefined;
  const projectId = process.env.NEON_PROJECT_ID?.trim();
  if (projectId && process.env.NEON_API_KEY?.trim()) {
    try {
      await timeout(neonFetch(`/projects/${encodeURIComponent(projectId)}`), 8000, "Neon");
      neon = "ok";
    } catch (e) {
      neon = "error";
      neonError = e instanceof Error ? e.message : "Neon API error";
    }
  }

  const usage: Record<string, TenantUsage> = {};
  // a few at a time, so a laptop / small server isn't flooded with connections
  for (let i = 0; i < tenants.length; i += 4) {
    const batch = tenants.slice(i, i + 4);
    const got = await Promise.all(batch.map((t) => usageOf(t.slug, now)));
    batch.forEach((t, k) => (usage[t.id] = got[k]));
  }

  const view: AdminUsageView = { now, usage, health: { masterOk, masterMs, neon, neonError, env: envChecks() } };
  g.__abcUsage = { at: now, view };
  return view;
}
