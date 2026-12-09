import { adminOverview, deletePayment, recordPayment } from "@/server/admin";
import { bad, body } from "@/server/http";
import { friendlyDbError } from "@/server/master";
import { isSuperAdmin } from "@/server/superadmin";

/** Record a subscription payment: { tenantId, amount?, method?, note?, paidAt? } → invoice + paid-up-to date moves on. */
export async function POST(req: Request) {
  if (!isSuperAdmin(req)) return bad("Unauthorized", 401);
  const b = await body<{ tenantId?: string; amount?: number; method?: string; note?: string; paidAt?: string }>(req);
  if (!b.tenantId) return bad("Choose a client");
  try {
    const invoiceNo = await recordPayment({ tenantId: String(b.tenantId), amount: b.amount, method: b.method, note: b.note, paidAt: b.paidAt });
    return Response.json({ invoiceNo, overview: await adminOverview() });
  } catch (e) {
    return bad(friendlyDbError(e, "Could not record the payment"));
  }
}

/** Delete a payment recorded by mistake: { id }. */
export async function DELETE(req: Request) {
  if (!isSuperAdmin(req)) return bad("Unauthorized", 401);
  const b = await body<{ id?: string }>(req);
  if (!b.id) return bad("Missing payment");
  try {
    await deletePayment(String(b.id));
    return Response.json({ overview: await adminOverview() });
  } catch (e) {
    return bad(friendlyDbError(e, "Could not delete the payment"));
  }
}
