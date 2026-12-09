import { randomBytes } from "node:crypto";
import { hashPassword } from "@/server/auth";
import { currentTenant, route, state } from "@/server/db";
import { bad, body } from "@/server/http";
import { isStaff } from "@/server/staff";

/** What the counter's "Kitchen login" card shows. Never the PIN or its hash. */
function view() {
  const t = currentTenant();
  const k = state().settings.kitchenLogin;
  return {
    /** only restaurants with an email + password login have a separate kitchen login */
    available: Boolean(t?.passwordHash),
    shopId: t?.slug ?? null,
    pinSet: Boolean(k),
    updatedAt: k?.updatedAt ?? null,
  };
}

/** The kitchen screen's sign-in. Owner (counter) only. */
export const GET = route({}, async (req: Request) => {
  if (!isStaff(req)) return bad("Staff only", 401);
  return Response.json(view());
});

/**
 *   { action: "set-pin", pin }   — make or change the Kitchen PIN (4–6 digits); signs every kitchen screen out
 *   { action: "sign-out-all" }   — signs every kitchen screen out, the PIN stays
 */
export const POST = route({}, async (req: Request) => {
  if (!isStaff(req)) return bad("Staff only", 401);
  if (!currentTenant()?.passwordHash) return bad("This shop uses one staff PIN for the counter and the kitchen");
  const b = await body<{ action?: string; pin?: string }>(req);
  const s = state();
  const epoch = randomBytes(9).toString("base64url");
  if (b.action === "set-pin") {
    const pin = String(b.pin ?? "").trim();
    if (!/^\d{4,6}$/.test(pin)) return bad("The Kitchen PIN should be 4–6 digits");
    if (/^(\d)\1+$/.test(pin) || "0123456789".includes(pin) || "9876543210".includes(pin)) return bad("Pick a PIN that's harder to guess than " + pin);
    s.settings.kitchenLogin = { pinHash: hashPassword(pin), epoch, updatedAt: Date.now() };
    return Response.json(view());
  }
  if (b.action === "sign-out-all") {
    const k = s.settings.kitchenLogin;
    if (!k) return bad("There's no Kitchen PIN yet");
    s.settings.kitchenLogin = { ...k, epoch };
    return Response.json(view());
  }
  return bad("Unknown action");
});
