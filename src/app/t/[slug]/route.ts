import { scan } from "@/server/tables";
import { touchTable } from "@/server/store";
import { route } from "@/server/db";
import { tenantPrefix } from "@/server/shop";

/**
 * Every table's QR code opens this link: /t/<table>-<secret code>.
 * A good code gives the phone a pass for that table and opens its menu; an old or wrong one explains what to do.
 * A registered restaurant's QR opens /r/<slug>/t/…, and the guest stays under /r/<slug> after it.
 */
export const GET = route({ lock: true }, async (_req: Request, ctx: RouteContext<"/t/[slug]">) => {
  const hit = scan((await ctx.params).slug);
  const prefix = tenantPrefix();
  if (!hit) return new Response(null, { status: 303, headers: { Location: `${prefix}/scan?old=1`, "Cache-Control": "no-store" } });
  touchTable(hit.table);
  return new Response(null, {
    status: 303,
    headers: { Location: `${prefix}/table/${hit.table}`, "Set-Cookie": hit.cookie, "Cache-Control": "no-store" },
  });
});
