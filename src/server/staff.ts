// Staff gate for the kitchen & counter screens.
//  - Registered restaurants sign in with their email + password: the abc_staff cookie is a
//    signed, expiring session (see ./auth).
//  - The built-in demo store (no /r/<slug>) and restaurants created before logins existed
//    still use the staff PIN.
import { createHash } from "node:crypto";
import { sessionToken, sessionValid } from "./auth";
import { currentTenant } from "./db";
import { resolveTenant, type TenantRecord } from "./master";

const DEFAULT_PIN = process.env.STAFF_PIN || "1234";
const COOKIE = "abc_staff";

type Who = TenantRecord | undefined;

const usesPassword = (t: Who): t is TenantRecord & { passwordHash: string } => Boolean(t?.passwordHash);

const pinTokenFor = (pin: string, scope: string) =>
  createHash("sha256")
    .update(scope === "default" ? `abc-staff:${pin}` : `abc-staff:${scope}:${pin}`)
    .digest("hex");

const pinOf = (t: Who) => (t ? t.staffPin || DEFAULT_PIN : DEFAULT_PIN);
const scopeOf = (t: Who) => (t ? t.slug : "default");

const cookieValue = (req: Request) =>
  (req.headers.get("cookie") ?? "")
    .split(/;\s*/)
    .find((c) => c.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1);

/** "password" = email + password login, "pin" = the old staff PIN pad. */
export const loginMode = (t: Who = currentTenant()) => (usesPassword(t) ? "password" : "pin");

/** Is this cookie value a valid staff sign-in for the restaurant? */
export function isStaffToken(value: string | undefined, t: Who = currentTenant()) {
  if (!value) return false;
  if (usesPassword(t)) return sessionValid(value, t.slug, t.passwordHash);
  return value === pinTokenFor(pinOf(t), scopeOf(t));
}

export const isStaff = (req: Request, t: Who = currentTenant()) => isStaffToken(cookieValue(req), t);

/** PIN sign-in only works where the restaurant has no password login. */
export const pinMatches = (pin: string, t: Who = currentTenant()) => !usesPassword(t) && pin === pinOf(t);

export const staffCookie = (maxAgeDays = 7, t: Who = currentTenant()) =>
  `${COOKIE}=${pinTokenFor(pinOf(t), scopeOf(t))}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeDays * 86400}`;

/** Session cookie after an email + password sign-in. `remember` keeps it for 30 days, else until the app closes (max 12 h). */
export function sessionCookie(t: TenantRecord & { passwordHash: string }, remember: boolean) {
  const ms = remember ? 30 * 86_400_000 : 12 * 3_600_000;
  const token = sessionToken(t.slug, t.passwordHash, Date.now() + ms);
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax${remember ? `; Max-Age=${ms / 1000}` : ""}`;
}

export const clearStaffCookie = () => `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;

/** Remembers which restaurant this device belongs to (a year). */
export const tenantCookie = (slug: string) => `abc_tenant=${slug}; Path=/; SameSite=Lax; Max-Age=${365 * 86400}`;

/** The restaurant this device is signed in to (abc_tenant cookie + a valid staff session), or null. */
export async function signedInTenant(req: Request): Promise<TenantRecord | null> {
  const slug = (req.headers.get("cookie") ?? "")
    .split(/;\s*/)
    .find((x) => x.startsWith("abc_tenant="))
    ?.split("=")[1]
    ?.trim()
    .toLowerCase();
  if (!slug) return null;
  const t = await resolveTenant(slug).catch(() => null);
  return t && isStaff(req, t) ? t : null;
}

/** After the web address changes: the same sign-in (same expiry) re-issued for the new address. */
export function movedSessionCookie(req: Request, t: TenantRecord, newSlug: string): string | null {
  return reissuedSessionCookie(req, t, newSlug, t.passwordHash);
}

/**
 * The same sign-in (same expiry) re-issued after the web address and/or the password changed,
 * so this device stays signed in. Other devices signed in with the old password are signed out.
 */
export function reissuedSessionCookie(req: Request, t: TenantRecord, newSlug: string, newHash: string | null): string | null {
  const value = cookieValue(req);
  if (!usesPassword(t) || !newHash || !value || !sessionValid(value, t.slug, t.passwordHash)) return null;
  const expiresAt = Number(value.split(".")[0]);
  if (!Number.isFinite(expiresAt)) return null;
  const token = sessionToken(newSlug, newHash, expiresAt);
  const secs = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${secs}`;
}
