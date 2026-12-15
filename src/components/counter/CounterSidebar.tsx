"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { BarChart3, ChefHat, Crown, LayoutDashboard, Lock, LogOut, Maximize, Minimize, QrCode, ShoppingBag, Store, UtensilsCrossed, Wallet } from "lucide-react";
import { RESTAURANT } from "@/lib/restaurant";
import { LogoImage, useShop } from "@/components/ShopLogo";

const NAV: { href: string; label: string; icon: typeof LayoutDashboard }[] = [
  { href: "/counter", label: "Dashboard", icon: LayoutDashboard },
  { href: "/counter/takeaway", label: "Takeaway", icon: ShoppingBag },
  { href: "/counter/tables", label: "Tables & QR", icon: QrCode },
  { href: "/counter/menu", label: "Menu", icon: UtensilsCrossed },
  { href: "/counter/kitchen", label: "Kitchen setup", icon: ChefHat },
  { href: "/counter/reports", label: "Reports", icon: BarChart3 },
  { href: "/counter/settings", label: "Payments & Wi-Fi", icon: Wallet },
  { href: "/counter/subscription", label: "Subscription", icon: Crown },
  { href: "/counter/shop", label: "Shop settings", icon: Store },
];

/**
 * Dark sidebar of the counter (cashier) screens. It stays on screen while the pages change,
 * and the green pill slides to the page you open. The kitchen is its own screen (/kitchen).
 */
export function CounterSidebar({ onSignedOut }: { onSignedOut: () => void }) {
  const path = usePathname();
  const [full, setFull] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [lockedHrefs, setLockedHrefs] = useState<Record<string, boolean>>({});
  const { name, logo, loaded } = useShop();
  const shopName = name || (loaded ? RESTAURANT.name : "Loading…");

  useEffect(() => {
    fetch("/api/counter/subscription")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d?.limits?.features) return;
        if (d.expired) {
          setLockedHrefs({
            "/counter": true,
            "/counter/takeaway": true,
            "/counter/tables": true,
            "/counter/menu": true,
            "/counter/kitchen": true,
            "/counter/reports": true,
            "/counter/settings": true,
            "/counter/shop": true,
          });
          return;
        }
        setLockedHrefs({
          "/counter/takeaway": !d.limits.features.takeaway,
          "/counter/reports": !d.limits.features.reports,
        });
      })
      .catch(() => {});
  }, [path]);

  useEffect(() => {
    const onFs = () => setFull(Boolean(document.fullscreenElement));
    onFs();
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  return (
    <aside className="relative flex w-full shrink-0 flex-row items-center justify-between gap-2 overflow-hidden bg-gradient-to-b from-ink-top to-ink px-3.5 py-3 text-white md:w-[190px] md:flex-col md:items-stretch md:justify-start md:rounded-r-[28px] md:pt-8 md:pb-5 print:hidden">
      <span aria-hidden="true" className="hidden md:block absolute bottom-40 -left-10 size-56 rounded-full bg-white/[.04]" />
      <span aria-hidden="true" className="hidden md:block absolute -top-16 -right-16 size-40 rounded-full bg-leaf-500/10 blur-2xl" />
      <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }} className="flex items-center gap-2 md:mb-10 md:block md:text-center">
        {logo ? (
          <LogoImage logo={logo} className="size-9 shrink-0 rounded-[12px] p-0.5 shadow-[0_6px_14px_rgb(0_0_0/0.25)] md:mx-auto md:mb-3 md:size-[64px] md:rounded-[18px] md:p-1" />
        ) : (
          <svg className="size-8 text-leaf-400 drop-shadow-[0_6px_14px_color-mix(in_srgb,var(--color-leaf-400)_35%,transparent)] md:mx-auto md:mb-2 md:size-[52px]" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
            <path d="M6 34h36" />
            <path d="M10 34a14 14 0 0 1 28 0" />
            <path d="M24 14v-4M21 10h6" />
          </svg>
        )}
        <div>
          <b className="block text-[15px] leading-tight font-extrabold tracking-tight md:text-[19px]">{shopName}</b>
          <small className="hidden text-[11px] font-semibold text-white/55 md:block">Counter</small>
        </div>
      </motion.div>

      <nav className="no-scrollbar flex flex-row gap-1 overflow-x-auto text-[13px] font-semibold md:flex-col md:gap-1.5 md:text-[14px]">
        {NAV.map(({ href, label, icon: Icon }, i) => {
          // a restaurant's own address (/r/<name>/counter/…) is the same page
          const active = path.replace(/^\/r\/[^/]+/, "") === href;
          return (
            <motion.div key={href} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.08 + i * 0.05, duration: 0.4 }}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`group relative flex h-[46px] items-center gap-3.5 rounded-[14px] px-4 ${active ? "font-bold text-white [--color-white:var(--color-on-leaf)]" : "text-white/75 hover:bg-white/[.07] hover:text-white"}`}
              >
                {active && (
                  <motion.span
                    layoutId="counter-nav-pill"
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-[14px] bg-gradient-to-r from-leaf-500 to-leaf-500/60 shadow-[0_8px_20px_rgb(0_0_0/0.18)]"
                  />
                )}
                <Icon className={`relative size-5 transition-transform duration-300 ${active ? "" : "group-hover:scale-110"}`} />
                <span className="relative flex-1">{label}</span>
                {lockedHrefs[href] && <Lock className="relative size-3.5 text-amber-300/80" />}
              </Link>
            </motion.div>
          );
        })}
      </nav>

      <div className="relative hidden rounded-[20px] border border-white/10 bg-white/[.08] p-4 text-center md:mt-auto md:block">
        <span className="mx-auto mb-2 flex w-fit items-center gap-1.5 rounded-full bg-leaf-500/15 px-2.5 py-1 text-[10.5px] font-bold text-leaf-250">
          <i className="size-1.5 animate-pulse-dot rounded-full bg-leaf-400" /> Live
        </span>
        <b className="block text-[13.5px] font-extrabold">Signed in as staff</b>
        <small className="mt-0.5 mb-3 block text-[11px] font-semibold text-white/60">Counter · this device</small>
        <div className="flex justify-center gap-2">
          <button
            type="button"
            title={full ? "Exit full screen" : "Full screen"}
            aria-label={full ? "Exit full screen" : "Full screen"}
            onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}
            className="grid size-9 place-items-center rounded-full bg-white/10 hover:bg-white/20"
          >
            {full ? <Minimize className="size-4" /> : <Maximize className="size-4" />}
          </button>
          <button
            type="button"
            disabled={leaving}
            onClick={async () => {
              setLeaving(true);
              await fetch("/api/staff", { method: "DELETE" });
              onSignedOut();
            }}
            className="flex h-9 items-center gap-1.5 rounded-full bg-leaf-500 px-3 text-[11.5px] font-bold whitespace-nowrap hover:bg-leaf-600 hover:shadow-[0_6px_16px_color-mix(in_srgb,var(--color-leaf-500)_40%,transparent)] disabled:opacity-60"
          >
            <LogOut className="size-3.5" /> {leaving ? "Signing out…" : "Sign out"}
          </button>
        </div>
      </div>
    </aside>
  );
}
