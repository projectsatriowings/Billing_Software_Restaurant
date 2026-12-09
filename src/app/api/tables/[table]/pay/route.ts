import type { PayMethod, PaymentSplit } from "@/lib/api-types";
import { attempt, bad, body } from "@/server/http";
import { paymentSettings } from "@/server/shop";
import { guestTable } from "@/server/tables";
import { claimPayment, pay, viewTable } from "@/server/store";
import { route } from "@/server/db";

const METHODS = new Set<PayMethod>(["upi", "card", "cash"]);

/**
 * The guest pays from their phone: { method }.
 *   Test mode: records a demo payment, no money moves.
 *   Real payments: only tells the counter how they're paying (UPI sent to the shop's UPI ID, or card /
 *   cash to the waiter) — the counter checks the money arrived and marks the bill paid.
 */
export const POST = route({}, async (req: Request, ctx: RouteContext<"/api/tables/[table]/pay">) => {
  const table = guestTable(req, (await ctx.params).table);
  if (table instanceof Response) return table;
  const { method, splits } = await body<{ method?: PayMethod; splits?: PaymentSplit[] }>(req);
  if ((!method || !METHODS.has(method)) && !splits?.length) return bad("Choose how to pay");
  if (splits?.some((s) => !METHODS.has(s.method))) return bad("Choose how to pay");
  const resolvedMethod = method ?? splits![0].method;
  const live = paymentSettings().live;
  return attempt(() => (live ? claimPayment(table, resolvedMethod, splits) : pay(table, resolvedMethod, splits))) ?? Response.json(viewTable(table));
});
