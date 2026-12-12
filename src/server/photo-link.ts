// Dish photo from a link (Google Drive, a website…): the server downloads it once and keeps its own
// copy, so the menu never breaks when the link changes. Server-only.
//
// Only public https addresses are fetched — never this computer, the local network or cloud
// metadata addresses — and every redirect is checked the same way.

import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { MAX_PHOTO_BYTES } from "./menu";

/** Pictures from a link may be big phone photos: up to 15 MB is downloaded, then shrunk. */
const MAX_LINK_BYTES = 15 * 1024 * 1024;

function privateAddress(ip: string) {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith("::ffff:")) return privateAddress(v.slice(7));
  return v === "::" || v === "::1" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80") || v.startsWith("ff");
}

async function checkHost(u: URL) {
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("Use an https:// or http:// link");
  if (u.username || u.password) throw new Error("That link can't be used");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
  if (!addrs.length) throw new Error("Couldn't find that website — check the link");
  if (addrs.some((a) => privateAddress(a.address))) throw new Error("That link can't be used");
}

/** Turns common share/viewer links (Google Drive, Google Images, Dropbox, GitHub) into direct file URLs. */
export function directImageLink(raw: string): URL {
  const trimmed = raw.trim();
  const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : /^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(trimmed) ? `https://${trimmed}` : trimmed;
  let u: URL;
  try {
    u = new URL(normalized);
  } catch {
    throw new Error("Paste a valid image or website link");
  }
  if (/(^|\.)drive\.google\.com$/.test(u.hostname) || u.hostname === "docs.google.com") {
    const id = u.pathname.match(/\/(?:file\/)?d\/([\w-]{10,})/)?.[1] ?? u.searchParams.get("id");
    if (id) return new URL(`https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`);
  }
  if (/(^|\.)google\./.test(u.hostname) && u.pathname === "/imgres") {
    const imgUrl = u.searchParams.get("imgurl");
    if (imgUrl) return new URL(imgUrl);
  }
  if (/(^|\.)dropbox\.com$/.test(u.hostname)) {
    u.searchParams.set("dl", "1");
    return u;
  }
  if (u.hostname === "github.com" && u.pathname.includes("/blob/")) {
    return new URL(`https://raw.githubusercontent.com${u.pathname.replace("/blob/", "/")}`);
  }
  return u;
}

const DATA_IMAGE_RE = /^data:image\/(?:png|jpeg|jpg|webp|gif|avif);base64,([A-Za-z0-9+/=\s]+)$/i;

/** Extracts an `og:image` / `twitter:image` URL from an HTML page when someone pastes a webpage link. */
function extractHtmlImage(html: string, base: URL): URL | null {
  const patterns = [
    /<meta[^>]+(?:property|name)=["'](?:og:image|og:image:secure_url|twitter:image|twitter:image:src)["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image|og:image:secure_url|twitter:image|twitter:image:src)["']/i,
    /<link[^>]+rel=["']image_src["'][^>]+href=["']([^"']+)["']/i,
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m?.[1]) {
      try {
        return new URL(m[1].replace(/&amp;/g, "&"), base);
      } catch {
        /* ignore malformed URL */
      }
    }
  }
  return null;
}

/** Downloads the picture at the link (max 15 MB) and shrinks it like a counter upload. */
export async function downloadImage(raw: string): Promise<Uint8Array> {
  const trimmed = raw.trim();
  const dataMatch = trimmed.match(DATA_IMAGE_RE);
  if (dataMatch) {
    const buf = Buffer.from(dataMatch[1].replace(/\s+/g, ""), "base64");
    if (buf.length > MAX_LINK_BYTES) throw new Error("That picture is too big (max 15 MB)");
    return shrinkPhoto(new Uint8Array(buf));
  }
  return shrinkPhoto(await download(trimmed));
}

async function readLimited(body: ReadableStream<Uint8Array>, maxBytes: number): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maxBytes) {
      await reader.cancel();
      throw new Error("That picture is too big (max 15 MB)");
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

async function download(raw: string, depth = 0): Promise<Uint8Array> {
  let u = directImageLink(raw);
  for (let hop = 0; hop < 6; hop++) {
    await checkHost(u);
    const res = await fetch(u, {
      redirect: "manual",
      signal: AbortSignal.timeout(15_000),
      headers: {
        accept: "image/avif,image/webp,image/apng,image/*,text/html;q=0.8,*/*;q=0.5",
        "user-agent": "Mozilla/5.0 (compatible; AtriowingsMenu/1.0)",
      },
    });
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get("location");
      if (!next) break;
      u = new URL(next, u);
      continue;
    }
    if (!res.ok || !res.body) throw new Error(`Couldn't open that link (${res.status}) — make sure it is public`);
    if (Number(res.headers.get("content-length") ?? 0) > MAX_LINK_BYTES) throw new Error("That picture is too big (max 15 MB)");

    const ctype = (res.headers.get("content-type") ?? "").toLowerCase();
    if (ctype.includes("text/html")) {
      if (depth >= 1) throw new Error("That link opened a webpage instead of a picture");
      const htmlBytes = await readLimited(res.body, 1024 * 1024);
      const html = new TextDecoder().decode(htmlBytes);
      const imgUrl = extractHtmlImage(html, u);
      if (!imgUrl) throw new Error("No picture found at that link — try copying the image address directly");
      return download(imgUrl.toString(), depth + 1);
    }

    return readLimited(res.body, MAX_LINK_BYTES);
  }
  throw new Error("That link keeps redirecting — try a different one");
}

/**
 * At most 1200 px, as JPEG (same as the counter's own uploads). Uses sharp, which Next.js ships
 * for its image resizer; without it the picture is kept as it is if it's small enough.
 */
async function shrinkPhoto(bytes: Uint8Array): Promise<Uint8Array> {
  let sharp: typeof import("sharp").default;
  try {
    sharp = (await import("sharp")).default;
  } catch {
    if (bytes.length > MAX_PHOTO_BYTES) throw new Error("That picture is too big (max 4 MB)");
    return bytes;
  }
  try {
    const out = await sharp(bytes, { limitInputPixels: 60_000_000 }).rotate().resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
    return new Uint8Array(out);
  } catch {
    throw new Error("Use a JPG, PNG or WebP photo");
  }
}
