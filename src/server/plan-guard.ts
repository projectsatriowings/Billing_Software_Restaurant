import { planLimits, STANDARD_LIMITS, type PlanLimits } from "@/lib/plans";
import { query } from "@/server/db";
import { getPlan } from "@/server/master";
import { adminMenu } from "@/server/menu";
import { signedInTenant } from "@/server/staff";
import { viewTables } from "@/server/tables";

export async function getTenantLimits(req: Request): Promise<{ plan: string; limits: PlanLimits } | null> {
  const t = await signedInTenant(req);
  if (!t) return null;
  const planRow = await getPlan(t.plan).catch(() => null);
  return {
    plan: t.plan,
    limits: t.status === "trial" ? STANDARD_LIMITS : (planRow?.limits ?? planLimits(t.plan)),
  };
}

export async function checkMenuLimit(req: Request): Promise<string | null> {
  const info = await getTenantLimits(req);
  if (!info || info.limits.maxMenuItems === null) return null;
  try {
    const res = await query<{ n: string }>(`SELECT count(*)::text AS n FROM menu_items`);
    const count = Number(res.rows[0]?.n ?? 0);
    if (count >= info.limits.maxMenuItems) {
      return `Your ${info.plan} plan allows up to ${info.limits.maxMenuItems} menu items. Upgrade to Premium for unlimited menu items.`;
    }
  } catch {}
  return null;
}

export async function checkTableLimit(req: Request): Promise<string | null> {
  const info = await getTenantLimits(req);
  if (!info || info.limits.maxTables === null) return null;
  try {
    const count = viewTables(req).tables?.length ?? 0;
    if (count >= info.limits.maxTables) {
      return `Your ${info.plan} plan allows up to ${info.limits.maxTables} tables. Upgrade to Premium for unlimited tables.`;
    }
  } catch {}
  return null;
}

export async function checkKitchenLimit(req: Request): Promise<string | null> {
  const info = await getTenantLimits(req);
  if (!info) return null;
  if (!info.limits.features.separateKitchen) {
    return `Your ${info.plan} plan only includes 1 kitchen (no separate kitchens). Upgrade to Premium to add separate kitchens.`;
  }
  if (info.limits.maxKitchens !== null) {
    try {
      const count = Math.max(1, adminMenu().stations?.length ?? 1);
      if (count >= info.limits.maxKitchens) {
        return `Your ${info.plan} plan allows up to ${info.limits.maxKitchens} kitchens. Upgrade to Premium for unlimited kitchens.`;
      }
    } catch {}
  }
  return null;
}
