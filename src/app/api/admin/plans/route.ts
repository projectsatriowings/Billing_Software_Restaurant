import { bad, body } from "@/server/http";
import { deletePlan, friendlyDbError, listPlans, savePlan } from "@/server/master";
import { isSuperAdmin } from "@/server/superadmin";

/** List all SaaS plans from Master DB (Super Admin only). */
export async function GET(req: Request) {
  if (!isSuperAdmin(req)) return bad("Unauthorized", 401);
  try {
    return Response.json({ plans: await listPlans() });
  } catch (e) {
    return bad(friendlyDbError(e, "Could not load plans"), 500);
  }
}

/** Create a new SaaS plan (Super Admin only). */
export async function POST(req: Request) {
  if (!isSuperAdmin(req)) return bad("Unauthorized", 401);
  const b = await body<{ id?: string; name?: string; monthlyPrice?: number; yearlyPrice?: number; summary?: string }>(req);
  try {
    const plans = await savePlan({
      id: b.id,
      name: String(b.name ?? ""),
      monthlyPrice: Number(b.monthlyPrice ?? 0),
      yearlyPrice: Number(b.yearlyPrice ?? 0),
      summary: b.summary,
      create: true,
    });
    return Response.json({ plans });
  } catch (e) {
    return bad(friendlyDbError(e, "Could not create plan"));
  }
}

/** Update an existing SaaS plan's name, pricing, or summary (Super Admin only). */
export async function PATCH(req: Request) {
  if (!isSuperAdmin(req)) return bad("Unauthorized", 401);
  const b = await body<{ id?: string; name?: string; monthlyPrice?: number; yearlyPrice?: number; summary?: string }>(req);
  if (!b.id) return bad("Missing plan ID");
  try {
    const plans = await savePlan({
      id: b.id,
      name: String(b.name ?? ""),
      monthlyPrice: Number(b.monthlyPrice ?? 0),
      yearlyPrice: Number(b.yearlyPrice ?? 0),
      summary: b.summary,
    });
    return Response.json({ plans });
  } catch (e) {
    return bad(friendlyDbError(e, "Could not update plan"));
  }
}

/** Delete a SaaS plan if no clients are using it (Super Admin only). */
export async function DELETE(req: Request) {
  if (!isSuperAdmin(req)) return bad("Unauthorized", 401);
  const b = await body<{ id?: string }>(req);
  if (!b.id) return bad("Missing plan ID");
  try {
    const plans = await deletePlan(b.id);
    return Response.json({ plans });
  } catch (e) {
    return bad(friendlyDbError(e, "Could not delete plan"));
  }
}
