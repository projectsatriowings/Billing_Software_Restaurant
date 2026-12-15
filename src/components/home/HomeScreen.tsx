"use client";

import { GuestShopBadge } from "@/components/ShopLogo";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, BellRing, Search, ShoppingBag, X } from "lucide-react";
import { BottomNav } from "@/components/BottomNav";
import { HERO_PATH, VIEW_H, VIEW_W, pctY } from "@/components/orders/geometry";
import type { TableView } from "@/lib/api-types";
import { indexMenu, type MenuView } from "@/lib/menu";
import { GST_RATE, formatINR } from "@/lib/order";
import { countOf, useTable } from "@/lib/table-store";
import { useLive } from "@/lib/use-live";
import { CartSheet, type AlreadyOrdered } from "./CartSheet";
import { CategoryArc } from "./CategoryArc";
import { DishCard } from "./DishCard";
import { useTableHref } from "@/components/TableLinks";

export function HomeScreen({ table, initialMenu, shopName = "Restaurant" }: { table: number; initialMenu: MenuView; shopName?: string }) {
  const tableHref = useTableHref();
  const router = useRouter();
  const store = useTable(table);
  const [selected, setSelected] = useState(0);
  const [vegOnly, setVegOnly] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [cartOpen, setCartOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  // the bell on the menu page: tells the counter this table needs a waiter (same call as the Orders page)
  const callWaiter = async () => {
    try {
      const res = await fetch(`/api/tables/${table}/requests`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind: "waiter" }),
      });
      if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "Couldn't call the waiter. Please try again");
      setToast(`A waiter is on the way to Table ${table}`);
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Couldn't call the waiter. Please try again");
    }
  };
  const [note, setNote] = useState("");
  // the guest's name on their orders (same one the Play page keeps), so friends at the table see who ordered what
  const savedName = useSyncExternalStore(subscribeName, () => localStorage.getItem(NAME_KEY) ?? "", () => "");
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const name = nameDraft ?? savedName;
  // what this table has already ordered (from every phone), to flag the same dish ordered twice
  const [ordered, setOrdered] = useState<AlreadyOrdered>({});
  const refreshOrdered = useCallback(async () => {
    try {
      const res = await fetch(`/api/tables/${table}`, { cache: "no-store" });
      if (res.ok) setOrdered(alreadyOrdered((await res.json()) as TableView));
    } catch {
      /* offline for a moment: keep what we had */
    }
  }, [table]);
  const openCart = () => {
    setCartOpen(true);
    void refreshOrdered();
  };
  const searchInput = useRef<HTMLInputElement>(null);
  // the live menu: edits from the counter and dishes the kitchen switched off (checked every 15 s)
  const live = useLive<MenuView>("/api/menu", 15_000);
  // let the counter know a guest is at this table while the menu is open (every 30 s)
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    const ping = () => void refreshOrdered();
    const start = () => {
      ping();
      clearInterval(timer);
      timer = setInterval(ping, 30_000);
    };
    const onVisibility = () => (document.hidden ? clearInterval(timer) : start());
    start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [refreshOrdered]);
  const menu = live.data ?? initialMenu;
  const categories = menu.categories;
  const lookup = useMemo(() => indexMenu(categories), [categories]);
  const soldOut = useMemo(() => new Set(menu.soldOut), [menu.soldOut]);

  const category = categories[Math.min(selected, categories.length - 1)] ?? null;
  const q = query.trim().toLowerCase();
  const dishes = useMemo(() => {
    const base = q
      ? [...lookup.values()].filter((i) => `${i.name} ${i.note}`.toLowerCase().includes(q))
      : (category?.items ?? []).map((i) => ({ ...i, tint: category!.tint }));
    return vegOnly ? base.filter((i) => i.isVeg) : base;
  }, [q, category, vegOnly, lookup]);

  // dishes taken off the menu drop out of the cart
  const cart = useMemo(() => Object.fromEntries(Object.entries(store.cart).filter(([id]) => lookup.has(id))), [store.cart, lookup]);
  const cartCount = countOf(cart);
  const cartTotal = Object.entries(cart).reduce((s, [id, n]) => s + (lookup.get(id)?.price ?? 0) * n, 0);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (searchOpen) searchInput.current?.focus();
  }, [searchOpen]);

  const [placing, setPlacing] = useState(false);
  const placeOrder = async () => {
    if (placing || cartCount === 0) return;
    setPlacing(true);
    try {
      const res = await fetch(`/api/tables/${table}/orders`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ lines: cart, note, by: name.trim() || undefined }),
      });
      if (name.trim() && name.trim() !== savedName) {
        localStorage.setItem(NAME_KEY, name.trim());
        window.dispatchEvent(new Event("abc-player"));
      }
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "Couldn't place the order");
      store.clearCart();
      setNote("");
      setCartOpen(false);
      router.push(tableHref(`/table/${table}/orders`));
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Couldn't place the order");
    } finally {
      setPlacing(false);
    }
  };

  return (
    <div className="min-h-dvh bg-backdrop">
      <main className="relative mx-auto min-h-dvh w-full max-w-[440px] overflow-hidden bg-page pb-44 sm:shadow-[0_0_80px_rgba(20,20,20,0.08)]">
        {/* ---------- curved hero with the category arc ---------- */}
        <header className="relative isolate w-full" style={{ aspectRatio: `${VIEW_W} / ${VIEW_H}` }}>
          <svg className="absolute inset-0 h-full w-full" viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} aria-hidden="true">
            <defs>
              <linearGradient id="homeHeroG" x1="0" y1="0" x2="0.35" y2="1">
                <stop offset="0" style={{ stopColor: "var(--color-hero-top)" }} />
                <stop offset="1" style={{ stopColor: "var(--color-hero-bottom)" }} />
              </linearGradient>
              <clipPath id="homeHeroClip">
                <path d={HERO_PATH} />
              </clipPath>
            </defs>
            <g clipPath="url(#homeHeroClip)">
              <path d={HERO_PATH} fill="url(#homeHeroG)" />
              <g fill="none" stroke="#fff" strokeWidth="1.6" opacity=".55">
                <path d="M-30 150 C 40 90, 110 210, 190 150 S 330 70, 420 130" />
              </g>
              <circle cx="352" cy="36" r="120" fill="#fff" opacity=".22" />
            </g>
          </svg>

          {categories.length > 0 && <CategoryArc
            categories={categories}
            selected={Math.min(selected, categories.length - 1)}
            onSelect={(i) => {
              setSelected(i);
              setQuery("");
            }}
          />}

          {/* top bar */}
          <div className="pointer-events-none absolute inset-x-4 top-4 grid grid-cols-[1fr_auto_1fr] items-center gap-2 min-[380px]:inset-x-5">
            <GuestShopBadge />
            <div className="text-center whitespace-nowrap">
              <h1 className="text-[17px] leading-tight font-extrabold tracking-tight">{shopName}</h1>
              <p className="text-[11.5px] font-medium text-ink-text/55">Table {table} · Dine-in</p>
            </div>
            <div className="pointer-events-auto flex justify-self-end gap-2">
              <RoundButton label="Search the menu" onClick={() => setSearchOpen((o) => !o)}>
                {searchOpen ? <X className="size-[18px]" strokeWidth={2.2} /> : <Search className="size-[18px]" strokeWidth={2.2} />}
              </RoundButton>
              <RoundButton label={`Cart, ${cartCount} items`} onClick={openCart}>
                <ShoppingBag className="size-[18px]" strokeWidth={2.2} />
                <AnimatePresence>
                  {cartCount > 0 && (
                    <motion.span
                      key={cartCount}
                      initial={{ scale: 0.4 }}
                      animate={{ scale: 1 }}
                      exit={{ scale: 0 }}
                      className="absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full border-2 border-white bg-ink px-1 text-[10px] font-bold text-white"
                    >
                      {cartCount}
                    </motion.span>
                  )}
                </AnimatePresence>
              </RoundButton>
            </div>
          </div>

          {/* greeting */}
          <div className="pointer-events-none absolute inset-x-0 text-center" style={{ top: pctY(82) }}>
            <p className="text-[20px] leading-tight font-extrabold tracking-tight">What are you craving?</p>
            <p className="mt-1 text-[11.5px] font-medium text-ink-text/50">Swipe the curve to explore ↺ ↻</p>
          </div>
        </header>

        {/* ---------- search ---------- */}
        <AnimatePresence initial={false}>
          {searchOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden px-4"
            >
              <label className="mt-2 flex h-12 items-center gap-2.5 rounded-full bg-surface px-4">
                <Search className="size-[18px] text-muted" />
                <input
                  ref={searchInput}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search dishes, e.g. biryani"
                  className="h-full flex-1 bg-transparent text-[14px] outline-none placeholder:text-muted"
                />
                {query && (
                  <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="grid size-7 place-items-center rounded-full bg-white">
                    <X className="size-3.5" />
                  </button>
                )}
              </label>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ---------- dishes ---------- */}
        <section id="menu" className="scroll-mt-4 px-4 pt-3">
          <div className="mb-3 flex items-end justify-between gap-3">
            <div className="min-w-0">
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.h2
                  key={q ? "search" : (category?.id ?? "none")}
                  initial={{ y: 10, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: -10, opacity: 0 }}
                  className="truncate text-[22px] font-extrabold tracking-tight"
                >
                  {q ? `Results for “${query.trim()}”` : (category?.name ?? "Menu")}
                </motion.h2>
              </AnimatePresence>
              <p className="text-[12px] font-medium text-muted">
                {dishes.length} {dishes.length === 1 ? "dish" : "dishes"}
                {vegOnly ? " · veg only" : " · freshly made"}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={vegOnly}
              onClick={() => setVegOnly((v) => !v)}
              className="flex shrink-0 items-center gap-2 rounded-full bg-surface py-1.5 pr-1.5 pl-3 text-[12px] font-bold text-veg"
            >
              Veg
              <span className={`relative h-[18px] w-8 rounded-full transition-colors ${vegOnly ? "bg-veg" : "bg-scrim/15"}`}>
                <span className={`absolute top-0.5 size-3.5 rounded-full bg-white shadow transition-[left] ${vegOnly ? "left-4" : "left-0.5"}`} />
              </span>
            </button>
          </div>

          <ul className="grid grid-cols-2 gap-3">
            <AnimatePresence mode="popLayout" initial={false}>
              {dishes.map((d, i) => (
                <DishCard
                  key={d.id}
                  item={d}
                  tint={d.tint}
                  qty={store.cart[d.id] ?? 0}
                  soldOut={soldOut.has(d.id)}
                  onAdd={() => store.add(d.id)}
                  onRemove={() => store.remove(d.id)}
                  priority={i < 2}
                />
              ))}
            </AnimatePresence>
          </ul>
          {dishes.length === 0 && (
            <p className="rounded-[26px] bg-surface py-10 text-center text-[13px] text-muted">
              {categories.length === 0 ? "The menu is being updated — ask a waiter." : "No dishes match — try another word."}
            </p>
          )}
        </section>
      </main>

      {/* ---------- cart bar ---------- */}
      <AnimatePresence>
        {cartCount > 0 && !cartOpen && (
          <motion.div
            initial={{ y: 30, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 30, opacity: 0 }}
            className="fixed inset-x-0 bottom-[calc(max(1.25rem,env(safe-area-inset-bottom))+72px)] z-30 mx-auto flex max-w-[440px] justify-center px-4"
          >
            <button
              type="button"
              onClick={openCart}
              className="flex h-14 w-full items-center gap-3 rounded-full bg-leaf-500 pr-2 pl-2 text-white shadow-lift"
            >
              <span className="grid size-10 place-items-center rounded-full bg-white text-[14px] font-extrabold text-leaf-600">{cartCount}</span>
              <span className="flex-1 text-left">
                <span className="block text-[14px] font-bold">View cart</span>
                <span className="block text-[11.5px] font-medium text-white/85">
                  {formatINR(cartTotal * (1 + GST_RATE), { whole: true })} incl. GST
                </span>
              </span>
              <span className="grid size-10 place-items-center rounded-full bg-white/20">
                <ArrowRight className="size-5" />
              </span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ---------- toast ---------- */}
      <div className="pointer-events-none fixed inset-x-0 top-4 z-40 mx-auto flex max-w-[440px] justify-center px-6" aria-live="polite">
        <AnimatePresence>
          {toast && (
            <motion.div
              initial={{ y: -20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -10, opacity: 0 }}
              className="flex items-center gap-2.5 rounded-full bg-ink py-2 pr-5 pl-2 text-[13px] font-semibold text-white shadow-nav"
            >
              <span className="grid size-8 place-items-center rounded-full bg-white text-ink-text">
                <BellRing className="size-4" />
              </span>
              {toast}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <CartSheet
        open={cartOpen}
        table={table}
        cart={cart}
        lookup={lookup}
        onClose={() => setCartOpen(false)}
        onAdd={store.add}
        onRemove={store.remove}
        onPlace={() => void placeOrder()}
        note={note}
        onNote={setNote}
        name={name}
        onName={setNameDraft}
        ordered={ordered}
        soldOut={soldOut}
        placing={placing}
      />
      <BottomNav table={table} active="home" onCallWaiter={callWaiter} />
    </div>
  );
}

const NAME_KEY = "abc-player-name";

function subscribeName(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener("abc-player", cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener("abc-player", cb);
  };
}

/** Dishes already on this table's open bill: how many, and who ordered them. */
function alreadyOrdered(view: TableView): AlreadyOrdered {
  if (view.paidAt) return {};
  const out: AlreadyOrdered = {};
  for (const r of view.rounds)
    for (const it of r.items) {
      const o = (out[it.menuId] ??= { qty: 0, names: [] });
      o.qty += it.qty;
      const who = r.by?.trim();
      if (who && !o.names.includes(who)) o.names.push(who);
    }
  return out;
}

function RoundButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="relative grid size-11 place-items-center rounded-full bg-white text-ink-text shadow-soft transition active:scale-95"
    >
      {children}
    </button>
  );
}
