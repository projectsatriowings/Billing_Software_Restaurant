import { route, withStore } from "@/server/db";
import { resolveTenantById } from "@/server/master";
import { parsePhotoName, readPhoto } from "@/server/menu";

const send = (photo: { bytes: Buffer; type: string } | null) =>
  photo
    ? new Response(new Uint8Array(photo.bytes), {
        headers: { "content-type": photo.type, "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" },
      })
    : new Response("Not found", { status: 404 });

/**
 * Dish photos uploaded on the counter. File names are random and never reused, so they cache forever.
 * A registered restaurant's photo name carries its ID (`t<id>_<file>`), so it is read from that
 * restaurant's database even when no cookie comes with the request (Next's image resizer);
 * plain names are the demo store's (or the request's restaurant, for photos saved before this).
 */
export async function GET(req: Request, ctx: RouteContext<"/api/menu/photo/[name]">) {
  const parsed = parsePhotoName((await ctx.params).name);
  if (!parsed) return send(null);
  if (parsed.tenantId) {
    const t = await resolveTenantById(parsed.tenantId).catch(() => null);
    if (!t) return send(null);
    return send(await withStore({}, () => readPhoto(parsed.name), t));
  }
  return route<[Request]>({}, async () => send(await readPhoto(parsed.name)))(req);
}
