import { NextResponse, type NextRequest } from "next/server";

const TENANT_PATH = /^\/r\/([a-z0-9-]{2,40})(\/.*)?$/i;

/**
 * Path-based multi-tenant routing:
 *  - `/r/<slug>/table/5`, `/r/<slug>/counter`, `/r/<slug>/kitchen`, `/r/<slug>/t/<qr>`
 *    internally rewrite to `/table/5`, `/counter`, `/kitchen`, `/t/<qr>` with `x-tenant-slug`
 *    and set the `abc_tenant` cookie so API calls from the page hit that tenant's Neon DB.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const hit = pathname.match(TENANT_PATH);

  // the bare website and the desktop app's /setup: a device that already belongs to a restaurant
  // goes to its sign-in, a new one to registration (guests never come here — they use their table's QR link)
  if (pathname === "/" || pathname === "/setup") {
    const slug = request.cookies.get("abc_tenant")?.value;
    return NextResponse.redirect(new URL(slug ? "/login" : "/register", request.url));
  }

  if (hit) {
    const slug = hit[1].toLowerCase();
    const rest = hit[2] || "/";
    const reqHeaders = new Headers(request.headers);
    reqHeaders.set("x-tenant-slug", slug);

    const res = NextResponse.rewrite(new URL(`${rest}${search}`, request.url), {
      request: { headers: reqHeaders },
    });
    res.cookies.set("abc_tenant", slug, { path: "/", sameSite: "lax", maxAge: 365 * 86400 });
    return res;
  }

  if (
    pathname.startsWith("/api/") &&
    !pathname.startsWith("/api/tenants/") &&
    !pathname.startsWith("/api/admin/") &&
    !pathname.startsWith("/api/webhooks/") &&
    pathname !== "/api/plans"
  ) {
    const reqHeaders = new Headers(request.headers);
    if (!reqHeaders.has("x-tenant-slug")) {
      const ref = request.headers.get("referer");
      let refSlug: string | undefined;
      if (ref) {
        try {
          const refHit = new URL(ref).pathname.match(TENANT_PATH);
          if (refHit) refSlug = refHit[1].toLowerCase();
        } catch {
          /* ignore malformed referer */
        }
      }
      const slug = refSlug || request.cookies.get("abc_tenant")?.value?.toLowerCase();
      if (slug && /^[a-z0-9-]{2,40}$/.test(slug)) {
        reqHeaders.set("x-tenant-slug", slug);
        return NextResponse.next({ request: { headers: reqHeaders } });
      }
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/r/:slug*", "/api/:path*", "/setup"],
};
