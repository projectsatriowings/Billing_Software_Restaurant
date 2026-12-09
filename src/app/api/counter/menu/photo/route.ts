import { route } from "@/server/db";
import { bad } from "@/server/http";
import { MAX_PHOTO_BYTES, savePhoto } from "@/server/menu";
import { downloadImage } from "@/server/photo-link";
import { isStaff } from "@/server/staff";

/**
 * Save a dish photo. Returns { url } to put on the dish. Staff only.
 *  - the raw image as the request body (upload from this device), or
 *  - JSON { link } — a picture's address (Google Drive share links work); the server keeps a copy.
 * Runs inside the restaurant's own store, so the sign-in check and the saved photo use its database.
 */
export const POST = route<[Request]>({}, async (req) => {
  if (!isStaff(req)) return bad("Staff only", 401);
  try {
    let bytes: Uint8Array;
    if ((req.headers.get("content-type") ?? "").includes("application/json")) {
      const { link } = (await req.json().catch(() => ({}))) as { link?: string };
      if (!link?.trim()) return bad("Paste the picture's link");
      bytes = await downloadImage(link);
    } else {
      if (Number(req.headers.get("content-length") ?? 0) > MAX_PHOTO_BYTES) return bad("That photo is too big (max 4 MB)", 413);
      bytes = new Uint8Array(await req.arrayBuffer());
    }
    return Response.json({ url: await savePhoto(bytes) });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Couldn't save the photo";
    // a link that opened a web page instead of a picture
    return bad(msg.startsWith("Use a JPG") && (req.headers.get("content-type") ?? "").includes("json") ? "That link isn't a picture. For Google Drive, set sharing to “Anyone with the link” and paste the share link." : msg);
  }
});
