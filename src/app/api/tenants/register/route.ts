import { clientIp, guardTries } from "@/server/auth";
import { bad, body } from "@/server/http";
import { friendlyDbError } from "@/server/master";
import { registerRestaurant, slugStatus, type RegistrationInput } from "@/server/onboarding";
import { tenantCookie } from "@/server/staff";

/** Is this web address free? GET ?slug=spice-garden → { ok, message } */
export async function GET(req: Request) {
  const slug = new URL(req.url).searchParams.get("slug") ?? "";
  try {
    return Response.json(await slugStatus(slug));
  } catch (e) {
    return bad(friendlyDbError(e, "Could not check that name"), 500);
  }
}

/**
 * First-launch registration: { shop: {...}, account: { name, email, password } }.
 * Creates the restaurant's own database on a 7-day free trial, fills in its bill settings,
 * tables and UPI, and remembers the restaurant on this device. The person then signs in.
 */
export async function POST(req: Request) {
  try {
    guardTries(`register:${clientIp(req)}`, 5, 60, "registrations from this network");
  } catch (e) {
    return bad(e instanceof Error ? e.message : "Too many tries", 429);
  }
  const b = await body<RegistrationInput>(req);
  try {
    const t = await registerRestaurant(b);
    return Response.json({ slug: t.slug, name: t.name, next: "/login" }, { headers: { "Set-Cookie": tenantCookie(t.slug) } });
  } catch (e) {
    return bad(friendlyDbError(e, "Could not register your restaurant"));
  }
}
