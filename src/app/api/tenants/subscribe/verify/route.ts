import { bad, body } from "@/server/http";
import { confirmSubscriptionPayment } from "@/server/razorpay";
import { signedInTenant } from "@/server/staff";

/** Razorpay Checkout succeeded: { subscriptionId?, orderId?, paymentId, signature } → invoice saved, app unlocked. */
export async function POST(req: Request) {
  const t = await signedInTenant(req);
  if (!t) return bad("Sign in first", 401);
  const b = await body<{ subscriptionId?: string; orderId?: string; paymentId?: string; signature?: string }>(req);
  try {
    return Response.json(await confirmSubscriptionPayment(t, b));
  } catch (e) {
    return bad(e instanceof Error ? e.message : "Could not confirm the payment");
  }
}
