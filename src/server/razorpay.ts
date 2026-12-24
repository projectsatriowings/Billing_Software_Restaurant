// Subscription payments through Razorpay Checkout. Server-only.
// Needs RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in the server settings (rzp_test_… keys for test mode).

import { createHmac, timingSafeEqual } from "node:crypto";
import { type BillingCycle, type PlanId } from "@/lib/plans";
import { recordPayment } from "./admin";
import { ensureMasterReady, evictTenantCache, getPlan, logEvent, masterQuery, updateTenant, type TenantRecord } from "./master";

const API = "https://api.razorpay.com/v1";

export const razorpayReady = () => Boolean(process.env.RAZORPAY_KEY_ID?.trim() && process.env.RAZORPAY_KEY_SECRET?.trim());
export const razorpayTestMode = () => (process.env.RAZORPAY_KEY_ID ?? "").startsWith("rzp_test_");

function auth() {
  const id = process.env.RAZORPAY_KEY_ID?.trim();
  const secret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!id || !secret) throw new Error("Online payments aren't switched on yet — please contact Atriowings support");
  return { id, secret, header: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}` };
}

async function rzp<T>(path: string, init?: RequestInit): Promise<T> {
  const a = auth();
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { authorization: a.header, "content-type": "application/json", ...(init?.headers ?? {}) },
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => null)) as (T & { error?: { description?: string } }) | null;
  if (!res.ok) throw new Error(json?.error?.description ?? `Razorpay said ${res.status}`);
  return json as T;
}

interface RzpOrder {
  id: string;
  amount: number;
  currency: string;
  status: string;
  notes: Record<string, string>;
}

interface RzpPlan {
  id: string;
}

interface RzpSubscription {
  id: string;
  plan_id: string;
  status: string;
  notes?: Record<string, string>;
}

/** Creates or reuses a Razorpay Plan for the given app plan and billing cycle. */
async function ensureRazorpayPlan(planId: string, cycle: BillingCycle): Promise<{ rzpPlanId: string; rupees: number; planName: string }> {
  await ensureMasterReady();
  const planRow = await getPlan(planId);
  if (!planRow) throw new Error("Choose a plan");
  const rupees = cycle === "yearly" ? planRow.yearlyPrice : planRow.monthlyPrice;
  if (rupees <= 0) throw new Error("This plan cannot be billed online");

  const col = cycle === "yearly" ? "razorpay_yearly_id" : "razorpay_monthly_id";
  const cached = await masterQuery<{ rzp_id: string | null }>(`SELECT ${col} AS rzp_id FROM plans WHERE id = $1`, [planRow.id]);
  const existingId = cached.rows[0]?.rzp_id;
  if (existingId) {
    return { rzpPlanId: existingId, rupees, planName: planRow.name };
  }

  const created = await rzp<RzpPlan>("/plans", {
    method: "POST",
    body: JSON.stringify({
      period: cycle === "yearly" ? "yearly" : "monthly",
      interval: 1,
      item: {
        name: `${planRow.name} (${cycle === "yearly" ? "Yearly" : "Monthly"})`,
        amount: rupees * 100,
        currency: "INR",
        description: planRow.summary || `${planRow.name} subscription`,
      },
    }),
  });

  await masterQuery(`UPDATE plans SET ${col} = $2 WHERE id = $1`, [planRow.id, created.id]);
  return { rzpPlanId: created.id, rupees, planName: planRow.name };
}

/** Creates a Razorpay Subscription (Autopay) for a client's plan and billing cycle. */
export async function createSubscriptionOrder(t: TenantRecord, plan: PlanId, cycle: BillingCycle) {
  const { rzpPlanId, rupees, planName } = await ensureRazorpayPlan(plan, cycle);
  const sub = await rzp<RzpSubscription>("/subscriptions", {
    method: "POST",
    body: JSON.stringify({
      plan_id: rzpPlanId,
      total_count: cycle === "yearly" ? 10 : 120,
      customer_notify: 1,
      notes: { tenantId: t.id, slug: t.slug, plan, cycle },
    }),
  });
  return {
    subscriptionId: sub.id,
    amount: rupees * 100,
    currency: "INR",
    keyId: auth().id,
    testMode: razorpayTestMode(),
    description: `${planName} plan · ${cycle === "yearly" ? "Yearly Autopay" : "Monthly Autopay"}`,
    prefill: { name: t.ownerName, email: t.ownerEmail },
  };
}

function verifyHmac(payload: string, signature: string, secret: string): boolean {
  const expected = Buffer.from(createHmac("sha256", secret).update(payload).digest("hex"));
  const got = Buffer.from(signature);
  return expected.length === got.length && timingSafeEqual(expected, got);
}

/** Records a payment idempotently using the Razorpay payment ID in the invoice note. */
async function recordPaymentOnce(tenantId: string, paymentId: string, note: string, amount?: number) {
  await ensureMasterReady();
  const seen = await masterQuery<{ invoice_no: string }>(
    `SELECT invoice_no FROM tenant_payments WHERE tenant_id = $1 AND note LIKE $2 LIMIT 1`,
    [tenantId, `%${paymentId}%`],
  );
  if (seen.rowCount) return { invoiceNo: seen.rows[0].invoice_no, already: true };
  const invoiceNo = await recordPayment({ tenantId, amount, method: "online", note });
  return { invoiceNo, already: false };
}

/**
 * Checkout finished: checks Razorpay's signature, reads the plan from the subscription/order itself
 * (never from the browser), saves the invoice, activates the plan immediately, and enables Autopay.
 */
export async function confirmSubscriptionPayment(
  t: TenantRecord,
  input: { subscriptionId?: string; orderId?: string; paymentId?: string; signature?: string },
) {
  const subscriptionId = String(input.subscriptionId ?? "");
  const orderId = String(input.orderId ?? "");
  const paymentId = String(input.paymentId ?? "");
  const signature = String(input.signature ?? "");
  if ((!subscriptionId && !orderId) || !paymentId || !signature) {
    throw new Error("Payment details are missing");
  }

  const payload = subscriptionId ? `${paymentId}|${subscriptionId}` : `${orderId}|${paymentId}`;
  if (!verifyHmac(payload, signature, auth().secret)) {
    throw new Error("This payment couldn't be verified — if money was taken, contact support");
  }

  if (subscriptionId) {
    const sub = await rzp<RzpSubscription>(`/subscriptions/${encodeURIComponent(subscriptionId)}`);
    if (sub.notes?.tenantId && sub.notes.tenantId !== t.id) {
      throw new Error("This payment belongs to another restaurant");
    }
    const plan = (sub.notes?.plan || t.plan || "starter") as PlanId;
    const cycle: BillingCycle = sub.notes?.cycle === "yearly" ? "yearly" : "monthly";

    await updateTenant(t.id, { plan, billingCycle: cycle, status: "active" });
    await masterQuery(`UPDATE tenants SET razorpay_sub_id = $2, autopay = true WHERE id = $1`, [t.id, subscriptionId]);
    evictTenantCache(t.slug);
    const { invoiceNo, already } = await recordPaymentOnce(t.id, paymentId, `Razorpay Autopay · ${paymentId} · ${subscriptionId}`);
    return { invoiceNo, already, autopay: true, subscriptionId };
  }

  const order = await rzp<RzpOrder>(`/orders/${encodeURIComponent(orderId)}`);
  if (order.notes?.tenantId !== t.id) throw new Error("This payment belongs to another restaurant");
  const plan = (order.notes.plan || "starter") as PlanId;
  const cycle: BillingCycle = order.notes.cycle === "yearly" ? "yearly" : "monthly";

  await updateTenant(t.id, { plan, billingCycle: cycle, status: "active" });
  const { invoiceNo, already } = await recordPaymentOnce(t.id, paymentId, `Razorpay ${paymentId}`, order.amount / 100);
  return { invoiceNo, already, autopay: false };
}

/** Handles Razorpay subscription webhook events (monthly/yearly Autopay charges, halts, cancellations). */
export async function handleRazorpayWebhook(rawBody: string, signature: string) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!secret || !signature || !verifyHmac(rawBody, signature, secret)) {
    throw new Error("Invalid webhook signature");
  }

  const event = JSON.parse(rawBody) as {
    event?: string;
    payload?: {
      subscription?: { entity?: { id?: string; notes?: Record<string, string> } };
      payment?: { entity?: { id?: string; amount?: number } };
    };
  };

  const kind = event.event ?? "";
  const sub = event.payload?.subscription?.entity;
  const payment = event.payload?.payment?.entity;
  if (!sub?.id) return { ignored: true };

  await ensureMasterReady();
  const res = await masterQuery<{ id: string; slug: string; name: string; plan: PlanId; billing_cycle: BillingCycle }>(
    `SELECT id, slug, name, plan, billing_cycle FROM tenants WHERE razorpay_sub_id = $1 LIMIT 1`,
    [sub.id],
  );
  const tenant =
    res.rows[0] ??
    (sub.notes?.tenantId
      ? (
          await masterQuery<{ id: string; slug: string; name: string; plan: PlanId; billing_cycle: BillingCycle }>(
            `SELECT id, slug, name, plan, billing_cycle FROM tenants WHERE id = $1 LIMIT 1`,
            [sub.notes.tenantId],
          )
        ).rows[0]
      : undefined);

  if (!tenant) return { ignored: true };

  if (kind === "subscription.charged" || kind === "subscription.authenticated" || kind === "subscription.activated") {
    const plan = sub.notes?.plan || tenant.plan;
    const cycle: BillingCycle = sub.notes?.cycle === "yearly" ? "yearly" : sub.notes?.cycle === "monthly" ? "monthly" : tenant.billing_cycle;
    await updateTenant(tenant.id, { plan, billingCycle: cycle, status: "active" });
    await masterQuery(`UPDATE tenants SET razorpay_sub_id = $2, autopay = true WHERE id = $1`, [tenant.id, sub.id]);
    evictTenantCache(tenant.slug);
    if (kind === "subscription.charged" && payment?.id) {
      const { invoiceNo } = await recordPaymentOnce(
        tenant.id,
        payment.id,
        `Razorpay Autopay · ${payment.id} · ${sub.id}`,
        payment.amount ? payment.amount / 100 : undefined,
      );
      return { handled: kind, invoiceNo };
    }
    return { handled: kind };
  }

  if (kind === "subscription.halted" || kind === "subscription.cancelled" || kind === "subscription.completed") {
    await masterQuery(`UPDATE tenants SET autopay = false WHERE id = $1`, [tenant.id]);
    evictTenantCache(tenant.slug);
    await logEvent("subscription", `autopay ${kind.replace("subscription.", "")} (${sub.id})`, { id: tenant.id, name: tenant.name });
    return { handled: kind };
  }

  return { ignored: true };
}
