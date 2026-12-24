import { attempt, bad, body } from "@/server/http";
import { adminMenu, menuAction, type DishInput } from "@/server/menu";
import { isStaff } from "@/server/staff";
import { route } from "@/server/db";
import { checkKitchenLimit, checkMenuLimit } from "@/server/plan-guard";

/** Everything on the menu (hidden dishes too) for the counter's Menu page. Staff only. */
export const GET = route({ history: true }, async (req: Request) => {
  if (!isStaff(req)) return bad("Staff only", 401);
  return Response.json(adminMenu());
});

/**
 * Staff only. Guests see every change on their next menu check (≤ 15 s).
 *   { action: "add-dish", dish } → { ...view, id }  ·  { action: "edit-dish", id, dish }  ·  { action: "delete-dish", id }
 *   { action: "sold-out", id, soldOut }
 *   { action: "add-category", name, station } → { ...view, id }  ·  { action: "edit-category", id, name, station }
 *   { action: "delete-category", id }  ·  { action: "order-categories", ids }
 *   kitchen sections: { action: "add-station", name, cook } → { ...view, id }  ·  { action: "edit-station", station, name?, cook? }
 *                     { action: "delete-station", station }  ·  { action: "one-kitchen" } (no sections)
 */
export const POST = route({ history: true }, async (req: Request) => {
  if (!isStaff(req)) return bad("Staff only", 401);
  const b = await body<{ action?: string; id?: string; dish?: DishInput; soldOut?: boolean; name?: string; station?: string; ids?: string[]; cook?: boolean }>(req);
  if (!b.action) return bad("Missing action");
  if (b.action === "add-dish") {
    const err = await checkMenuLimit(req);
    if (err) return bad(err, 403);
  }
  if (b.action === "add-station") {
    const err = await checkKitchenLimit(req);
    if (err) return bad(err, 403);
  }
  let id: string | void = undefined;
  return attempt(() => void (id = menuAction(b.action!, b))) ?? Response.json({ ...adminMenu(), id: id ?? null });
});
