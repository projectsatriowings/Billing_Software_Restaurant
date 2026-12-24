import { adminOverview } from "@/server/admin";
import { bad, body } from "@/server/http";
import { friendlyDbError, sendPaymentReminder } from "@/server/master";
import { isSuperAdmin } from "@/server/superadmin";

/** Send an in-app payment reminder popup to a restaurant's counter screen (Super Admin only). */
export async function POST(req: Request) {
  if (!isSuperAdmin(req)) return bad("Unauthorized", 401);
  const b = await body<{ id?: string; message?: string }>(req);
  if (!b.id) return bad("Missing client ID");
  try {
    await sendPaymentReminder(String(b.id), b.message);
    return Response.json({ overview: await adminOverview() });
  } catch (e) {
    return bad(friendlyDbError(e, "Could not send reminder"), 500);
  }
}
