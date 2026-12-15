import { attempt, bad, body } from "@/server/http";
import { isStaff } from "@/server/staff";
import { tablesAction, viewTables } from "@/server/tables";
import { route } from "@/server/db";
import { checkTableLimit } from "@/server/plan-guard";

/** Tables, their QR links and secret codes. Staff only. */
export const GET = route({ history: true }, async (req: Request) => {
  if (!isStaff(req)) return bad("Staff only", 401);
  return Response.json(viewTables(req));
});

/**
 * Staff only.
 *   { action: "add", table, seats } · { action: "edit", table, seats } · { action: "remove", table }
 *   { action: "new-code", table }      — old QR stops working at once
 *   { action: "printed", tables: [] }  — cards were printed
 *   { action: "base", url | null }     — address used in every QR (null = the address the counter is open on)
 */
export const POST = route({ history: true }, async (req: Request) => {
  if (!isStaff(req)) return bad("Staff only", 401);
  const b = await body<{ action?: string; table?: number; seats?: number; tables?: number[]; url?: string | null }>(req);
  if (!b.action) return bad("Missing action");
  if (b.action === "add") {
    const err = await checkTableLimit(req);
    if (err) return bad(err, 403);
  }
  return attempt(() => tablesAction(b.action!, b)) ?? Response.json(viewTables(req));
});
