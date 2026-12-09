import { clearTries, clientIp, guardTries, verifyPassword } from "@/server/auth";
import { state, withStore } from "@/server/db";
import { bad, body } from "@/server/http";
import { ensureMasterReady, friendlyDbError, resolveTenant } from "@/server/master";
import { kitchenSessionCookie, tenantCookie } from "@/server/staff";

const SLUG_RE = /^[a-z0-9-]{2,40}$/;

/**
 * Kitchen sign-in: { shopId, pin } → signs this device in to that restaurant's kitchen screen only
 * (the owner's email + password is for the counter). The PIN is made on the counter's Kitchen setup page.
 */
export async function POST(req: Request) {
  const b = await body<{ shopId?: string; pin?: string }>(req);
  const slug = String(b.shopId ?? "").trim().toLowerCase().replace(/^\/?r\//, "").replace(/\/.*$/, "");
  const pin = String(b.pin ?? "").trim();
  if (!SLUG_RE.test(slug)) return bad("Enter your Shop ID — the owner can see it on the counter's Kitchen setup page");
  if (!/^\d{4,6}$/.test(pin)) return bad("The Kitchen PIN is 4–6 digits");

  // a PIN is short: few tries per device, and a cap per restaurant
  try {
    guardTries(`kitchen:${slug}:${clientIp(req)}`, 6, 15, "PIN tries");
    guardTries(`kitchen:${slug}`, 30, 15, "PIN tries for this shop");
  } catch (e) {
    return bad(e instanceof Error ? e.message : "Too many tries", 429);
  }

  try {
    await ensureMasterReady();
    const t = await resolveTenant(slug).catch(() => null);
    // same answer for "no such shop" and "wrong PIN"
    if (!t || !t.passwordHash) return bad("Wrong Shop ID or PIN", 401);
    const login = await withStore({}, () => state().settings.kitchenLogin, t);
    if (!login) return bad("This shop has no Kitchen PIN yet — the owner can make one on the counter: Kitchen setup → Kitchen login", 401);
    if (!verifyPassword(pin, login.pinHash)) return bad("Wrong Shop ID or PIN", 401);

    clearTries(`kitchen:${slug}:${clientIp(req)}`);
    const headers = new Headers();
    headers.append("Set-Cookie", tenantCookie(t.slug));
    headers.append("Set-Cookie", kitchenSessionCookie(t.slug, login));
    return Response.json({ slug: t.slug, next: `/r/${t.slug}/kitchen` }, { headers });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (/suspended/i.test(msg)) return bad(msg, 403);
    return bad(friendlyDbError(e, "Could not sign in"), 500);
  }
}
