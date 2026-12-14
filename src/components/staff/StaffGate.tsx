"use client";

import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { motion, useAnimationControls } from "motion/react";
import { Loader2 } from "lucide-react";
import { fetchStaff, type StaffInfo } from "@/components/onboard/kit";
import { LoginScreen } from "@/components/onboard/LoginScreen";
import { PlansScreen, TrialPill } from "@/components/onboard/PlansScreen";
import { applyThemeColor } from "@/lib/theme-color";
import { SHOP_UPDATED, ShopLoading, ShopProvider, applyFavicon, pageLabelOf, rememberShopMark, type ShopMarkInfo } from "@/components/ShopLogo";

/**
 * Shows `children(onSignedOut)` once this device is signed in, otherwise the sign-in screen.
 * Registered restaurants sign in with email + password (and see the plans screen once the free
 * trial ends); the demo store keeps the staff PIN pad. Used by the kitchen and the counter screens.
 */
export function StaffGate({
  area = "counter",
  title,
  icon,
  children,
}: {
  /** which screen this guards: restaurants with a password login sign in to each one separately */
  area?: "counter" | "kitchen";
  title: string;
  icon: ReactNode;
  children: (onSignedOut: () => void) => ReactNode;
}) {
  const pathname = usePathname();
  const [info, setInfo] = useState<StaffInfo | null>(null);
  const [plans, setPlans] = useState(false);
  const [liveEdit, setLiveEdit] = useState<{ slug: string | null; name?: string; logo?: string | null } | null>(null);

  const load = useCallback(
    () =>
      fetchStaff()
        .then(setInfo)
        .catch(() => setInfo((i) => i ?? { staff: false, mode: "pin", tenant: null })),
    [],
  );

  useEffect(() => {
    let alive = true;
    fetchStaff()
      .then((d) => alive && setInfo(d))
      .catch(() => alive && setInfo({ staff: false, mode: "pin", tenant: null }));
    // the trial can end while the screen is open: look again every 15 minutes
    const timer = setInterval(() => alive && void load(), 15 * 60_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [load]);

  const signedOut = useCallback(
    () => setInfo((i) => (i ? (area === "kitchen" && i.mode === "password" ? { ...i, kitchen: false } : { ...i, staff: false, kitchen: false }) : i)),
    [area],
  );
  const signOut = useCallback(() => {
    rememberShopMark(null);
    void fetch(area === "kitchen" ? "/api/staff?area=kitchen" : "/api/staff", { method: "DELETE" }).finally(() => {
      setPlans(false);
      setLiveEdit(null);
      signedOut();
    });
  }, [area, signedOut]);

  // the owner's login opens the counter; the Kitchen PIN opens the kitchen (one staff PIN opens both)
  const staff = info === null ? null : area === "kitchen" && info.mode === "password" ? Boolean(info.kitchen) : info.staff;

  useEffect(() => {
    const onShopUpdated = (e: Event) => {
      const m = (e as CustomEvent<Partial<ShopMarkInfo> | null>).detail;
      if (!m) {
        setLiveEdit(null);
        return;
      }
      setLiveEdit((prev) => ({
        slug: m.slug ?? prev?.slug ?? info?.tenant?.slug ?? null,
        name: m.name ?? prev?.name,
        logo: m.logo !== undefined ? m.logo : prev?.logo,
      }));
    };
    window.addEventListener(SHOP_UPDATED, onShopUpdated);
    return () => window.removeEventListener(SHOP_UPDATED, onShopUpdated);
  }, [info?.tenant?.slug]);

  const tenant = info?.tenant ?? null;
  const activeName = (liveEdit && liveEdit.slug === (tenant?.slug ?? null) ? liveEdit.name : undefined) ?? tenant?.name ?? "";
  const activeLogo = (liveEdit && liveEdit.slug === (tenant?.slug ?? null) && liveEdit.logo !== undefined ? liveEdit.logo : undefined) ?? tenant?.logo ?? null;

  useEffect(() => {
    // every restaurant uses its own colour; the demo store (no tenant) uses the default green —
    // so a tab that switches between restaurants never keeps the previous one's colour
    if (!info) return;
    applyThemeColor(info.tenant?.themeColor ?? null, info.tenant?.darkColor ?? null);
    applyFavicon(staff ? activeLogo : null);
    if (tenant) {
      rememberShopMark({ slug: tenant.slug, name: activeName || tenant.name, logo: activeLogo });
    }
  }, [info, tenant, activeName, activeLogo, staff]);

  useEffect(() => {
    if (!info) return;
    const label = pageLabelOf(pathname);
    document.title = activeName ? `${activeName} | ${label}` : `${label} | Atriowings`;
  }, [info, pathname, activeName]);

  if (staff === null) {
    return (
      <ShopLoading />
    );
  }
  const shopCtx = { slug: tenant?.slug ?? null, name: activeName, logo: activeLogo, loaded: info !== null };
  if (info!.mode === "password") {
    if (!staff)
      return (
        <LoginScreen
          inGate
          area={area}
          tenant={tenant}
          notice={
            info!.error ??
            (area === "kitchen" && tenant && !tenant.kitchenPinSet ? "No Kitchen PIN yet — the owner makes one on the counter: Kitchen setup → Kitchen login." : null)
          }
          onSignedIn={({ slug, view }) => {
            // signed in to the other screen, or to a different restaurant than this page: open that one
            // (a full page load, so the new restaurant's cookie and data are picked up)
            if (view !== area || (tenant && slug !== tenant.slug)) window.location.replace(`/r/${slug}/${view}`);
            else void load();
          }}
        />
      );
    if (tenant?.locked) return <PlansScreen tenant={tenant} onPaid={() => void load()} onSignOut={signOut} />;
    return (
      <ShopProvider value={shopCtx}>
        {children(signedOut)}
        {tenant && <TrialPill tenant={tenant} onChoose={() => setPlans(true)} />}
        {tenant && plans && (
          <PlansScreen
            tenant={tenant}
            onClose={() => setPlans(false)}
            onPaid={() => {
              setPlans(false);
              void load();
            }}
            onSignOut={signOut}
          />
        )}
      </ShopProvider>
    );
  }
  return staff ? <ShopProvider value={shopCtx}>{children(signedOut)}</ShopProvider> : <PinScreen title={title} icon={icon} onDone={() => void load()} />;
}

const key = "rise h-14 rounded-2xl bg-surface text-[20px] font-extrabold hover:-translate-y-0.5 hover:bg-leaf-50 hover:shadow-soft";

function PinScreen({ title, icon, onDone }: { title: string; icon: ReactNode; onDone: () => void }) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const shake = useAnimationControls();

  const submit = async (value: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/staff", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pin: value }) });
      if (!res.ok) throw new Error("Wrong PIN — try again");
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't sign in");
      setPin("");
      void shake.start({ x: [0, -12, 10, -8, 6, 0], transition: { duration: 0.45 } });
    } finally {
      setBusy(false);
    }
  };

  const press = (d: string) => {
    if (!busy) setPin((p) => (p + d).slice(0, 6));
  };

  return (
    <div className="grid h-dvh place-items-center bg-backdrop p-6">
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-[380px] rounded-[32px] bg-white p-7 text-center shadow-lift"
      >
        <motion.div
          initial={{ scale: 0.6, rotate: -12, opacity: 0 }}
          animate={{ scale: 1, rotate: 0, opacity: 1 }}
          transition={{ type: "spring", stiffness: 320, damping: 18, delay: 0.1 }}
          className="relative mx-auto grid size-16 place-items-center rounded-full bg-leaf-100 text-leaf-600"
        >
          <span aria-hidden="true" className="absolute inset-0 animate-ring rounded-full" />
          {icon}
        </motion.div>
        <h1 className="rise mt-4 text-[22px] font-extrabold tracking-tight" style={{ "--i": 2 } as CSSProperties}>{title}</h1>
        <p className="rise mt-1 text-[13px] text-muted" style={{ "--i": 3 } as CSSProperties}>Enter the staff PIN</p>
        <motion.form
          animate={shake}
          onSubmit={(e) => {
            e.preventDefault();
            if (pin.length >= 4) void submit(pin);
          }}
        >
          <input
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
            inputMode="numeric"
            type="password"
            autoFocus
            aria-label="Staff PIN"
            className={`mt-5 h-14 w-full rounded-2xl bg-surface text-center text-[26px] font-extrabold tracking-[0.5em] outline-none focus:bg-white focus:ring-2 ${error ? "ring-2 ring-nonveg/40" : "focus:ring-leaf-500/50"}`}
          />
          <div className="mt-4 grid grid-cols-3 gap-2.5">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d, i) => (
              <button key={d} type="button" onClick={() => press(d)} style={{ "--i": i + 4 } as CSSProperties} className={key}>
                {d}
              </button>
            ))}
            <button type="button" onClick={() => setPin((p) => p.slice(0, -1))} style={{ "--i": 13 } as CSSProperties} className={`${key} text-[14px]! font-bold!`}>
              Delete
            </button>
            <button type="button" onClick={() => press("0")} style={{ "--i": 14 } as CSSProperties} className={key}>
              0
            </button>
            <button
              type="submit"
              disabled={pin.length < 4 || busy}
              style={{ "--i": 15 } as CSSProperties}
              className="rise h-14 rounded-2xl bg-ink text-[15px] font-bold text-white hover:bg-ink-soft hover:shadow-nav disabled:opacity-40"
            >
              {busy ? <Loader2 className="mx-auto size-5 animate-spin" /> : "Open"}
            </button>
          </div>
        </motion.form>
        {error && <p className="mt-3 animate-[pop-in_.35s_backwards] text-[13px] font-bold text-nonveg">{error}</p>}
      </motion.div>
    </div>
  );
}
