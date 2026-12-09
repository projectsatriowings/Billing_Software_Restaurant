"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Bell, ChefHat, LogOut, Maximize, Minimize, Search, Volume2, VolumeX } from "lucide-react";
import type { KitchenTicket, KitchenView } from "@/lib/api-types";
import { createOrder } from "@/lib/order";
import type { StationId } from "@/lib/stations";
import { chime } from "@/lib/chime";
import { useLive, useServerNow } from "@/lib/use-live";
import { Ticket } from "./Ticket";

const MIN = 60_000;
/** each tablet remembers its kitchen section (the chaat counter's tablet opens on the chaat counter) */
const STATION_KEY = "abc-kitchen-station";
const clockFmt = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit" });
const dayFmt = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short" });

export function KitchenScreen({ onSignedOut }: { onSignedOut: () => void }) {
  const live = useLive<KitchenView>("/api/kitchen", 2000);
  const now = useServerNow(live.offset);
  const k = live.data;
  const [picked, setPicked] = useState<StationId | "all">(() => (typeof window === "undefined" ? "all" : localStorage.getItem(STATION_KEY) || "all"));
  // a section that was removed on Kitchen setup falls back to all sections
  const station: StationId | "all" = picked !== "all" && k && !k.stations.some((s) => s.id === picked) ? "all" : picked;
  const setStation = (id: StationId | "all") => {
    setPicked(id);
    try {
      localStorage.setItem(STATION_KEY, id);
    } catch {
      // private mode: it just won't be remembered
    }
  };
  const [busy, setBusy] = useState(false);
  const [sound, setSound] = useState(true);
  const [full, setFull] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [stockQuery, setStockQuery] = useState("");
  const [freshIds, setFreshIds] = useState<Set<string>>(new Set());
  const [mobileTab, setMobileTab] = useState<"new" | "cooking" | "ready" | "side">("new");
  const seen = useRef<Set<string> | null>(null);
  const alertedLate = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (live.error === "Staff only") onSignedOut();
  }, [live.error, onSignedOut]);

  // detect brand-new orders for this section → chime + toast + highlight for 60 s
  useEffect(() => {
    if (!k) return;
    const ids = new Set(k.tickets.map((t) => t.id));
    if (seen.current) {
      const added = k.tickets.filter(
        (t) => !seen.current!.has(t.id) && (station === "all" || t.station === station) && (t.status === "new" || (!t.cook && t.status === "ready")),
      );
      if (added.length) {
        const t = added[0];
        const qty = t.items.reduce((n, i) => n + i.qty, 0);
        setToast(`New order — ${t.takeaway !== null ? `Takeaway #${t.takeaway}` : `Table ${t.table}`} · ${t.stationName} · ${qty} ${qty === 1 ? "item" : "items"}`);
        setFreshIds((s) => new Set([...s, ...added.flatMap((a) => [a.id, a.roundId])]));
        if (sound) chime();
        setTimeout(() => setFreshIds((s) => new Set([...s].filter((id) => !added.some((a) => a.id === id || a.roundId === id)))), 60_000);
      }
    }
    seen.current = ids;
  }, [k, sound, station]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const onFs = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  // In "All stations", one order round is shown as one combined ticket; on a specific station tab, only that station's part.
  const act = useCallback(
    async (action: string, t: KitchenTicket, itemId?: string) => {
      setBusy(true);
      try {
        await live.post("/api/kitchen", {
          action,
          roundId: t.roundId,
          station: station === "all" ? undefined : t.station,
          itemId,
        });
      } catch (e) {
        setToast(e instanceof Error ? e.message : "Something went wrong");
      } finally {
        setBusy(false);
      }
    },
    [live, station],
  );

  const setAvailable = async (menuId: string, available: boolean) => {
    try {
      await live.post("/api/kitchen/availability", { menuId, available });
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Couldn't update the menu");
    }
  };

  const tickets = useMemo(() => k?.tickets ?? [], [k]);
  const visible = useMemo(() => {
    const byRound = new Map<string, KitchenTicket[]>();
    for (const t of tickets) {
      const list = byRound.get(t.roundId) ?? [];
      list.push(t);
      byRound.set(t.roundId, list);
    }
    return [...byRound.values()].flatMap((parts): KitchenTicket[] => {
      const allItems = parts.flatMap((p) => p.items);
      if (station !== "all") {
        const mine = parts.find((p) => p.station === station);
        if (!mine) return [];
        // Show all dishes of the order for context, but drive status/timer/actions from this station's part
        return [{ ...mine, id: mine.roundId, items: allItems }];
      }
      if (parts.length === 1) return parts;
      const first = parts[0];
      const accepted = parts.flatMap((p) => (p.acceptedAt ? [p.acceptedAt] : []));
      const ready = parts.every((p) => p.status === "ready");
      const cooking = !ready && parts.some((p) => p.status === "cooking" || p.status === "ready");
      const readyTimes = parts.flatMap((p) => (p.readyAt ? [p.readyAt] : []));
      return [{
        ...first,
        id: first.roundId,
        station: "all",
        stationName: parts.map((p) => p.stationName).join(" · "),
        cook: parts.some((p) => p.cook),
        status: ready ? "ready" : cooking ? "cooking" : "new",
        acceptedAt: accepted.length ? Math.min(...accepted) : null,
        readyAt: ready && readyTimes.length ? Math.max(...readyTimes) : null,
        targetMs: Math.max(...parts.map((p) => p.targetMs)),
        items: allItems,
      }];
    });
  }, [tickets, station]);
  const cols = {
    new: visible.filter((t) => t.status === "new"),
    cooking: visible.filter((t) => t.status === "cooking"),
    ready: visible.filter((t) => t.status === "ready"),
  };
  const isTicketLate = useCallback(
    (t: KitchenTicket) =>
      (t.status === "new" && now - t.placedAt > 6 * MIN) ||
      (t.status === "cooking" && Boolean(t.acceptedAt) && now - t.acceptedAt! > t.targetMs) ||
      (t.status === "ready" && Boolean(t.readyAt) && now - t.readyAt! > 5 * MIN),
    [now],
  );
  const lateCount = visible.filter(isTicketLate).length;

  useEffect(() => {
    const newlyLate = visible.filter((t) => isTicketLate(t) && !alertedLate.current.has(t.id));
    if (newlyLate.length > 0) {
      for (const t of newlyLate) alertedLate.current.add(t.id);
      const t = newlyLate[0];
      setToast(`Running late — ${t.takeaway !== null ? `Takeaway #${t.takeaway}` : `Table ${t.table}`} · ${t.stationName} (Order #${t.code})`);
      if (sound) chime();
    }
  }, [visible, isTicketLate, sound]);

  // "To cook now": every dish not done yet in New + Cooking, added up
  const toCook = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of tickets) {
      if (t.status === "ready" || (station !== "all" && t.station !== station)) continue;
      for (const i of t.items) if (!i.doneAt) m.set(i.name, (m.get(i.name) ?? 0) + i.qty);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [tickets, station]);

  const soldOut = new Set(k?.soldOut ?? []);
  const stock = (k?.menu ?? [])
    .filter((m) => m.name.toLowerCase().includes(stockQuery.trim().toLowerCase()))
    .sort((a, b) => Number(soldOut.has(b.id)) - Number(soldOut.has(a.id)) || a.name.localeCompare(b.name));
  const waiterFor = (table: number) => createOrder(table).waiter.name;
  const cookingNow = cols.cooking.length > 0;

  return (
    <div className="flex min-h-dvh flex-col bg-backdrop text-ink-text xl:h-dvh xl:overflow-hidden">
      {/* ---------- header with the brand curve ---------- */}
      <header className="relative shrink-0 bg-gradient-to-b from-hero-top to-leaf-200 px-4 pt-4 pb-3 sm:px-7">
        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          <div className="rise grid size-11 shrink-0 place-items-center rounded-full bg-white text-leaf-600 shadow-soft sm:size-12">
            <ChefHat className="size-[22px]" />
          </div>
          <div style={{ "--i": 1 } as CSSProperties} className="rise shrink-0 whitespace-nowrap">
            <h1 className="text-[20px] leading-tight font-extrabold tracking-tight sm:text-[22px]">Kitchen</h1>
            <p className="text-[12px] font-semibold text-ink-text/55 sm:text-[12.5px]">Live orders</p>
          </div>

          <div style={{ "--i": 3 } as CSSProperties} className="rise ml-auto flex shrink-0 items-center gap-2 sm:gap-3 xl:order-3">
            <div className="text-right">
              <b className="block text-[20px] leading-none font-extrabold tracking-tight sm:text-[24px]">{clockFmt.format(now)}</b>
              <span className="text-[11px] font-semibold text-muted">{dayFmt.format(now)}</span>
            </div>
            <RoundBtn label={sound ? "Mute new-order sound" : "Turn on new-order sound"} onClick={() => { setSound((s) => !s); if (!sound) chime(); }}>
              {sound ? <Volume2 className="size-[19px]" /> : <VolumeX className="size-[19px]" />}
            </RoundBtn>
            <RoundBtn
              label={full ? "Exit full screen" : "Full screen"}
              onClick={() => (document.fullscreenElement ? void document.exitFullscreen() : void document.documentElement.requestFullscreen())}
            >
              {full ? <Minimize className="size-[18px]" /> : <Maximize className="size-[18px]" />}
            </RoundBtn>
            <RoundBtn
              label="Sign out"
              onClick={() => void fetch("/api/staff?area=kitchen", { method: "DELETE" }).then(onSignedOut)}
            >
              <LogOut className="size-[18px]" />
            </RoundBtn>
            <div className="hidden size-14 overflow-hidden rounded-full border-4 border-white bg-white shadow-soft sm:block xl:size-16">
              <video
                key={cookingNow ? "cooking" : "idle"}
                src={cookingNow ? "/mascot/cooking.mp4" : "/mascot/idle.mp4"}
                autoPlay muted loop playsInline aria-hidden="true"
                className="size-full scale-110 object-cover"
              />
            </div>
          </div>

          {/* section tabs — a shop with one kitchen has none */}
          {(k?.stations.length ?? 0) > 1 && (
            <nav style={{ "--i": 2 } as CSSProperties} className="rise no-scrollbar order-last flex w-full min-w-0 gap-1.5 overflow-x-auto p-1 xl:order-2 xl:ml-3 xl:w-auto xl:flex-1" aria-label="Stations">
              {[{ id: "all", name: "All stations" }, ...(k?.stations ?? [])].map((s) => {
                const count = s.id === "all" ? new Set(tickets.map((t) => t.roundId)).size : tickets.filter((t) => t.station === s.id).length;
                const on = station === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setStation(s.id)}
                    aria-pressed={on}
                    className={`relative flex h-9 shrink-0 items-center gap-2 rounded-full border px-3 text-[12.5px] font-bold whitespace-nowrap sm:h-10 sm:px-3.5 sm:text-[13px] ${
                      on ? "border-ink-text text-white" : "border-white bg-white/70 text-ink-text/70 hover:bg-white hover:text-ink-text hover:shadow-soft"
                    }`}
                  >
                    {on && <motion.span layoutId="kitchen-station-pill" transition={{ type: "spring", stiffness: 480, damping: 36 }} className="absolute -inset-px rounded-full bg-ink" />}
                    <span className="relative">{s.name}</span>
                    <b className={`relative rounded-full px-2 py-0.5 text-[11.5px] ${on ? "bg-white/20" : "bg-surface text-ink-text"}`}>{count}</b>
                  </button>
                );
              })}
            </nav>
          )}
        </div>

        <div className="no-scrollbar mt-2.5 flex gap-2 overflow-x-auto pb-0.5 sm:gap-2.5">
          <Stat i={3} n={cols.new.length} color="bg-ink" label="New" sub="waiting to start" />
          <Stat i={4} n={cols.cooking.length} color="bg-spice" label="Cooking" />
          <Stat i={5} n={cols.ready.length} color="bg-leaf-500" label="Ready" sub="for waiters" />
          <Stat i={6} n={lateCount} color="bg-nonveg" label="Running late" />
          <Stat i={7} n={k?.avgCookMs ? (k.avgCookMs < MIN ? "<1" : Math.round(k.avgCookMs / MIN)) : "–"} color="bg-sky !text-ink" label="min avg. cook time" />
          <Stat i={2} n={k?.servedToday ?? 0} color="bg-butter !text-ink" label="served today" />
        </div>
      </header>

      {/* ---------- mobile/tablet tabs (< 1280px) ---------- */}
      <div className="flex gap-1.5 px-4 pt-3 xl:hidden">
        {[
          { id: "new" as const, label: `New (${cols.new.length})` },
          { id: "cooking" as const, label: `Cooking (${cols.cooking.length})` },
          { id: "ready" as const, label: `Ready (${cols.ready.length})` },
          { id: "side" as const, label: "To Cook & Stock" },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setMobileTab(tab.id)}
            className={`flex-1 rounded-full py-2 text-[12px] font-extrabold transition-colors ${
              mobileTab === tab.id ? "bg-ink text-white" : "bg-white text-ink-text/70"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ---------- board ---------- */}
      <main className="grid min-h-0 flex-1 grid-cols-1 gap-[18px] px-4 pt-3.5 pb-6 sm:px-7 xl:grid-cols-[1fr_1fr_1fr_300px] xl:pb-0">
        <div className={`${mobileTab === "new" ? "flex" : "hidden"} min-h-0 flex-col xl:flex`}>
          <Column i={4} loading={!k} title="New" count={cols.new.length} badge="bg-ink" hint="Oldest first" empty="No new orders — waiting for customers…">
            {cols.new.map((t) => <Ticket key={t.id} t={t} now={now} station={station} sections={k?.stations.length ?? 1} busy={busy} act={act} fresh={freshIds.has(t.id)} waiterName={waiterFor(t.table)} />)}
          </Column>
        </div>
        <div className={`${mobileTab === "cooking" ? "flex" : "hidden"} min-h-0 flex-col xl:flex`}>
          <Column i={5} loading={!k} title="Cooking" count={cols.cooking.length} badge="bg-spice" hint="Tap a dish when it's done" empty="Nothing cooking. Start an order from New.">
            {cols.cooking.map((t) => <Ticket key={t.id} t={t} now={now} station={station} sections={k?.stations.length ?? 1} busy={busy} act={act} fresh={false} waiterName={waiterFor(t.table)} />)}
          </Column>
        </div>
        <div className={`${mobileTab === "ready" ? "flex" : "hidden"} min-h-0 flex-col xl:flex`}>
          <Column i={6} loading={!k} title="Ready" count={cols.ready.length} badge="bg-leaf-500" hint="The table and waiter see it instantly" empty="Ready orders wait here for the waiter.">
            {cols.ready.map((t) => <Ticket key={t.id} t={t} now={now} station={station} sections={k?.stations.length ?? 1} busy={busy} act={act} fresh={false} waiterName={waiterFor(t.table)} />)}
          </Column>
        </div>

        {/* sidebar */}
        <aside style={{ "--i": 7 } as CSSProperties} className={`rise ${mobileTab === "side" ? "flex" : "hidden"} min-h-0 flex-col gap-3.5 pb-5 xl:flex`}>
          <section className="lift rounded-[24px] bg-white p-4 shadow-soft">
            <h3 className="flex items-center justify-between text-[15.5px] font-extrabold">
              To cook now <span className="text-[11px] font-semibold text-muted">all open orders</span>
            </h3>
            {toCook.length === 0 ? (
              <p className="py-4 text-center text-[12.5px] font-semibold text-muted">All caught up 🎉</p>
            ) : (
              <ul className="mt-2 max-h-[260px] overflow-y-auto">
                {toCook.map(([name, qty]) => (
                  <li key={name} className="flex animate-[rise_.4s_backwards] items-center gap-2.5 border-b border-dashed border-ink-text/8 py-1.5 text-[13.5px] font-semibold last:border-0">
                    <b key={qty} className={`grid h-7 min-w-[34px] animate-[pop-in_.35s_backwards] place-items-center rounded-[10px] font-extrabold ${qty >= 3 ? "bg-spice text-white" : "bg-surface"}`}>{qty}</b>
                    {name}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="flex min-h-0 flex-1 flex-col rounded-[24px] bg-white p-4 shadow-soft">
            <h3 className="flex items-center justify-between text-[15.5px] font-extrabold">
              Menu availability <span className="text-[11px] font-semibold text-muted">tap to switch off</span>
            </h3>
            <label className="mt-2.5 flex h-9 items-center gap-2 rounded-full bg-surface px-3 transition-shadow focus-within:bg-white focus-within:ring-2 focus-within:ring-leaf-500/50">
              <Search className="size-3.5 text-muted" />
              <input value={stockQuery} onChange={(e) => setStockQuery(e.target.value)} placeholder="Find a dish" className="h-full flex-1 bg-transparent text-[12.5px] outline-none" />
            </label>
            <ul className="mt-2 min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-1">
              {stock.map((m) => {
                const off = soldOut.has(m.id);
                return (
                  <li key={m.id} className="flex items-center gap-2 rounded-lg py-0.5 pl-1.5 text-[13px] font-bold transition-colors hover:bg-surface">
                    <span className={`flex-1 truncate ${off ? "text-muted line-through" : ""}`}>{m.name}</span>
                    {off && <b className="animate-[pop-in_.3s_backwards] rounded-full bg-[#fdecea] px-2 py-0.5 text-[10px] font-extrabold text-nonveg">SOLD OUT</b>}
                    <button
                      type="button"
                      role="switch"
                      aria-checked={!off}
                      aria-label={`${m.name} available`}
                      onClick={() => void setAvailable(m.id, off)}
                      className={`relative h-[22px] w-10 shrink-0 rounded-full transition-colors ${off ? "bg-scrim/15" : "bg-leaf-500"}`}
                    >
                      <span className={`absolute top-[3px] size-4 rounded-full bg-white shadow-sm transition-[left] duration-300 ease-[cubic-bezier(.22,1,.36,1)] ${off ? "left-[3px]" : "left-[21px]"}`} />
                    </button>
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-[11px] font-semibold text-muted">Switched-off dishes disappear from customers&apos; menus instantly.</p>
          </section>
        </aside>
      </main>

      <div className="pointer-events-none fixed inset-x-0 bottom-6 z-40 flex justify-center" aria-live="assertive">
        <AnimatePresence>
          {toast && (
            <motion.div
              initial={{ y: 30, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 20, opacity: 0 }}
              className="flex items-center gap-2.5 rounded-full bg-ink py-2 pr-5 pl-2 text-[14px] font-bold text-white shadow-nav"
            >
              <span className="grid size-8 place-items-center rounded-full bg-leaf-500"><Bell className="size-4" /></span>
              {toast}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      {live.error && live.error !== "Staff only" && (
        <p className="fixed top-3 left-1/2 -translate-x-1/2 rounded-full bg-nonveg px-4 py-1.5 text-[12px] font-bold text-white">{live.error} — retrying…</p>
      )}
    </div>
  );
}

function Column({ i, loading, title, count, badge, hint, empty, children }: { i: number; loading: boolean; title: string; count: number; badge: string; hint: string; empty: string; children: React.ReactNode[] }) {
  return (
    <section style={{ "--i": i } as CSSProperties} className="rise flex min-h-0 flex-col">
      <div className="mb-3 flex items-center gap-2.5">
        <h2 className="text-[17px] font-extrabold">{title}</h2>
        <span key={count} className={`animate-[pop-in_.4s_backwards] rounded-full px-2.5 py-0.5 text-[12px] font-extrabold text-white ${badge}`}>{count}</span>
        <span className="ml-auto truncate text-[11.5px] font-semibold text-muted">{hint}</span>
      </div>
      <div className="no-scrollbar -mx-1 min-h-0 flex-1 space-y-3 overflow-y-auto px-1 pt-1 pb-5">
        <AnimatePresence initial={false} mode="popLayout">{children}</AnimatePresence>
        {loading && [0, 1].map((n) => <span key={n} aria-hidden="true" className="shimmer block h-[210px] rounded-[24px]" />)}
        {!loading && children.length === 0 && (
          <p className="animate-[rise_.4s_backwards] rounded-[24px] border-2 border-dashed border-ink-text/10 p-6 text-center text-[12.5px] font-semibold text-muted">{empty}</p>
        )}
      </div>
    </section>
  );
}

function Stat({ i, n, color, label, sub }: { i: number; n: number | string; color: string; label: string; sub?: string }) {
  return (
    <span style={{ "--i": i } as CSSProperties} className="rise lift flex items-center gap-2.5 rounded-full bg-white py-1.5 pr-4 pl-1.5 text-[13px] font-bold shadow-soft">
      <i key={n} className={`grid animate-[pop-in_.4s_backwards] size-[30px] place-items-center rounded-full text-[14px] font-extrabold text-white not-italic ${color}`}>{n}</i>
      {label}
      {sub && <small className="font-semibold text-muted">· {sub}</small>}
    </span>
  );
}

function RoundBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="grid size-11 place-items-center rounded-full bg-white shadow-soft hover:-translate-y-0.5 hover:bg-leaf-50 hover:shadow-lift">
      {children}
    </button>
  );
}
