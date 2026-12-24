import type { PayMethod, PaymentSplit } from "@/lib/api-types";
import type { ShopReceiptSettings } from "@/lib/restaurant";
import { attempt, bad, body } from "@/server/http";
import { isStaff } from "@/server/staff";
import { counterAction, viewCounter } from "@/server/store";
import { saveLayout, type LayoutInput } from "@/server/tables";
import { route } from "@/server/db";

const METHODS = new Set<PayMethod>(["upi", "card", "cash"]);

/** Everything the counter (cashier) screen shows. Staff only. */
export const GET = route({ history: true }, async (req: Request) => {
  if (!isStaff(req)) return bad("Staff only", 401);
  return Response.json(viewCounter());
});

/**
 * Counter actions. Staff only.
 *   { action: "pay", table, method }           — marks the bill paid (test mode: a demo payment; real payments: staff got the money)
 *   { action: "cleaned", table }               — table wiped, ready for the next guests
 *   { action: "request-done", table, at }      — a waiter call / water / plates … was handled
 *   { action: "all-requests-done", table }
 *   { action: "picked", roundId }              — waiter took the food from the pass
 *   { action: "layout", layout: { rooms, tables } } — saves the floor plan (Edit layout)
 */
const NO_TABLE_ACTIONS = new Set(["picked", "tour-seen", "save-receipt", "set-round-status", "update-item-qty", "cancel-round"]);

export const POST = route({ history: true }, async (req: Request) => {
  if (!isStaff(req)) return bad("Staff only", 401);
  const payload = await body<{
    action?: string;
    table?: number;
    method?: PayMethod;
    splits?: PaymentSplit[];
    at?: number;
    roundId?: string;
    itemId?: string;
    menuId?: string;
    qty?: number;
    status?: "new" | "cooking" | "ready" | "served";
    discount?: { type: "percent" | "flat"; value: number; reason?: string } | null;
    receipt?: Partial<ShopReceiptSettings>;
    layout?: LayoutInput;
  }>(req);
  const { layout, ...input } = payload;
  const { action, table, method, at } = input;
  if (!action) return bad("Missing action");
  if (action === "layout") return attempt(() => saveLayout(layout ?? {})) ?? Response.json(viewCounter());
  if (!NO_TABLE_ACTIONS.has(action) && !(Number.isInteger(table) && table! >= 1 && table! <= 999)) return bad("Unknown table");
  if (method && !METHODS.has(method)) return bad("Choose how they paid");
  if (input.splits?.some((s) => !METHODS.has(s.method))) return bad("Choose how they paid");
  return attempt(() => counterAction(action, { ...input, at: Number(at) })) ?? Response.json(viewCounter());
});
