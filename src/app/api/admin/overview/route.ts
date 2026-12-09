import { adminOverview } from "@/server/admin";
import { bad } from "@/server/http";
import { friendlyDbError } from "@/server/master";
import { isSuperAdmin } from "@/server/superadmin";

/** Everything the Super Admin console shows: clients, invoices, activity, 12-month revenue. */
export async function GET(req: Request) {
  if (!isSuperAdmin(req)) return bad("Unauthorized", 401);
  try {
    return Response.json(await adminOverview());
  } catch (e) {
    return bad(friendlyDbError(e, "Could not load the dashboard"), 500);
  }
}
