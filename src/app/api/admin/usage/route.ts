import { adminUsage } from "@/server/admin";
import { bad } from "@/server/http";
import { isSuperAdmin } from "@/server/superadmin";

/** Orders / sales / last activity per restaurant (from each one's own database) + system health. ?fresh=1 skips the 1-minute cache. */
export async function GET(req: Request) {
  if (!isSuperAdmin(req)) return bad("Unauthorized", 401);
  const fresh = new URL(req.url).searchParams.get("fresh") === "1";
  return Response.json(await adminUsage(fresh));
}
