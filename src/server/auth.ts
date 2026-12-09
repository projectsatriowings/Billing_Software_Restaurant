// Restaurant logins: password hashing, signed sessions and a small brute-force guard. Server-only.

import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

/* ------------------------------------------------------------------ */
/* Passwords                                                            */
/* ------------------------------------------------------------------ */

export const MIN_PASSWORD = 8;

export function checkPasswordRules(pw: string) {
  if (pw.length < MIN_PASSWORD) throw new Error(`Password should be at least ${MIN_PASSWORD} characters`);
  if (pw.length > 128) throw new Error("Password is too long");
  if (!/[a-zA-Z]/.test(pw) || !/\d/.test(pw)) throw new Error("Use letters and numbers in the password");
}

/** "scrypt$<salt>$<hash>" — never the password itself. */
export function hashPassword(pw: string) {
  const salt = randomBytes(16);
  const hash = scryptSync(pw, salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export function verifyPassword(pw: string, stored: string | null | undefined) {
  if (!stored) return false;
  const [kind, saltB64, hashB64] = stored.split("$");
  if (kind !== "scrypt" || !saltB64 || !hashB64) return false;
  const want = Buffer.from(hashB64, "base64");
  const got = scryptSync(pw, Buffer.from(saltB64, "base64"), want.length, { N: 16384, r: 8, p: 1 });
  return got.length === want.length && timingSafeEqual(got, want);
}

/* ------------------------------------------------------------------ */
/* Sessions (the abc_staff cookie for restaurants that use a password)  */
/* ------------------------------------------------------------------ */

function sessionKey() {
  const raw = process.env.TENANT_ENCRYPTION_KEY?.trim();
  if (!raw) throw new Error("TENANT_ENCRYPTION_KEY is not set");
  return createHash("sha256").update(`atriowings-session:${raw}`).digest();
}

/**
 * "<expires>.<signature>". The signature covers the restaurant, the expiry and the stored
 * password hash — so changing the password signs every device out.
 */
export function sessionToken(slug: string, passwordHash: string, expiresAt: number) {
  const sig = createHmac("sha256", sessionKey()).update(`${slug}|${expiresAt}|${passwordHash}`).digest("base64url");
  return `${expiresAt}.${sig}`;
}

export function sessionValid(value: string | undefined, slug: string, passwordHash: string) {
  if (!value) return false;
  const exp = Number(value.split(".")[0]);
  if (!Number.isFinite(exp) || exp < Date.now()) return false;
  const good = Buffer.from(sessionToken(slug, passwordHash, exp));
  const got = Buffer.from(value);
  return got.length === good.length && timingSafeEqual(got, good);
}

/* ------------------------------------------------------------------ */
/* Too many tries                                                       */
/* ------------------------------------------------------------------ */

const g = globalThis as unknown as { __atrioTries?: Map<string, { n: number; until: number }> };

/** Allows `max` tries per `windowMin` minutes for a key (email, IP …); throws when used up. */
export function guardTries(key: string, max: number, windowMin: number, what = "tries") {
  const map = (g.__atrioTries ??= new Map());
  const now = Date.now();
  const cur = map.get(key);
  if (cur && cur.until > now) {
    if (cur.n >= max) {
      const mins = Math.ceil((cur.until - now) / 60_000);
      throw new Error(`Too many ${what} — wait ${mins} minute${mins === 1 ? "" : "s"} and try again`);
    }
    cur.n++;
  } else map.set(key, { n: 1, until: now + windowMin * 60_000 });
  if (map.size > 5000) for (const [k, v] of map) if (v.until < now) map.delete(k);
}

export const clearTries = (key: string) => g.__atrioTries?.delete(key);

export function clientIp(req: Request) {
  return (req.headers.get("x-forwarded-for")?.split(",")[0] ?? req.headers.get("x-real-ip") ?? "local").trim();
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
