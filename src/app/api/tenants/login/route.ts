import { clearTries, clientIp, EMAIL_RE, guardTries, verifyPassword } from "@/server/auth";
import { bad, body } from "@/server/http";
import { ensureMasterReady, friendlyDbError, masterQuery, resolveTenant } from "@/server/master";
import { sessionCookie, tenantCookie } from "@/server/staff";

/**
 * Restaurant sign-in: { email, password, remember? } → sets the device's restaurant (abc_tenant)
 * and a signed staff session, and says where to go next.
 */
export async function POST(req: Request) {
  const b = await body<{ email?: string; password?: string; remember?: boolean }>(req);
  const email = String(b.email ?? "").trim().toLowerCase();
  const password = String(b.password ?? "");
  if (!EMAIL_RE.test(email) || !password) return bad("Enter your email and password");

  try {
    guardTries(`login:${email}`, 8, 15, "sign-in attempts");
    guardTries(`login-ip:${clientIp(req)}`, 30, 15, "sign-in attempts");
  } catch (e) {
    return bad(e instanceof Error ? e.message : "Too many tries", 429);
  }

  try {
    await ensureMasterReady();
    const res = await masterQuery<{ slug: string; status: string; password_hash: string }>(
      `SELECT slug, status, password_hash FROM tenants WHERE lower(owner_email) = $1 AND password_hash IS NOT NULL`,
      [email],
    );
    const row = res.rows[0];
    // same answer for "no such email" and "wrong password"
    if (!row || !verifyPassword(password, row.password_hash)) return bad("Wrong email or password", 401);
    if (row.status === "suspended") return bad("This restaurant account is suspended — contact Atriowings support", 403);

    const t = await resolveTenant(row.slug);
    if (!t.passwordHash) return bad("Wrong email or password", 401);
    clearTries(`login:${email}`);
    const headers = new Headers();
    headers.append("Set-Cookie", tenantCookie(t.slug));
    headers.append("Set-Cookie", sessionCookie({ ...t, passwordHash: t.passwordHash }, b.remember !== false));
    return Response.json({ slug: t.slug, next: `/r/${t.slug}/counter` }, { headers });
  } catch (e) {
    return bad(friendlyDbError(e, "Could not sign in"), 500);
  }
}
