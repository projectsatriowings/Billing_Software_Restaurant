import { bad, body } from "@/server/http";
import { addPeriod, periodPrice, planLimits, STANDARD_LIMITS, type BillingCycle } from "@/lib/plans";
import { evictTenantCache, friendlyDbError, getPlan, listPlans, logEvent, masterQuery } from "@/server/master";
import { signedInTenant } from "@/server/staff";
import { query, route } from "@/server/db";
import { adminMenu } from "@/server/menu";
import { viewTables } from "@/server/tables";

async function getUsageCounts(req: Request) {
  let menuCount = 0;
  let tableCount = 0;
  let kitchenCount = 1;
  try {
    const m = await query<{ n: string }>(`SELECT count(*)::text AS n FROM menu_items`);
    menuCount = Number(m.rows[0]?.n ?? 0);
  } catch {}
  try {
    const m = adminMenu();
    kitchenCount = Math.max(1, m.stations?.length ?? 1);
  } catch {}
  try {
    const t = viewTables(req);
    tableCount = t.tables?.length ?? 0;
  } catch {}
  return { menuCount, tableCount, kitchenCount };
}

export const GET = route({ history: true }, async (req: Request) => {
  const t = await signedInTenant(req);
  if (!t) return bad("Sign in first", 401);
  try {
    const schedRes = await masterQuery<{
      scheduled_plan: string | null;
      scheduled_billing_cycle: string | null;
      scheduled_starts_at: string | null;
    }>(`SELECT scheduled_plan, scheduled_billing_cycle, scheduled_starts_at FROM tenants WHERE id = $1`, [t.id]).catch(() => null);
    let sched = schedRes?.rows[0];

    let activePlanId = t.plan;
    let activeStatus = t.status;
    let activeCycle = t.billingCycle;
    let activeExpiresAt = t.planExpiresAt;
    const isExpired = Boolean(activeExpiresAt && activeExpiresAt <= Date.now());

    if (isExpired && sched?.scheduled_plan) {
      const nextPlanId = sched.scheduled_plan;
      const nextCycle: BillingCycle = sched.scheduled_billing_cycle === "yearly" ? "yearly" : "monthly";
      const nextExpiry = addPeriod(new Date(), nextCycle);
      await masterQuery(
        `UPDATE tenants
         SET plan = $2,
             billing_cycle = $3,
             status = 'active',
             plan_expires_at = $4,
             scheduled_plan = NULL,
             scheduled_billing_cycle = NULL,
             scheduled_starts_at = NULL
         WHERE id = $1`,
        [t.id, nextPlanId, nextCycle, nextExpiry.toISOString()],
      );
      evictTenantCache(t.slug);
      await logEvent("subscription", `${t.slug} auto-activated scheduled ${nextPlanId} (${nextCycle})`, { id: t.id, name: t.name }).catch(() => {});
      activePlanId = nextPlanId;
      activeStatus = "active";
      activeCycle = nextCycle;
      activeExpiresAt = nextExpiry.getTime();
      sched = { scheduled_plan: null, scheduled_billing_cycle: null, scheduled_starts_at: null };
    }

    const stillExpired = Boolean(activeExpiresAt && activeExpiresAt <= Date.now());
    const plans = await listPlans();
    const currentPlan = plans.find((p) => p.id === activePlanId) ?? (await getPlan(activePlanId));
    const baseLimits = activeStatus === "trial" ? STANDARD_LIMITS : (currentPlan?.limits ?? planLimits(activePlanId));
    const limits = stillExpired
      ? {
          maxTables: 0,
          maxMenuItems: 0,
          maxKitchens: 0,
          features: {
            menuAndKitchen: false,
            counterAndPos: false,
            takeaway: false,
            separateKitchen: false,
            tableGames: false,
            reports: false,
          },
        }
      : baseLimits;
    const usage = await getUsageCounts(req);
    const razorpayReady = Boolean(
      (process.env.PLATFORM_RAZORPAY_KEY_ID?.trim() && process.env.PLATFORM_RAZORPAY_KEY_SECRET?.trim()) ||
        (process.env.RAZORPAY_KEY_ID?.trim() && process.env.RAZORPAY_KEY_SECRET?.trim()),
    );

    return Response.json({
      plan: activePlanId,
      status: activeStatus,
      billingCycle: activeCycle,
      planExpiresAt: activeExpiresAt,
      expired: stillExpired,
      scheduledPlan: sched?.scheduled_plan ?? null,
      scheduledBillingCycle: sched?.scheduled_billing_cycle ?? null,
      scheduledStartsAt: sched?.scheduled_starts_at ? new Date(sched.scheduled_starts_at).getTime() : null,
      paymentReminderAt: t.paymentReminderAt,
      paymentReminderMsg: t.paymentReminderMsg,
      tenantName: t.name,
      ownerEmail: t.ownerEmail,
      razorpayReady,
      limits,
      usage,
      plans,
    });
  } catch (e) {
    return bad(friendlyDbError(e, "Could not load subscription"), 500);
  }
});

export async function POST(req: Request) {
  const t = await signedInTenant(req);
  if (!t) return bad("Sign in first", 401);
  const b = await body<{ planId?: string; billingCycle?: BillingCycle }>(req);
  const planId = String(b.planId ?? t.plan).trim().toLowerCase();
  const billingCycle: BillingCycle = b.billingCycle === "yearly" ? "yearly" : "monthly";

  try {
    const plan = await getPlan(planId);
    if (!plan) return bad("Invalid plan selected", 400);

    const now = new Date();
    const baseDate = t.status === "active" && t.planExpiresAt && t.planExpiresAt > now.getTime() ? new Date(t.planExpiresAt) : now;
    const nextExpiry = addPeriod(baseDate, billingCycle);
    const amount = periodPrice(planId, billingCycle, [plan]);

    await masterQuery(
      `UPDATE tenants
       SET plan = $2,
           billing_cycle = $3,
           status = 'active',
           plan_expires_at = $4
       WHERE id = $1`,
      [t.id, planId, billingCycle, nextExpiry.toISOString()],
    );
    evictTenantCache(t.slug);

    await masterQuery(
      `INSERT INTO payments (tenant_id, plan, billing_cycle, amount, status, paid_at)
       VALUES ($1, $2, $3, $4, 'paid', now())`,
      [t.id, planId, billingCycle, amount],
    ).catch(() => {});

    await logEvent(
      "subscription",
      `${t.slug} ${t.plan === planId ? "renewed" : "switched to"} ${plan.name} (${billingCycle})`,
      { id: t.id, name: t.name },
    );

    return Response.json({
      ok: true,
      plan: planId,
      billingCycle,
      status: "active",
      planExpiresAt: nextExpiry.getTime(),
      limits: plan.limits ?? planLimits(planId),
    });
  } catch (e) {
    return bad(friendlyDbError(e, "Could not update subscription"), 500);
  }
}
