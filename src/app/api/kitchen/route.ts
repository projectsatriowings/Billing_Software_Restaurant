import { attempt, bad, body } from "@/server/http";
import { isKitchenStaff } from "@/server/staff";
import { kitchenAction, viewKitchen } from "@/server/store";
import { route } from "@/server/db";

/** Everything the kitchen screen shows. Staff only. */
export const GET = route({ history: true }, async (req: Request) => {
  if (!isKitchenStaff(req)) return bad("Staff only", 401);
  return Response.json(viewKitchen());
});

/**
 * Kitchen actions on an order (whole order when `station` is omitted / "all", or one station's dishes):
 *   { action: "start" | "toggle-item" | "all-ready" | "picked" | "back-to-cooking" | "cancel", roundId, station?, itemId? }
 */
export const POST = route({ history: true }, async (req: Request) => {
  if (!isKitchenStaff(req)) return bad("Staff only", 401);
  const { action, roundId, itemId, station } = await body<{ action?: string; roundId?: string; itemId?: string; station?: string }>(req);
  if (!action || !roundId) return bad("Missing order");
  const section = station && station !== "all" ? station : undefined;
  return attempt(() => kitchenAction(action, roundId, itemId, section)) ?? Response.json(viewKitchen());
});
