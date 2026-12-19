import crypto from "node:crypto";
import { bad, body } from "@/server/http";
import { addPeriod, periodPrice, planLimits, type BillingCycle } from "@/lib/plans";
import { evictTenantCache, friendlyDbError, getPlan, logEvent, masterQuery, resolveTenant } from "@/server/master";
import { signedInTenant } from "@/server/staff";

function verifyRazorpaySignature(orderId: string, paymentId: string, signature: string, secret: string): boolean {
  const expected = crypto.createHmac("sha256", secret).update(`${orderId}|${paymentId}`).digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  const b = await body<{
    slug?: string;
    planId?: string;
    billingCycle?: BillingCycle;
    immediate?: boolean;
    razorpay_order_id?: string;
    razorpay_payment_id?: string;
    razorpay_signature?: string;
  }>(req);

  const t = (await signedInTenant(req)) ?? (b.slug ? await resolveTenant(String(b.slug)).catch(() => null) : null);
  if (!t) return bad("Sign in first", 401);

  const keyId = process.env.PLATFORM_RAZORPAY_KEY_ID?.trim() || process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.PLATFORM_RAZORPAY_KEY_SECRET?.trim() || process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keySecret) return bad("Razorpay is not configured on the server", 500);

  const orderId = String(b.razorpay_order_id ?? "");
  const paymentId = String(b.razorpay_payment_id ?? "");
  const signature = String(b.razorpay_signature ?? "");
  const planId = String(b.planId ?? t.plan).trim().toLowerCase();
  const billingCycle: BillingCycle = b.billingCycle === "yearly" ? "yearly" : "monthly";

  if (!orderId || !paymentId || !signature) {
    return bad("Missing Razorpay payment details", 400);
  }

  if (!verifyRazorpaySignature(orderId, paymentId, signature, keySecret)) {
    return bad("Invalid payment signature", 400);
  }

  try {
    // Double-check the payment status directly with Razorpay when keyId is available
    if (keyId) {
      const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
      const pRes = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
        headers: { Authorization: `Basic ${auth}` },
        signal: AbortSignal.timeout(10_000),
      }).catch(() => null);
      if (pRes?.ok) {
        const pJson = (await pRes.json().catch(() => null)) as { order_id?: string; status?: string } | null;
        if (pJson?.order_id && pJson.order_id !== orderId) {
          return bad("Payment does not match this order", 400);
        }
        if (pJson?.status && pJson.status !== "captured" && pJson.status !== "authorized") {
          return bad(`Payment is not completed (${pJson.status})`, 400);
        }
      }
    }

    const plan = await getPlan(planId);
    if (!plan) return bad("Invalid plan selected", 400);

    // Idempotency: avoid duplicate invoices if the same paymentId is verified twice
    const existing = await masterQuery<{ invoice_no: string }>(
      `SELECT invoice_no FROM tenant_payments WHERE tenant_id = $1 AND note LIKE $2 LIMIT 1`,
      [t.id, `%${paymentId}%`],
    );
    if (existing.rowCount) {
      return Response.json({
        ok: true,
        already: true,
        invoiceNo: existing.rows[0].invoice_no,
        plan: t.plan,
        billingCycle: t.billingCycle,
        status: t.status,
        planExpiresAt: t.planExpiresAt,
      });
    }

    const now = new Date();
    const amount = periodPrice(planId, billingCycle, [plan]);
    const isActiveOtherPlan =
      !b.immediate &&
      !t.paymentReminderAt &&
      t.status === "active" &&
      t.planExpiresAt &&
      t.planExpiresAt > now.getTime() &&
      t.plan !== planId;

    if (isActiveOtherPlan) {
      await masterQuery(
        `UPDATE tenants
         SET scheduled_plan = $2,
             scheduled_billing_cycle = $3,
             scheduled_starts_at = $4,
             payment_reminder_at = NULL,
             payment_reminder_msg = ''
         WHERE id = $1`,
        [t.id, planId, billingCycle, new Date(t.planExpiresAt!).toISOString()],
      );
      evictTenantCache(t.slug);

      const invRes = await masterQuery<{ invoice_no: string }>(
        `INSERT INTO tenant_payments (id, tenant_id, tenant_name, invoice_no, amount, method, plan, billing_cycle, period_start, period_end, note, paid_at)
         VALUES ($1, $2, $3, 'INV-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('invoice_seq')::text, 4, '0'), $4, 'razorpay', $5, $6, $7, $8, $9, now())
         RETURNING invoice_no`,
        [
          crypto.randomUUID(),
          t.id,
          t.name,
          amount,
          planId,
          billingCycle,
          new Date(t.planExpiresAt!).toISOString(),
          addPeriod(new Date(t.planExpiresAt!), billingCycle).toISOString(),
          `Razorpay: ${paymentId}`,
        ],
      );

      await logEvent(
        "subscription",
        `${t.slug} verified Razorpay (${paymentId}) · scheduled ${plan.name} (${billingCycle}) starting ${new Date(t.planExpiresAt!).toLocaleDateString()}`,
        { id: t.id, name: t.name },
      );

      return Response.json({
        ok: true,
        scheduled: true,
        invoiceNo: invRes.rows[0]?.invoice_no,
        scheduledPlan: planId,
        scheduledStartsAt: t.planExpiresAt,
      });
    }

    const baseDate =
      t.status === "active" && t.planExpiresAt && t.planExpiresAt > now.getTime() && t.plan === planId
        ? new Date(t.planExpiresAt)
        : now;
    const nextExpiry = addPeriod(baseDate, billingCycle);
    const actionLabel = t.status === "trial" ? "activated" : t.plan !== planId ? "upgraded to" : "renewed";

    await masterQuery(
      `UPDATE tenants
       SET plan = $2,
           billing_cycle = $3,
           status = 'active',
           plan_expires_at = $4,
           scheduled_plan = NULL,
           scheduled_billing_cycle = NULL,
           scheduled_starts_at = NULL,
           payment_reminder_at = NULL,
           payment_reminder_msg = ''
       WHERE id = $1`,
      [t.id, planId, billingCycle, nextExpiry.toISOString()],
    );
    evictTenantCache(t.slug);

    const invRes = await masterQuery<{ invoice_no: string }>(
      `INSERT INTO tenant_payments (id, tenant_id, tenant_name, invoice_no, amount, method, plan, billing_cycle, period_start, period_end, note, paid_at)
       VALUES ($1, $2, $3, 'INV-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('invoice_seq')::text, 4, '0'), $4, 'razorpay', $5, $6, $7, $8, $9, now())
       RETURNING invoice_no`,
      [
        crypto.randomUUID(),
        t.id,
        t.name,
        amount,
        planId,
        billingCycle,
        baseDate.toISOString(),
        nextExpiry.toISOString(),
        `Razorpay: ${paymentId}`,
      ],
    );

    await logEvent(
      "payment",
      `verified ₹${amount} via Razorpay (${paymentId}) · ${actionLabel} ${plan.name} (${billingCycle}) · ${invRes.rows[0]?.invoice_no ?? ""}`,
      { id: t.id, name: t.name },
    );

    return Response.json({
      ok: true,
      action: actionLabel,
      invoiceNo: invRes.rows[0]?.invoice_no,
      plan: planId,
      planName: plan.name,
      billingCycle,
      status: "active",
      planExpiresAt: nextExpiry.getTime(),
      limits: plan.limits ?? planLimits(planId),
    });
  } catch (e) {
    return bad(friendlyDbError(e, "Could not verify payment"), 500);
  }
}
