import { bad, body } from "@/server/http";
import { changeTenantSlug, friendlyDbError, syncTenantName } from "@/server/master";
import { slugStatus } from "@/server/onboarding";
import { movedSessionCookie, signedInTenant, tenantCookie } from "@/server/staff";

/**
 * The signed-in restaurant changes its own account details from Counter → Settings:
 * { slug? } new web address (old QR codes stop working), { name? } keeps the platform's copy in step.
 */
export async function PATCH(req: Request) {
  const t = await signedInTenant(req);
  if (!t) return bad("Sign in first", 401);
  const b = await body<{ slug?: string; name?: string }>(req);
  try {
    let slug = t.slug;
    if (b.slug !== undefined && b.slug.trim().toLowerCase() !== t.slug) {
      const check = await slugStatus(String(b.slug));
      if (!check.ok) return bad(check.message);
      slug = await changeTenantSlug(t.id, t.slug, String(b.slug));
    }
    if (b.name !== undefined) await syncTenantName(t.id, slug, String(b.name));
    const headers = new Headers();
    if (slug !== t.slug) {
      headers.append("Set-Cookie", tenantCookie(slug));
      const session = movedSessionCookie(req, t, slug);
      if (session) headers.append("Set-Cookie", session);
    }
    return Response.json({ slug, next: `/r/${slug}/counter` }, { headers });
  } catch (e) {
    return bad(friendlyDbError(e, "Could not save"));
  }
}
