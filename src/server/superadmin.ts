// Super Admin authentication for /admin. Server-only.
// Configure SUPER_ADMIN_ID and SUPER_ADMIN_PASSWORD in web/.env.local (or Vercel env vars).

import { createHash } from "node:crypto";

const ADMIN_ID = () => (process.env.SUPER_ADMIN_ID || "admin").trim();
const ADMIN_PASS = () => process.env.SUPER_ADMIN_PASSWORD || "admin123";
const ADMIN_SECRET = () => process.env.SUPER_ADMIN_SECRET || process.env.TENANT_ENCRYPTION_KEY || ADMIN_PASS();

const COOKIE = "abc_super_admin";

function token() {
  return createHash("sha256")
    .update(`superadmin:${ADMIN_ID()}:${ADMIN_PASS()}:${ADMIN_SECRET()}`)
    .digest("hex");
}

export function superAdminMatches(id: string, password: string): boolean {
  return id.trim() === ADMIN_ID() && password === ADMIN_PASS();
}

export function isSuperAdmin(req: Request): boolean {
  const raw = req.headers.get("cookie") ?? "";
  return raw.split(/;\s*/).some((c) => c === `${COOKIE}=${token()}`);
}

export function superAdminCookie(maxAgeDays = 7): string {
  return `${COOKIE}=${token()}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeDays * 86400}`;
}

export function clearSuperAdminCookie(): string {
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}
