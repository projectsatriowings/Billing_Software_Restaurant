// Subscription payments through Razorpay Checkout. Server-only.
// Needs RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in the server settings (rzp_test_… keys for test mode).

import { createHmac, timingSafeEqual } from "node:crypto";
import { periodPrice, PLANS, type BillingCycle, type PlanId } from "@/lib/plans";
import { recordPayment } from "./admin";
import { ensureMasterReady, masterQuery, updateTenant, type TenantRecord } from "./master";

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

/** Creates a Razorpay order for one billing period of a plan. */
export async function createSubscriptionOrder(t: TenantRecord, plan: PlanId, cycle: BillingCycle) {
  if (!(plan in PLANS)) throw new Error("Choose a plan");
  const rupees = periodPrice(plan, cycle);
  const order = await rzp<RzpOrder>("/orders", {
    method: "POST",
    body: JSON.stringify({
      amount: rupees * 100,
      currency: "INR",
      receipt: `${t.slug}-${Date.now().toString(36)}`.slice(0, 40),
      notes: { tenantId: t.id, slug: t.slug, plan, cycle },
    }),
  });
  return {
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    keyId: auth().id,
    testMode: razorpayTestMode(),
    description: `${PLANS[plan].name} plan · ${cycle === "yearly" ? "1 year" : "1 month"}`,
    prefill: { name: t.ownerName, email: t.ownerEmail },
  };
}

/**
 * Checkout finished: checks Razorpay's signature, reads the plan from the order itself (never
 * from the browser), saves the invoice and unlocks the restaurant. Safe to call twice.
 */
export async function confirmSubscriptionPayment(t: TenantRecord, input: { orderId?: string; paymentId?: string; signature?: string }) {
  const orderId = String(input.orderId ?? "");
  const paymentId = String(input.paymentId ?? "");
  const signature = String(input.signature ?? "");
  if (!orderId || !paymentId || !signature) throw new Error("Payment details are missing");

  const expected = Buffer.from(createHmac("sha256", auth().secret).update(`${orderId}|${paymentId}`).digest("hex"));
  const got = Buffer.from(signature);
  if (expected.length !== got.length || !timingSafeEqual(expected, got)) throw new Error("This payment couldn't be verified — if money was taken, contact support");

  const order = await rzp<RzpOrder>(`/orders/${encodeURIComponent(orderId)}`);
  if (order.notes?.tenantId !== t.id) throw new Error("This payment belongs to another restaurant");
  const plan = (order.notes.plan in PLANS ? order.notes.plan : "starter") as PlanId;
  const cycle: BillingCycle = order.notes.cycle === "yearly" ? "yearly" : "monthly";

  await ensureMasterReady();
  const seen = await masterQuery<{ invoice_no: string }>(`SELECT invoice_no FROM tenant_payments WHERE note = $1`, [`Razorpay ${paymentId}`]);
  if (seen.rowCount) return { invoiceNo: seen.rows[0].invoice_no, already: true };

  await updateTenant(t.id, { plan, billingCycle: cycle });
  const invoiceNo = await recordPayment({ tenantId: t.id, amount: order.amount / 100, method: "online", note: `Razorpay ${paymentId}` });
  return { invoiceNo, already: false };
}
