import { bad, body } from "@/server/http";
import { periodPrice, type BillingCycle } from "@/lib/plans";
import { friendlyDbError, getPlan, resolveTenant } from "@/server/master";
import { signedInTenant } from "@/server/staff";

export async function POST(req: Request) {
  const b = await body<{ slug?: string; planId?: string; billingCycle?: BillingCycle }>(req);
  const t = (await signedInTenant(req)) ?? (b.slug ? await resolveTenant(String(b.slug)).catch(() => null) : null);
  if (!t) return bad("Sign in first", 401);

  const keyId = process.env.PLATFORM_RAZORPAY_KEY_ID?.trim() || process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.PLATFORM_RAZORPAY_KEY_SECRET?.trim() || process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keyId || !keySecret) {
    return bad("Razorpay is not configured on the server. Add PLATFORM_RAZORPAY_KEY_ID and PLATFORM_RAZORPAY_KEY_SECRET in .env.local.", 500);
  }

  const planId = String(b.planId ?? t.plan).trim().toLowerCase();
  const billingCycle: BillingCycle = b.billingCycle === "yearly" ? "yearly" : "monthly";

  try {
    const plan = await getPlan(planId);
    if (!plan) return bad("Invalid plan selected", 400);

    const amountInr = periodPrice(planId, billingCycle, [plan]);
    const amountMinor = Math.round(amountInr * 100);
    if (amountMinor <= 0) return bad("Invalid plan amount", 400);

    const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    const rzpRes = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: amountMinor,
        currency: "INR",
        receipt: `sub_${t.slug}_${Date.now()}`.slice(0, 40),
        notes: {
          tenantId: t.id,
          slug: t.slug,
          planId,
          billingCycle,
        },
      }),
    });

    const rzpJson = await rzpRes.json().catch(() => null);
    if (!rzpRes.ok || !rzpJson?.id) {
      return bad(rzpJson?.error?.description || "Failed to create Razorpay order", 502);
    }

    return Response.json({
      keyId,
      gatewayOrderId: rzpJson.id,
      amountMinor,
      currency: "INR",
      planId,
      planName: plan.name,
      billingCycle,
      tenantName: t.name,
    });
  } catch (e) {
    return bad(friendlyDbError(e, "Could not create payment order"), 500);
  }
}
