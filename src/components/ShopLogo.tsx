"use client";

import { createContext, useContext, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { motion } from "motion/react";
import { UtensilsCrossed } from "lucide-react";

/** Fired (on window) when the shop's name or logo changes, so open screens update at once. */
export const SHOP_UPDATED = "atriowings:shop-updated";
const KEY = "atriowings:shop-mark";

export type ShopMarkInfo = { slug: string | null; name: string; logo: string | null };

export interface ActiveShop {
  slug: string | null;
  name: string;
  logo: string | null;
  loaded: boolean;
}

const ShopCtx = createContext<ActiveShop>({ slug: null, name: "", logo: null, loaded: false });
export const ShopProvider = ShopCtx.Provider;
export const useShop = () => useContext(ShopCtx);

/** Maps any tenant route (/counter/..., /kitchen, /table/...) to a clean page label. */
export function pageLabelOf(pathname: string): string {
  const p = pathname.replace(/^\/r\/[^/]+/, "") || "/";
  if (p === "/counter") return "Dashboard";
  if (p === "/counter/takeaway") return "Takeaway";
  if (p === "/counter/tables") return "Tables";
  if (p === "/counter/menu") return "Menu";
  if (p === "/counter/kitchen") return "Kitchen setup";
  if (p === "/counter/reports") return "Reports";
  if (p === "/counter/settings") return "Settings";
  if (p === "/counter/shop") return "Shop settings";
  if (p === "/kitchen") return "Kitchen";
  if (/^\/table\/\d+\/orders$/.test(p)) return "Orders";
  if (/^\/table\/\d+\/bill$/.test(p)) return "Bill";
  if (/^\/table\/\d+\/play$/.test(p)) return "Games";
  if (/^\/table\/\d+$/.test(p)) return "Menu";
  return "Atriowings";
}

function setDocumentFavicon(href: string) {
  if (typeof document === "undefined") return;
  let link = document.querySelector<HTMLLinkElement>('link[rel="icon"][data-shop-favicon="1"]');
  if (!link) {
    for (const old of document.querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="shortcut icon"]')) {
      if (!old.dataset.defaultHref) old.dataset.defaultHref = old.href;
      old.href = href;
    }
    if (!document.querySelector('link[rel="icon"]')) {
      link = document.createElement("link");
      link.rel = "icon";
      link.dataset.shopFavicon = "1";
      link.href = href;
      document.head.appendChild(link);
    }
    return;
  }
  link.href = href;
}

/**
 * Sets the browser tab favicon to a rounded-edge version of the active restaurant's uploaded logo,
 * or restores the default rounded software icon (used on /admin, /login, /register, or when no logo is set).
 */
export function applyFavicon(logo?: string | null) {
  if (typeof document === "undefined") return;
  if (!logo) {
    const existing = document.querySelector<HTMLLinkElement>('link[rel="icon"][data-default-href]');
    const fallback = existing?.dataset.defaultHref || "/icon.png";
    setDocumentFavicon(fallback);
    return;
  }
  const img = new window.Image();
  if (!logo.startsWith("data:")) img.crossOrigin = "anonymous";
  img.onload = () => {
    try {
      const size = 64;
      const r = 14;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.beginPath();
      ctx.roundRect(0, 0, size, size, r);
      ctx.clip();
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, size, size);
      const pad = 2;
      const box = size - pad * 2;
      const scale = Math.min(box / img.width, box / img.height);
      const w = img.width * scale;
      const h = img.height * scale;
      ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
      setDocumentFavicon(canvas.toDataURL("image/png"));
    } catch {
      setDocumentFavicon(logo);
    }
  };
  img.onerror = () => setDocumentFavicon(logo);
  img.src = logo;
}

/** The restaurant's address on this page (/r/<slug>/…), if it has one. */
const pageSlug = () => window.location.pathname.match(/^\/r\/([^/]+)/)?.[1] ?? null;

/**
 * Remembers this device's restaurant name and logo, so the next loading screen can show the logo
 * before the server answers — and tells open screens about the change.
 */
export function rememberShopMark(mark: Partial<ShopMarkInfo> | null) {
  try {
    if (!mark) localStorage.removeItem(KEY);
    else {
      const old = readMark(localStorage.getItem(KEY));
      const next = { slug: mark.slug ?? old?.slug ?? null, name: mark.name ?? old?.name ?? "", logo: mark.logo === undefined ? (old?.logo ?? null) : mark.logo };
      localStorage.setItem(KEY, JSON.stringify(next));
    }
  } catch {
    // private mode / full storage: the screens still update below
  }
  window.dispatchEvent(new CustomEvent(SHOP_UPDATED, { detail: mark }));
}

function readMark(raw: string | null): ShopMarkInfo | null {
  if (!raw) return null;
  try {
    const m = JSON.parse(raw) as ShopMarkInfo;
    return typeof m === "object" && m ? m : null;
  } catch {
    return null;
  }
}

const subscribe = (cb: () => void) => {
  window.addEventListener(SHOP_UPDATED, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(SHOP_UPDATED, cb);
    window.removeEventListener("storage", cb);
  };
};
const snapshot = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

/** The remembered name + logo of this device's restaurant (null on the server, for the demo store, or for another restaurant's page). */
export function useRememberedShopMark(): ShopMarkInfo | null {
  const raw = useSyncExternalStore(subscribe, snapshot, () => null);
  return useMemo(() => {
    const m = readMark(raw);
    if (!m) return null;
    const slug = pageSlug();
    return slug && m.slug && slug !== m.slug ? null : m;
  }, [raw]);
}

/** The shop's logo inside a round/rounded frame. */
export function LogoImage({ logo, className = "" }: { logo: string; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a data: URL the shop uploaded
    <img src={logo} alt="" className={`bg-white object-contain ${className}`} />
  );
}

/** The full-screen loading animation of the counter and kitchen: the shop's logo (once this device knows it) in a spinning ring. */
export function ShopLoading() {
  const mark = useRememberedShopMark();
  return (
  <div role="status" aria-label="Loading" className="grid h-dvh place-items-center bg-backdrop">
    <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.4 }} className="flex flex-col items-center gap-4">
      <span className="relative grid size-20 place-items-center rounded-full bg-white text-leaf-600 shadow-lift">
        <span aria-hidden="true" className="absolute inset-0 animate-spin rounded-full border-[3px] border-leaf-100 border-t-leaf-500" />
        {mark?.logo ? (
          <LogoImage logo={mark.logo} className="size-[58px] animate-[pop-in_.6s_backwards] rounded-full p-1" />
        ) : (
          <svg className="size-9 animate-[pop-in_.6s_backwards]" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
            <path d="M6 34h36" />
            <path d="M10 34a14 14 0 0 1 28 0" />
            <path d="M24 14v-4M21 10h6" />
          </svg>
        )}
      </span>
      <span className="flex gap-1.5" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <i key={i} className="size-2 animate-bounce rounded-full bg-leaf-500" style={{ animationDelay: `${i * 0.15}s` }} />
        ))}
      </span>
    </motion.div>
  </div>
  );
}

/* ---------- guest phone pages ---------- */

const LogoContext = createContext<string | null>(null);

/** Gives the guest pages of a table the restaurant's logo. */
export function ShopLogoProvider({ logo, children }: { logo: string | null; children: ReactNode }) {
  return <LogoContext.Provider value={logo}>{children}</LogoContext.Provider>;
}

/** The round badge at the top left of the guest phone screens: the shop's logo, or the cutlery icon. */
export function GuestShopBadge() {
  const logo = useContext(LogoContext);
  return (
    <div className="grid size-11 place-items-center overflow-hidden rounded-full bg-white text-leaf-600 shadow-soft">
      {logo ? <LogoImage logo={logo} className="size-full p-1" /> : <UtensilsCrossed className="size-5" strokeWidth={2.2} />}
    </div>
  );
}
