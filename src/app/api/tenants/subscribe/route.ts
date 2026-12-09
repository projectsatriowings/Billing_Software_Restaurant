import type { BillingCycle, PlanId } from "@/lib/plans";
import { bad, body } from "@/server/http";
import { createSubscriptionOrder, razorpayReady, razorpayTestMode } from "@/server/razorpay";
import { signedInTenant } from "@/server/staff";

/** Can this server take online payments? */
export async function GET() {
  return Response.json({ ready: razorpayReady(), testMode: razorpayTestMode() });
}

/** Start paying for a plan: { plan, cycle } → Razorpay order for Checkout. */
export async function POST(req: Request) {
  const t = await signedInTenant(req);
  if (!t) return bad("Sign in first", 401);
  if (!razorpayReady()) return Response.json({ error: "Online payments aren't switched on yet — please contact Atriowings support", notReady: true }, { status: 503 });
  const b = await body<{ plan?: PlanId; cycle?: BillingCycle }>(req);
  try {
    return Response.json(await createSubscriptionOrder(t, b.plan ?? "starter", b.cycle === "yearly" ? "yearly" : "monthly"));
  } catch (e) {
    return bad(e instanceof Error ? e.message : "Could not start the payment", 502);
  }
}
