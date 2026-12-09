import { bad, body } from "@/server/http";
import { clearSuperAdminCookie, isSuperAdmin, superAdminCookie, superAdminMatches } from "@/server/superadmin";

/** Check if this browser is signed in as Super Admin. */
export async function GET(req: Request) {
  return Response.json({ authenticated: isSuperAdmin(req) });
}

/** Sign in with Super Admin ID and Password: { id, password }. */
export async function POST(req: Request) {
  const { id, password } = await body<{ id?: string; password?: string }>(req);
  if (!id || !password || !superAdminMatches(String(id), String(password))) {
    return bad("Invalid admin ID or password", 401);
  }
  return Response.json({ authenticated: true }, { headers: { "Set-Cookie": superAdminCookie() } });
}

/** Sign out of Super Admin. */
export async function DELETE() {
  return Response.json({ authenticated: false }, { headers: { "Set-Cookie": clearSuperAdminCookie() } });
}
