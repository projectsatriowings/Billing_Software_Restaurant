import { bad, body } from "@/server/http";
import { state, withStore } from "@/server/db";
import { resolveTenant, trialEnded, type TenantRecord } from "@/server/master";
import { clearStaffCookie, isStaff, loginMode, pinMatches, staffCookie } from "@/server/staff";

/** Which restaurant this request is for: /r/<slug> header first, then the device's abc_tenant cookie. */
function slugOf(req: Request) {
  const h = req.headers.get("x-tenant-slug")?.trim().toLowerCase();
  const c = (req.headers.get("cookie") ?? "")
    .split(/;\s*/)
    .find((x) => x.startsWith("abc_tenant="))
    ?.split("=")[1]
    ?.trim()
    .toLowerCase();
  return h || c || null;
}

const DAY = 86_400_000;

/** What the sign-in / lock screens show about the restaurant. */
async function tenantView(t: TenantRecord) {
  const receipt = await withStore({}, () => state().settings.receipt, t).catch(() => null);
  const now = Date.now();
  return {
    slug: t.slug,
    name: receipt?.name?.trim() || t.name,
    logo: typeof receipt?.logo === "string" ? receipt.logo : null,
    themeColor: typeof receipt?.themeColor === "string" ? receipt.themeColor : null,
    darkColor: typeof receipt?.darkColor === "string" ? receipt.darkColor : null,
    email: t.ownerEmail,
    plan: t.plan,
    billingCycle: t.billingCycle,
    status: t.status,
    planExpiresAt: t.planExpiresAt,
    trialDaysLeft: t.status === "trial" && t.planExpiresAt !== null ? Math.max(0, Math.ceil((t.planExpiresAt - now) / DAY)) : null,
    locked: trialEnded(t, now),
  };
}

/** Is this device signed in as staff, and how does this restaurant sign in? */
export async function GET(req: Request) {
  const slug = slugOf(req);
  if (!slug) return Response.json({ staff: isStaff(req, undefined), mode: "pin", tenant: null });
  try {
    const t = await resolveTenant(slug);
    return Response.json({ staff: isStaff(req, t), mode: loginMode(t), tenant: await tenantView(t) });
  } catch (e) {
    // unknown or suspended restaurant: show the message on the sign-in screen
    return Response.json({ staff: false, mode: "password", tenant: null, error: e instanceof Error ? e.message : "Restaurant not found" });
  }
}

/** Sign in with the staff PIN: { pin } — only for the demo store and restaurants without a password login. */
export async function POST(req: Request) {
  const slug = slugOf(req);
  const t = slug ? await resolveTenant(slug).catch(() => undefined) : undefined;
  if (slug && !t) return bad("Restaurant not found", 404);
  if (loginMode(t) === "password") return bad("Sign in with your email and password", 400);
  const { pin } = await body<{ pin?: string }>(req);
  if (!pin || !pinMatches(String(pin), t)) return bad("Wrong PIN", 401);
  return Response.json({ staff: true }, { headers: { "Set-Cookie": staffCookie(7, t) } });
}

/** Sign out. */
export async function DELETE() {
  return Response.json({ staff: false }, { headers: { "Set-Cookie": clearStaffCookie() } });
}
