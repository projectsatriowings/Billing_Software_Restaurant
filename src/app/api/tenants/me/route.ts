import { checkPasswordRules, EMAIL_RE, hashPassword, verifyPassword } from "@/server/auth";
import { bad, body } from "@/server/http";
import { changeTenantSlug, friendlyDbError, syncTenantName, tenantAccount, updateTenantAccount } from "@/server/master";
import { PLACE_TYPES } from "@/lib/place-types";
import { slugStatus } from "@/server/onboarding";
import { reissuedSessionCookie, signedInTenant, tenantCookie } from "@/server/staff";

/** The signed-in restaurant's own account: { slug, ownerName, email, placeType } (Counter → Shop settings). */
export async function GET(req: Request) {
  const t = await signedInTenant(req);
  if (!t) return bad("Sign in first", 401);
  try {
    return Response.json({ slug: t.slug, ...(await tenantAccount(t.id)) });
  } catch (e) {
    return bad(friendlyDbError(e, "Could not load your account"), 500);
  }
}

/**
 * The signed-in restaurant changes its own account details from Counter → Shop settings:
 *   { slug? }        new web address (old QR codes stop working)
 *   { name? }        keeps the platform's copy of the shop name in step
 *   { ownerName?, placeType? }
 *   { email?, password?, currentPassword }  a new login email and/or password — needs the current password
 * This device stays signed in after a new address or password; other devices sign in again.
 */
export async function PATCH(req: Request) {
  const t = await signedInTenant(req);
  if (!t) return bad("Sign in first", 401);
  const b = await body<{ slug?: string; name?: string; ownerName?: string; placeType?: string; email?: string; password?: string; currentPassword?: string }>(req);
  try {
    const change: { ownerName?: string; email?: string; placeType?: string; passwordHash?: string } = {};
    if (b.ownerName !== undefined) {
      const ownerName = String(b.ownerName).trim().slice(0, 60);
      if (ownerName.length < 2) return bad("Enter the owner's name");
      change.ownerName = ownerName;
    }
    if (b.placeType !== undefined) {
      if (!PLACE_TYPES.includes(b.placeType as (typeof PLACE_TYPES)[number])) return bad("Pick the kind of place");
      change.placeType = b.placeType;
    }
    const current = await tenantAccount(t.id);
    const email = b.email === undefined ? undefined : String(b.email).trim().toLowerCase().slice(0, 100);
    const emailChanges = email !== undefined && email !== current.email.toLowerCase();
    if (emailChanges || b.password) {
      if (!t.passwordHash || !verifyPassword(String(b.currentPassword ?? ""), t.passwordHash)) return bad("Your current password isn't right");
      if (emailChanges) {
        if (!EMAIL_RE.test(email!)) return bad("Enter a valid email — you sign in with it");
        change.email = email;
      }
      if (b.password) {
        checkPasswordRules(String(b.password));
        change.passwordHash = hashPassword(String(b.password));
      }
    }

    let slug = t.slug;
    if (b.slug !== undefined && b.slug.trim().toLowerCase() !== t.slug) {
      const check = await slugStatus(String(b.slug));
      if (!check.ok) return bad(check.message);
      slug = await changeTenantSlug(t.id, t.slug, String(b.slug));
    }
    await updateTenantAccount(t.id, slug, change);
    if (b.name !== undefined) await syncTenantName(t.id, slug, String(b.name));

    const headers = new Headers();
    if (slug !== t.slug) headers.append("Set-Cookie", tenantCookie(slug));
    if (slug !== t.slug || change.passwordHash) {
      const session = reissuedSessionCookie(req, t, slug, change.passwordHash ?? t.passwordHash);
      if (session) headers.append("Set-Cookie", session);
    }
    return Response.json({ slug, next: `/r/${slug}/counter`, ...(await tenantAccount(t.id)) }, { headers });
  } catch (e) {
    return bad(friendlyDbError(e, "Could not save"));
  }
}
