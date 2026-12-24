import { bad, body } from "@/server/http";
import { state, withStore } from "@/server/db";
import { resolveTenant, trialEnded, type TenantRecord } from "@/server/master";
import { clearKitchenCookie, clearStaffCookie, isKitchenStaff, isStaff, loginMode, pinMatches, staffCookie } from "@/server/staff";
import type { KitchenLogin } from "@/server/types";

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
async function tenantView(t: TenantRecord, kitchenLogin: KitchenLogin | null) {
  // a shop that already has tables isn't new: it never gets the tour by itself again
  const [receipt, tourSeen] = await withStore({}, () => [state().settings.receipt, Boolean(state().settings.tourSeenAt || state().tableConfig.length)] as const, t).catch(() => [null, false] as const);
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
    /** has the counter made a Kitchen PIN yet? */
    kitchenPinSet: Boolean(kitchenLogin),
    /** has the counter's guide tour already opened once for this shop? */
    tourSeen,
  };
}

/**
 * Is this device signed in, and how does this restaurant sign in?
 * `staff` = the counter (owner's login), `kitchen` = the kitchen screen (Kitchen PIN).
 */
export async function GET(req: Request) {
  const slug = slugOf(req);
  if (!slug) {
    const staff = isStaff(req, undefined);
    return Response.json({ staff, kitchen: staff, mode: "pin", tenant: null });
  }
  try {
    const t = await resolveTenant(slug);
    const kitchenLogin = t.passwordHash ? await withStore({}, () => state().settings.kitchenLogin, t).catch(() => null) : null;
    return Response.json({
      staff: isStaff(req, t),
      kitchen: isKitchenStaff(req, t, kitchenLogin),
      mode: loginMode(t),
      tenant: await tenantView(t, kitchenLogin),
    });
  } catch (e) {
    // unknown or suspended restaurant: clear stale abc_tenant cookie if it wasn't from /r/<slug>
    const headers = new Headers();
    if (!req.headers.get("x-tenant-slug")) {
      headers.append("Set-Cookie", "abc_tenant=; Path=/; Max-Age=0; SameSite=Lax");
    }
    return Response.json(
      { staff: false, kitchen: false, mode: "password", tenant: null, error: e instanceof Error ? e.message : "Restaurant not found" },
      { headers },
    );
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

/**
 * Sign out: `?area=kitchen` signs this device out of the kitchen screen only (the counter stays
 * signed in); otherwise out of the counter. Shops with one staff PIN sign out of both.
 */
export async function DELETE(req: Request) {
  const kitchen = new URL(req.url).searchParams.get("area") === "kitchen";
  const slug = slugOf(req);
  const t = kitchen && slug ? await resolveTenant(slug).catch(() => undefined) : undefined;
  const ownKitchenLogin = Boolean(t?.passwordHash);
  return Response.json({ staff: false }, { headers: { "Set-Cookie": kitchen && ownKitchenLogin ? clearKitchenCookie() : clearStaffCookie() } });
}
