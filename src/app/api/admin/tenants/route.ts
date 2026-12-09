import type { BillingCycle, PlanId, TenantStatus } from "@/lib/plans";
import { adminOverview, recordPayment } from "@/server/admin";
import { ensureSchemaAndSeed } from "@/server/db";
import { bad, body } from "@/server/http";
import { deleteTenant, friendlyDbError, listTenants, registerTenant, updateTenant } from "@/server/master";
import { isSuperAdmin } from "@/server/superadmin";

/** List all restaurant clients (Super Admin only). */
export async function GET(req: Request) {
  if (!isSuperAdmin(req)) return bad("Unauthorized", 401);
  try {
    return Response.json({ tenants: await listTenants() });
  } catch (e) {
    return bad(friendlyDbError(e, "Could not load clients"), 500);
  }
}

/** Create & provision a new client + Neon Tenant DB (Super Admin only). `paymentReceived` also records the first payment. */
export async function POST(req: Request) {
  if (!isSuperAdmin(req)) return bad("Unauthorized", 401);
  const b = await body<{
    name?: string;
    slug?: string;
    ownerName?: string;
    ownerEmail?: string;
    staffPin?: string;
    plan?: PlanId;
    status?: TenantStatus;
    billingCycle?: BillingCycle;
    notes?: string;
    paymentReceived?: boolean;
    paymentMethod?: string;
  }>(req);
  if (!b.name || !b.slug) return bad("Enter restaurant name and URL slug");
  try {
    const t = await registerTenant(
      {
        name: String(b.name),
        slug: String(b.slug),
        ownerName: b.ownerName,
        ownerEmail: b.ownerEmail,
        staffPin: b.staffPin,
        plan: b.plan,
        status: b.status,
        billingCycle: b.billingCycle,
        notes: b.notes,
        // active without a payment yet: the first bill is due today
        planExpiresAt: b.status === "active" ? new Date() : undefined,
        source: "created",
      },
      ensureSchemaAndSeed,
    );
    if (b.paymentReceived && b.status !== "trial") await recordPayment({ tenantId: t.id, method: b.paymentMethod });
    return Response.json({ id: t.id, overview: await adminOverview() });
  } catch (e) {
    return bad(friendlyDbError(e, "Could not create client"));
  }
}

/** Update a client's details, plan, status, billing, dates, or extend a trial (Super Admin only). */
export async function PATCH(req: Request) {
  if (!isSuperAdmin(req)) return bad("Unauthorized", 401);
  const b = await body<{
    id?: string;
    name?: string;
    ownerName?: string;
    ownerEmail?: string;
    staffPin?: string;
    plan?: PlanId;
    status?: TenantStatus;
    billingCycle?: BillingCycle;
    notes?: string;
    planExpiresAt?: string | null;
    extendTrialDays?: number;
    password?: string;
  }>(req);
  if (!b.id) return bad("Missing client ID");
  try {
    await updateTenant(String(b.id), b);
    return Response.json({ overview: await adminOverview() });
  } catch (e) {
    return bad(friendlyDbError(e, "Could not update client"));
  }
}

/** Remove a client: { id, dropDatabase? } — dropDatabase also deletes its Neon database (cannot be undone). */
export async function DELETE(req: Request) {
  if (!isSuperAdmin(req)) return bad("Unauthorized", 401);
  const b = await body<{ id?: string; dropDatabase?: boolean }>(req);
  if (!b.id) return bad("Missing client ID");
  try {
    await deleteTenant(String(b.id), { dropDatabase: b.dropDatabase === true });
    return Response.json({ overview: await adminOverview() });
  } catch (e) {
    return bad(friendlyDbError(e, "Could not delete client"));
  }
}
