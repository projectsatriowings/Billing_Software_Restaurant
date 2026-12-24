"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Bell, Check, HandPlatter, IndianRupee, Minus, Pencil, Plus, QrCode, ReceiptText, Settings, Sparkles, Timer, Users, UtensilsCrossed, Volume2, VolumeX, X } from "lucide-react";
import type { CounterTable, CounterView, PayMethod, PaymentSplit } from "@/lib/api-types";
import { chime } from "@/lib/chime";
import { freeSpot, type Turn } from "@/lib/layout";
import type { ShopReceiptSettings } from "@/lib/restaurant";
import { useLive, useServerNow } from "@/lib/use-live";
import { CountUp } from "@/components/ui/CountUp";
import { fetchStaff, resizeLogo, ShopMark, useHost, type TenantView } from "@/components/onboard/kit";
import { PageSkeleton, useCounterSignOut } from "./CounterShell";
import { FloorScene, type SceneTable } from "./FloorScene";
import { FocusPanel } from "./FocusPanel";
import { AddBar, EditActions, EditHints, EditLabel, RoomTabs, TableSettings, addTable, busyTable, draftFrom, layoutPayload, roomId, settle, type Draft, type DraftTable } from "./LayoutEditor";
import { PAY_CLAIM, STATUS, ago, attentionOf, rupees, type Attention } from "./status";

const timeFmt = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const greeting = (d: Date) => (d.getHours() < 12 ? "Good morning" : d.getHours() < 17 ? "Good afternoon" : "Good evening");
const LEGEND = (["free", "seated", "ordered", "cooking", "ready", "eating", "bill", "cleaning"] as const).map((k) => ({ k, ...STATUS[k] }));

interface Editing {
  /** the floor plan as it was when editing started */
  base: Draft;
  draft: Draft;
  /** earlier drafts, for Undo */
  past: Draft[];
}

export function CounterScreen() {
  const onSignedOut = useCounterSignOut();
  const live = useLive<CounterView>("/api/counter", 2000);
  const now = useServerNow(live.offset);
  const v = live.data;
  const [picked, setPicked] = useState<number | null>(null);
  const [roomPick, setRoomPick] = useState<string | null>(null);
  const [bellOpen, setBellOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sound, setSound] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [layout, setLayout] = useState<Editing | null>(null);
  const [editPick, setEditPick] = useState<number | null>(null);
  const [zoom, setZoom] = useState(1);
  const [saving, setSaving] = useState(false);
  const seen = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (live.error === "Staff only") onSignedOut();
  }, [live.error, onSignedOut]);

  const attention = useMemo(() => attentionOf(v, now), [v, now]);

  // chime + toast when something new needs the counter
  useEffect(() => {
    if (!v) return;
    const list = attentionOf(v, v.now);
    const keys = new Set(list.map((a) => a.key));
    if (seen.current) {
      const fresh = list.filter((a) => !seen.current!.has(a.key) && a.kind !== "cleaning");
      if (fresh.length) {
        setToast(fresh[0].title);
        if (sound) chime();
      }
    }
    seen.current = keys;
  }, [v, sound]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(id);
  }, [toast]);

  const editing = layout !== null;
  const dirty = Boolean(layout && JSON.stringify(layout.base) !== JSON.stringify(layout.draft));

  // don't lose an unsaved floor plan by closing the tab
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const post = useCallback(
    async (payload: Record<string, unknown>, done?: string) => {
      try {
        await live.post("/api/counter", payload);
        if (done) setToast(done);
      } catch (e) {
        setToast(e instanceof Error ? e.message : "Something went wrong");
      }
    },
    [live],
  );

  const tables = useMemo(() => v?.tables ?? [], [v]);
  const byNo = useMemo(() => new Map(tables.map((t) => [t.table, t])), [tables]);
  const rooms = layout ? layout.draft.rooms : v?.rooms ?? [];
  const room = rooms.find((r) => r.id === roomPick) ?? rooms[0];
  const roomNow = room?.id ?? "main";

  // the right panel follows your pick; otherwise the table that has waited longest for its bill
  const autoPick = tables.filter((t) => t.status === "bill").sort((a, b) => a.since - b.since)[0] ?? tables.find((t) => t.status === "cleaning");
  const shownNo = picked ?? autoPick?.table ?? null;
  const shown = shownNo !== null ? byNo.get(shownNo) ?? null : null;

  /** Pick a table and show its room. */
  const pick = (table: number) => {
    setPicked(table);
    const r = byNo.get(table)?.place?.room;
    if (r) setRoomPick(r);
  };

  const pay = async (table: number, method: PayMethod, splits?: PaymentSplit[]) => {
    const label = splits?.length
      ? splits.map((s) => `${s.method.toUpperCase()} ₹${s.amount}`).join(" + ")
      : method.toUpperCase();
    await post({ action: "pay", table, method, splits }, `Table ${table} paid by ${label}${v?.payments.live ? "" : " (test mode)"}`);
    setPicked(table); // stay on the table just paid (its bill opens next), even if it was only auto-picked
  };
  const cleaned = async (table: number) => {
    await post({ action: "cleaned", table }, `Table ${table} is free for new guests`);
    setPicked(null);
  };
  const handle = (a: Attention) => {
    if (a.kind === "request") return post({ action: "request-done", table: a.table, at: a.ref }, `Done — Table ${a.table}`);
    if (a.kind === "ready") return post({ action: "picked", roundId: a.ref }, a.token ? `Takeaway #${a.token} handed over` : `Table ${a.table} food is on its way`);
    pick(a.table);
    setBellOpen(false);
  };

  /* ---------- floor: what the 3D scene shows ---------- */
  const scene: SceneTable[] = useMemo(() => {
    const look = (n: number) => {
      const status = byNo.get(n)?.status ?? "free";
      return { status, occupied: status !== "free" };
    };
    if (layout) return layout.draft.tables.filter((t) => t.room === roomNow).map((t) => ({ table: t.table, seats: t.seats, x: t.x, z: t.z, turn: t.turn, ...look(t.table) }));
    return tables.flatMap((t) => (t.place && t.seats && t.place.room === roomNow ? [{ table: t.table, seats: t.seats, x: t.place.x, z: t.place.z, turn: t.place.turn, ...look(t.table) }] : []));
  }, [layout, tables, byNo, roomNow]);

  const roomCounts = useMemo(() => {
    const out: Record<string, number> = {};
    const list = layout ? layout.draft.tables.map((t) => t.room) : tables.flatMap((t) => (t.place ? [t.place.room] : []));
    for (const r of list) out[r] = (out[r] ?? 0) + 1;
    return out;
  }, [layout, tables]);
  const seatsHere = scene.reduce((n, t) => n + t.seats, 0);

  /* ---------- Edit layout ---------- */
  const change = (fn: (d: Draft) => Draft | string) => {
    if (!layout) return false;
    const next = fn(layout.draft);
    if (typeof next === "string") {
      setToast(next);
      return false;
    }
    setLayout({ ...layout, draft: next, past: [...layout.past, layout.draft].slice(-50) });
    return true;
  };
  const startEdit = () => {
    if (!v) return;
    const d = draftFrom(v);
    setLayout({ base: d, draft: d, past: [] });
    setEditPick(null);
    setZoom(1);
    setBellOpen(false);
  };
  const stopEdit = () => {
    setLayout(null);
    setEditPick(null);
    setZoom(1);
  };
  const saveEdit = async () => {
    if (!layout) return;
    setSaving(true);
    try {
      await live.post("/api/counter", { action: "layout", layout: layoutPayload(layout.base, layout.draft) });
      stopEdit();
      setToast("Floor layout saved");
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Couldn't save the layout");
    } finally {
      setSaving(false);
    }
  };
  const undo = () => {
    if (!layout?.past.length) return;
    const prev = layout.past.at(-1)!;
    setLayout({ ...layout, draft: prev, past: layout.past.slice(0, -1) });
    if (editPick !== null && !prev.tables.some((t) => t.table === editPick)) setEditPick(null);
  };
  const moveTable = (n: number, x: number, z: number) =>
    change((d) => ({ ...d, tables: d.tables.map((t) => (t.table === n ? { ...t, x, z } : t)) }));
  const addNew = (seats: number, turn: Turn = 0) => {
    if (!layout || !v) return;
    const [d, n] = addTable(layout.draft, v, roomNow, seats, turn);
    if (change(() => d)) {
      setEditPick(n);
      setToast(`Table ${n} added — drag it where it stands`);
    }
  };
  const updateTable = (n: number, patch: Partial<Pick<DraftTable, "seats" | "turn" | "room">>) => {
    let note: string | null = null;
    const ok = change((d) => {
      const cur = d.tables.find((t) => t.table === n);
      if (!cur) return d;
      let next: DraftTable = { ...cur, ...patch };
      if (patch.room && patch.room !== cur.room) {
        next = { ...next, ...freeSpot(d.tables.filter((t) => t.room === patch.room), next.seats, next.turn) };
      } else {
        const [fixed, moved] = settle(d, next);
        next = fixed;
        if (moved) note = `Table ${n} moved to a free spot so it fits`;
      }
      return { ...d, tables: d.tables.map((t) => (t.table === n ? next : t)) };
    });
    if (ok && patch.room) setRoomPick(patch.room);
    if (ok && note) setToast(note);
  };
  const renumber = (n: number, to: number) => {
    if (!layout || !v) return false;
    if (to === n) return true;
    if (!Number.isInteger(to) || to < 1 || to > 999) {
      setToast("Table numbers go from 1 to 999");
      return false;
    }
    if (layout.draft.tables.some((t) => t.table === to) || v.tables.some((t) => t.table === to)) {
      setToast(`Table ${to} already exists`);
      return false;
    }
    const ok = change((d) => ({ ...d, tables: d.tables.map((t) => (t.table === n ? { ...t, table: to } : t)) }));
    if (ok) setEditPick(to);
    return ok;
  };
  const removeTable = (n: number) => {
    const t = layout?.draft.tables.find((x) => x.table === n);
    if (!t) return;
    if (!t.isNew && busyTable(byNo.get(n))) {
      setToast(`Table ${n} has an open bill — settle it before removing it`);
      return;
    }
    if (change((d) => ({ ...d, tables: d.tables.filter((x) => x.table !== n) }))) {
      setEditPick(null);
      setToast(t.isNew ? `Table ${n} removed` : `Table ${n} will be removed when you save`);
    }
  };
  const copyTable = (n: number) => {
    const t = layout?.draft.tables.find((x) => x.table === n);
    if (t) addNew(t.seats, t.turn);
  };
  const addRoom = (name: string) => {
    if (rooms.some((r) => r.name.toLowerCase() === name.toLowerCase())) {
      setToast(`There's already a room called ${name}`);
      return;
    }
    const id = roomId(name, rooms);
    if (change((d) => ({ ...d, rooms: [...d.rooms, { id, name }] }))) setRoomPick(id);
  };
  const removeRoom = (id: string) => {
    if (change((d) => (d.tables.some((t) => t.room === id) ? "Move this room's tables first" : { ...d, rooms: d.rooms.filter((r) => r.id !== id) })) && roomNow === id) setRoomPick(null);
  };

  if (!v) {
    return <PageSkeleton error={live.error} cards={3} tiles={6} />;
  }

  const placed = tables.filter((t) => t.place);
  const busy = placed.filter((t) => t.status !== "free" && t.status !== "cleaning").length;
  const cookMin = v.today.avgCookMs ? Math.max(1, Math.round(v.today.avgCookMs / 60_000)) : null;
  const editT = layout?.draft.tables.find((t) => t.table === editPick) ?? null;

  return (
    <div className="flex min-w-0 flex-1 overflow-hidden">
      <main className="flex min-w-0 flex-1 flex-col gap-4 py-6 pr-6 pl-9">
        {/* ---------- header ---------- */}
        <header className="flex shrink-0 items-center gap-3">
          <div className="rise mr-auto min-w-0">
            <h1 className="text-[25px] leading-tight font-extrabold tracking-tight">{greeting(new Date(now))}!</h1>
            <p className="mt-1 truncate text-[13.5px] font-medium text-muted">
              Here&apos;s what&apos;s happening at {v.shop.name} · {timeFmt.format(new Date(now))}
            </p>
          </div>
          <Stat i={1} green icon={<IndianRupee className="size-[19px]" />} label="Sales today" value={<CountUp value={v.today.sales} format={rupees} />} />
          <Stat i={2} icon={<UtensilsCrossed className="size-[19px]" />} label="Orders today" value={<CountUp value={v.today.orders} />} />
          <Stat i={3} icon={<Users className="size-[19px]" />} iconBg="bg-leaf-500" label="Tables busy" value={<>{busy} <span className="text-[12px] text-muted">/ {placed.length}</span></>} />
          <Stat i={4} className="hidden xl:flex" icon={<Timer className="size-[19px]" />} iconBg="bg-[#e0a43a]" label="Food takes" value={cookMin ? <>{cookMin} <span className="text-[12px] text-muted">min</span></> : "–"} />
          <div className="rise relative flex items-center gap-2.5" style={{ "--i": 5 } as CSSProperties}>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              title="Shop & Bill Settings"
              aria-label="Shop and bill settings"
              className="grid size-[52px] place-items-center rounded-full bg-white text-ink-text shadow-soft hover:shadow-lift"
            >
              <Settings className="size-[21px]" />
            </button>
            <button
              type="button"
              onClick={() => setBellOpen((o) => !o)}
              aria-label={`${attention.length} things need attention`}
              aria-expanded={bellOpen}
              className={`relative grid size-[52px] place-items-center rounded-full bg-white shadow-soft hover:shadow-lift hover:-rotate-12 ${attention.length ? "animate-ring" : ""}`}
            >
              <Bell className="size-[22px]" />
              {attention.length > 0 && (
                <i className="absolute -top-0.5 -right-0.5 grid size-5 place-items-center rounded-full border-2 border-white bg-nonveg text-[11px] font-extrabold text-white not-italic">
                  {attention.length}
                </i>
              )}
            </button>
            <AnimatePresence>
              {bellOpen && (
                <AttentionPanel items={attention} now={now} sound={sound} onSound={() => { setSound((s) => !s); if (!sound) chime(); }} onHandle={handle} onClose={() => setBellOpen(false)} />
              )}
            </AnimatePresence>
          </div>
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_380px] gap-4 2xl:grid-cols-[minmax(0,1fr)_430px] 2xl:gap-[18px]">
          {/* ---------- floor ---------- */}
          <section data-tour="floor" className="rise flex min-h-0 min-w-0 flex-col gap-3 rounded-3xl border border-white bg-white/90 p-4 shadow-soft" style={{ "--i": 2 } as CSSProperties}>
            <div className="flex shrink-0 items-center gap-3">
              <h2 className="text-[19px] font-extrabold tracking-tight">Floor</h2>
              {editing && (
                <span className="flex h-[30px] shrink-0 animate-[pop-in_.3s_backwards] items-center gap-1.5 rounded-full bg-leaf-100 px-3 text-[12px] font-extrabold whitespace-nowrap text-leaf-600">
                  <Pencil className="size-3.5" /> Editing
                </span>
              )}
              <RoomTabs rooms={rooms} counts={roomCounts} active={roomNow} editing={editing} onPick={setRoomPick} onAdd={addRoom} onRemove={removeRoom} />
              {editing ? (
                <EditActions canUndo={Boolean(layout?.past.length)} dirty={dirty} saving={saving} onUndo={undo} onCancel={stopEdit} onSave={() => void saveEdit()} />
              ) : (
                <button
                  type="button"
                  onClick={startEdit}
                  className="ml-auto flex h-[38px] shrink-0 items-center gap-1.5 rounded-xl border-[1.5px] border-line bg-white px-3.5 text-[13px] font-extrabold whitespace-nowrap text-ink-text/80 transition hover:border-ink-text/30 hover:text-ink-text"
                >
                  <Pencil className="size-[15px]" /> Edit layout
                </button>
              )}
            </div>

            {editing ? <AddBar onAdd={(n) => addNew(n)} /> : <NeedsStrip items={attention} byNo={byNo} onHandle={handle} />}

            <div className="relative min-h-0 flex-1 overflow-hidden rounded-[20px] bg-[#f7f7f2]">
              <div className="pointer-events-none absolute inset-0 z-[1] rounded-[20px] bg-[radial-gradient(ellipse_75%_70%_at_50%_52%,transparent_62%,rgb(255_255_255/0.55)_100%)]" />
              <FloorScene
                tables={scene}
                selected={editing ? editPick : shownNo}
                editing={editing}
                zoom={zoom}
                fitKey={`${roomNow}|${scene.length}`}
                onSelect={(n) => (editing ? setEditPick(n) : setPicked(n))}
                onMove={moveTable}
                renderLabel={(t, info) =>
                  editing ? (
                    <EditLabel
                      t={t}
                      isNew={Boolean(layout?.draft.tables.find((x) => x.table === t.table)?.isNew)}
                      {...info}
                      onTurn={() => updateTable(t.table, { turn: t.turn === 90 ? 0 : 90 })}
                      onCopy={() => copyTable(t.table)}
                      onRemove={() => removeTable(t.table)}
                    />
                  ) : (
                    byNo.get(t.table) && <LiveLabel t={byNo.get(t.table)!} seats={t.seats} selected={info.selected} />
                  )
                }
              />
              {scene.length === 0 && (
                <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center">
                  <div className="pointer-events-auto rounded-3xl bg-white/90 px-6 py-5 text-center shadow-soft">
                    <b className="block text-[15px] font-extrabold">No tables in {room?.name ?? "this room"} yet</b>
                    <p className="mt-1 text-[12.5px] font-medium text-muted">{editing ? "Add one from the bar above." : "Press Edit layout to add tables."}</p>
                  </div>
                </div>
              )}
              {editing && <div className="pointer-events-none absolute inset-0 z-30 rounded-[20px] shadow-[inset_0_0_0_2px_color-mix(in_srgb,var(--color-leaf-500)_55%,transparent)]" />}
              <div className="pointer-events-none absolute inset-x-3.5 bottom-3 z-30 flex items-center gap-2">
                {editing ? (
                  <span className="flex h-8 items-center gap-1.5 rounded-full bg-white/95 px-3.5 text-[11.5px] font-bold whitespace-nowrap shadow-soft">
                    <QrCode className="size-3.5 text-leaf-600" /> Moving a table never changes its QR — no reprinting
                  </span>
                ) : (
                  <span className="flex h-8 min-w-0 items-center gap-3 overflow-hidden rounded-full bg-white/95 px-3.5 text-[11px] font-semibold text-ink-text/60 shadow-soft">
                    {LEGEND.map((l) => (
                      <span key={l.k} className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
                        <i className="size-[9px] rounded-[3px]" style={{ background: l.k === "free" ? "#d6d4cc" : l.color }} />
                        {l.k === "cleaning" ? "Wipe" : l.k === "ready" ? "Ready" : l.short}
                      </span>
                    ))}
                  </span>
                )}
                <span className="ml-auto flex h-8 items-center rounded-full bg-white/95 px-3.5 text-[11.5px] font-bold whitespace-nowrap text-muted shadow-soft">
                  {room?.name} · {scene.length} {scene.length === 1 ? "table" : "tables"} · {seatsHere} seats
                </span>
                {editing && (
                  <span className="pointer-events-auto flex h-8 items-center gap-2 rounded-full bg-white/95 px-1 text-[11.5px] font-extrabold shadow-soft">
                    <button type="button" aria-label="Show more floor" onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.15) * 100) / 100))} disabled={zoom <= 0.5} className="grid size-6 place-items-center rounded-full bg-surface hover:bg-line disabled:opacity-40">
                      <Minus className="size-3.5" />
                    </button>
                    {Math.round(zoom * 100)}%
                    <button type="button" aria-label="Zoom back in" onClick={() => setZoom((z) => Math.min(1, Math.round((z + 0.15) * 100) / 100))} disabled={zoom >= 1} className="grid size-6 place-items-center rounded-full bg-surface hover:bg-line disabled:opacity-40">
                      <Plus className="size-3.5" />
                    </button>
                  </span>
                )}
              </div>
            </div>
          </section>

          {/* ---------- right panel ---------- */}
          <section className="rise flex min-h-0 flex-col gap-3 rounded-3xl border border-white bg-white/90 p-3 shadow-soft" style={{ "--i": 3 } as CSSProperties}>
            {editing ? (
              editT ? (
                <TableSettings
                  t={editT}
                  live={byNo.get(editT.table)}
                  rooms={rooms}
                  dirty={dirty}
                  onNumber={(to) => renumber(editT.table, to)}
                  onSeats={(seats) => updateTable(editT.table, { seats })}
                  onRoom={(r) => updateTable(editT.table, { room: r })}
                  onTurn={(turn) => updateTable(editT.table, { turn })}
                  onRemove={() => removeTable(editT.table)}
                  onDone={() => setEditPick(null)}
                />
              ) : (
                <EditHints room={room?.name ?? ""} tables={scene.length} seats={seatsHere} />
              )
            ) : (
              <FocusPanel t={shown} room={shown?.place ? rooms.find((r) => r.id === shown.place!.room)?.name ?? null : null} shop={v.shop} payments={v.payments} menu={v.menu} now={now} onPay={pay} onCleaned={cleaned} onAction={post} />
            )}
          </section>
        </div>
      </main>

      <AnimatePresence>
        {settingsOpen && (
          <ShopSettingsModal
            initial={v.shop}
            onClose={() => setSettingsOpen(false)}
            onSave={async (receipt) => {
              await post({ action: "save-receipt", receipt }, "Shop & bill settings saved");
              setSettingsOpen(false);
            }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            role="status"
            className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-ink px-5 py-3 text-[14px] font-bold text-white shadow-nav"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Stat({ i, icon, label, value, green, iconBg = "bg-ink", className = "flex" }: {
  i: number;
  icon: ReactNode;
  label: string;
  value: ReactNode;
  green?: boolean;
  iconBg?: string;
  className?: string;
}) {
  return (
    <div
      style={{ "--i": i } as CSSProperties}
      className={`rise lift group h-[54px] shrink-0 items-center gap-2.5 rounded-full pr-5 pl-[7px] whitespace-nowrap ${className} ${
        green ? "bg-gradient-to-br from-leaf-450 to-leaf-600 text-white shadow-[0_12px_26px_color-mix(in_srgb,var(--color-leaf-600)_35%,transparent)]" : "bg-white shadow-soft"
      }`}
    >
      <span className={`grid size-10 place-items-center rounded-full text-white transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6 ${green ? "bg-white/20" : iconBg}`}>{icon}</span>
      <div>
        <small className={`block text-[11.5px] leading-tight font-semibold ${green ? "text-white/80" : "text-muted"}`}>{label}</small>
        <b className="text-[18px] leading-tight font-extrabold tracking-tight">{value}</b>
      </div>
    </div>
  );
}

/** Label floating over each table on the live floor. */
function LiveLabel({ t, seats, selected }: { t: CounterTable; seats: number; selected: boolean }) {
  const s = STATUS[t.status];
  const free = t.status === "free";
  const ask = t.requests.length
    ? { icon: <HandPlatter className="size-3" />, bg: "#3d7cc0" }
    : t.status === "bill"
      ? { icon: "₹", bg: s.color }
      : t.status === "ready"
        ? { icon: <Bell className="size-3" />, bg: s.color }
        : t.status === "cleaning"
          ? { icon: <Sparkles className="size-3" />, bg: s.color }
          : null;
  return (
    <span
      className={`relative mb-[-6px] inline-flex h-[30px] items-center gap-1.5 rounded-full bg-white pr-2.5 pl-1 text-[11.5px] font-extrabold whitespace-nowrap shadow-[0_6px_16px_rgb(20_20_20/0.1)] transition hover:-translate-y-0.5 ${
        selected ? "ring-[2.5px] ring-ink-text" : ""
      } ${free ? "text-ink-text/55" : ""}`}
    >
      <span className="grid h-[22px] min-w-[22px] place-items-center rounded-full px-1.5 text-[11px] text-white" style={{ background: free ? "#c9c9c2" : s.color }}>
        T{t.table}
      </span>
      {t.status === "cleaning" ? "Wipe" : t.status === "ready" ? "Ready" : s.short}
      <small className="flex items-center gap-0.5 text-[11px] font-bold text-muted">
        <Users className="size-3" strokeWidth={2.6} />
        {seats}
      </small>
      {ask && (
        <span className="absolute -top-2 -right-2 grid h-5 min-w-5 place-items-center rounded-full border-2 border-white px-1 text-[10px] text-white" style={{ background: ask.bg }}>
          {ask.icon}
        </span>
      )}
    </span>
  );
}

/** "Needs you" row above the floor: one chip per thing to do, with its button. */
function NeedsStrip({ items, byNo, onHandle }: { items: Attention[]; byNo: Map<number, CounterTable>; onHandle: (a: Attention) => void }) {
  const LOOK: Record<Attention["kind"], { bg: string; go: string; dark?: boolean }> = {
    bill: { bg: "#f26b3a", go: "Settle", dark: true },
    ready: { bg: "#14a3a3", go: "Picked up" },
    request: { bg: "#3d7cc0", go: "Done" },
    cleaning: { bg: "#7c5ce0", go: "Open" },
  };
  const text = (a: Attention) => {
    if (a.kind === "bill") return `${a.pay ? (PAY_CLAIM[a.pay] ?? `Paying by ${a.pay}`) : "Wants the bill"} · ${rupees(byNo.get(a.table)?.total ?? 0)}`;
    if (a.kind === "ready") return a.token ? "Takeaway ready" : "Food ready";
    if (a.kind === "cleaning") return "Wipe the table";
    const what = a.title.split(": ")[1] ?? "Needs a waiter";
    return what.charAt(0).toUpperCase() + what.slice(1);
  };
  return (
    <div className="flex h-10 shrink-0 items-center gap-2">
      <b className="flex shrink-0 items-center gap-1.5 text-[12.5px] font-extrabold whitespace-nowrap">
        Needs you
        <em className={`rounded-full px-1.5 py-px text-[11px] text-white not-italic ${items.length ? "bg-spice" : "bg-leaf-500"}`}>{items.length}</em>
      </b>
      <div className="no-scrollbar flex min-w-0 gap-2 overflow-x-auto">
        {items.length === 0 && (
          <span className="flex h-10 items-center gap-2 rounded-full bg-leaf-50 px-4 text-[12px] font-bold whitespace-nowrap text-leaf-600">
            <Check className="size-4" strokeWidth={3} /> All calm — nothing waiting
          </span>
        )}
        {items.map((a, i) => {
          const L = LOOK[a.kind];
          return (
            <span key={a.key} style={{ "--i": i } as CSSProperties} className="flex h-10 shrink-0 animate-[pop-in_.35s_backwards] items-center gap-2 rounded-full bg-surface px-[5px] text-[12px] font-bold whitespace-nowrap">
              <span className="grid h-[30px] min-w-[30px] place-items-center rounded-full px-1.5 text-[11.5px] font-extrabold text-white" style={{ background: L.bg }}>
                {a.token ? `#${a.token}` : `T${a.table}`}
              </span>
              {text(a)}
              <button
                type="button"
                onClick={() => onHandle(a)}
                className={`h-[30px] rounded-full px-3 text-[11.5px] font-extrabold transition ${L.dark ? "bg-ink text-white hover:bg-leaf-600" : "bg-white shadow-soft hover:bg-leaf-100"}`}
              >
                {a.token ? "Handed over" : L.go}
              </button>
            </span>
          );
        })}
      </div>
    </div>
  );
}

function AttentionPanel({ items, now, sound, onSound, onHandle, onClose }: {
  items: Attention[];
  now: number;
  sound: boolean;
  onSound: () => void;
  onHandle: (a: Attention) => void;
  onClose: () => void;
}) {
  const ACTION: Record<Attention["kind"], { label: string; icon: ReactNode; bg: string }> = {
    bill: { label: "Settle", icon: <ReceiptText className="size-[18px]" />, bg: "#f26b3a" },
    request: { label: "Done", icon: <HandPlatter className="size-[18px]" />, bg: "#3d7cc0" },
    ready: { label: "Picked up", icon: <Check className="size-[18px]" />, bg: "#14a3a3" },
    cleaning: { label: "Open", icon: <Sparkles className="size-[18px]" />, bg: "#7c5ce0" },
  };
  return (
    <>
      <button type="button" aria-label="Close" className="fixed inset-0 z-30 cursor-default" onClick={onClose} />
      <motion.div
        initial={{ opacity: 0, y: -8, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -8, scale: 0.98 }}
        className="absolute top-[60px] right-0 z-40 w-[400px] rounded-3xl bg-white p-4 shadow-lift"
      >
        <div className="flex items-center gap-2">
          <h2 className="text-[17px] font-extrabold">Needs attention</h2>
          <span className="rounded-full bg-spice px-2 py-0.5 text-[11.5px] font-extrabold text-white">{items.length}</span>
          <button type="button" onClick={onSound} className="ml-auto flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-[12px] font-bold">
            {sound ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />} {sound ? "Sound on" : "Sound off"}
          </button>
        </div>
        <div className="mt-3 flex max-h-[420px] flex-col gap-2 overflow-y-auto">
          {items.length === 0 && <p className="py-6 text-center text-[13px] font-semibold text-muted">All calm — nothing waiting.</p>}
          {items.map((a) => (
            <div key={a.key} className="flex animate-[pop-in_.35s_backwards] items-center gap-2.5 rounded-[18px] bg-surface p-2.5 transition-colors hover:bg-leaf-50">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl text-white" style={{ background: ACTION[a.kind].bg }}>
                {ACTION[a.kind].icon}
              </span>
              <div className="min-w-0">
                <b className="block truncate text-[13px] font-extrabold">{a.title}</b>
                <small className="text-[11.5px] font-semibold text-muted">{a.kind === "request" ? `${ago(now - a.at)} ago` : a.detail}</small>
              </div>
              <button type="button" onClick={() => onHandle(a)} className="ml-auto shrink-0 rounded-full bg-ink px-3 py-1.5 text-[12px] font-extrabold text-white hover:bg-leaf-600">
                {a.token ? "Handed over" : ACTION[a.kind].label}
              </button>
            </div>
          ))}
        </div>
      </motion.div>
    </>
  );
}

function ShopSettingsModal({
  initial,
  onClose,
  onSave,
}: {
  initial: ShopReceiptSettings;
  onClose: () => void;
  onSave: (receipt: ShopReceiptSettings) => Promise<void>;
}) {
  const [form, setForm] = useState<ShopReceiptSettings>(initial);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const host = useHost();
  // registered restaurants (not the demo store) can also change their web address
  const [tenant, setTenant] = useState<TenantView | null>(null);
  const [slug, setSlug] = useState("");
  const [slugMsg, setSlugMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [moving, setMoving] = useState(false);

  useEffect(() => {
    let alive = true;
    fetchStaff()
      .then((d) => {
        if (!alive || d.mode !== "password" || !d.tenant) return;
        setTenant(d.tenant);
        setSlug(d.tenant.slug);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const pickLogo = async (file: File | undefined) => {
    if (!file) return;
    setLogoError(null);
    try {
      const logo = await resizeLogo(file);
      setForm((f) => ({ ...f, logo }));
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : "Couldn't use that image");
    }
  };

  const changeAddress = async () => {
    if (!tenant || slug === tenant.slug) return;
    if (!window.confirm(`Change your web address to /r/${slug}?\n\nQR codes already printed with the old address will stop working — print the new ones from the QR codes screen.`)) return;
    setMoving(true);
    setSlugMsg(null);
    try {
      const res = await fetch("/api/tenants/me", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ slug }) });
      const json = (await res.json().catch(() => null)) as { error?: string; next?: string } | null;
      if (!res.ok || !json?.next) throw new Error(json?.error ?? "Couldn't change the web address");
      window.location.replace(json.next);
    } catch (err) {
      setSlugMsg({ ok: false, text: err instanceof Error ? err.message : "Couldn't change the web address" });
      setMoving(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(form);
      // keep the name in the platform's client list in step
      if (tenant && form.name.trim() !== tenant.name) {
        void fetch("/api/tenants/me", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: form.name }) }).catch(() => {});
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 grid place-items-center bg-scrim/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <motion.form
        initial={{ scale: 0.96, y: 8 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.96, y: 8 }}
        onSubmit={(e) => void submit(e)}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[calc(100dvh-2rem)] w-full max-w-[440px] flex-col overflow-hidden rounded-3xl bg-white shadow-lift"
      >
        <div className="flex items-center justify-between border-b border-line px-6 py-4">
          <div>
            <h2 className="text-[17px] font-extrabold">Shop &amp; Thermal Bill Settings</h2>
            <p className="text-[12px] font-medium text-muted">Customize the header details printed on every receipt</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-8 place-items-center rounded-full bg-surface text-ink-text hover:bg-line">
            <X className="size-4" />
          </button>
        </div>

        <div className="min-h-0 space-y-3.5 overflow-y-auto p-6 text-[13px]">
          <div className="flex items-center gap-3.5">
            <ShopMark name={form.name || "Shop"} logo={form.logo || null} size={64} />
            <div>
              <span className="block font-bold text-ink-text/80">Shop logo</span>
              <span className="block text-[11.5px] font-medium text-muted">Printed on bills and shown on the sign-in screen</span>
              <div className="mt-1.5 flex gap-2">
                <button type="button" onClick={() => fileRef.current?.click()} className="h-8 rounded-full bg-ink px-3 text-[12px] font-bold text-white hover:bg-ink-soft">
                  {form.logo ? "Change" : "Upload"}
                </button>
                {form.logo && (
                  <button type="button" onClick={() => setForm({ ...form, logo: "" })} className="h-8 rounded-full border border-line bg-white px-3 text-[12px] font-bold hover:bg-line">
                    Remove
                  </button>
                )}
              </div>
              {logoError && <span className="mt-1 block text-[11.5px] font-bold text-nonveg">{logoError}</span>}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                void pickLogo(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>

          <label className="block">
            <span className="mb-1 block font-bold text-ink-text/80">Shop / Restaurant Name</span>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. Spice Garden"
              className="h-10 w-full rounded-xl border border-line bg-surface px-3 font-semibold outline-none focus:border-ink-text focus:bg-white"
            />
          </label>

          <label className="block">
            <span className="mb-1 block font-bold text-ink-text/80">Tagline</span>
            <input
              type="text"
              value={form.tagline}
              onChange={(e) => setForm({ ...form, tagline: e.target.value })}
              placeholder="GOOD FOOD. GREAT MEMORIES."
              className="h-10 w-full rounded-xl border border-line bg-surface px-3 font-semibold outline-none focus:border-ink-text focus:bg-white"
            />
          </label>

          <label className="block">
            <span className="mb-1 block font-bold text-ink-text/80">Address (multi-line supported)</span>
            <textarea
              rows={2}
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              placeholder={"123 Main Street\nChennai, Tamil Nadu 600001"}
              className="w-full resize-none rounded-xl border border-line bg-surface p-3 font-semibold outline-none focus:border-ink-text focus:bg-white"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block font-bold text-ink-text/80">Phone Number</span>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="044-4567-8910"
                className="h-10 w-full rounded-xl border border-line bg-surface px-3 font-semibold outline-none focus:border-ink-text focus:bg-white"
              />
            </label>

            <label className="block">
              <span className="mb-1 block font-bold text-ink-text/80">Bill No. Prefix</span>
              <input
                type="text"
                maxLength={10}
                value={form.billPrefix}
                onChange={(e) => setForm({ ...form, billPrefix: e.target.value.toUpperCase() })}
                placeholder="BILL"
                className="h-10 w-full rounded-xl border border-line bg-surface px-3 font-semibold uppercase outline-none focus:border-ink-text focus:bg-white"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block font-bold text-ink-text/80">GSTIN (optional)</span>
              <input
                type="text"
                value={form.gstin}
                onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
                placeholder="29ABCDE1234F1Z5"
                className="h-10 w-full rounded-xl border border-line bg-surface px-3 font-semibold uppercase outline-none focus:border-ink-text focus:bg-white"
              />
            </label>

            <label className="block">
              <span className="mb-1 block font-bold text-ink-text/80">FSSAI Licence No. (optional)</span>
              <input
                type="text"
                inputMode="numeric"
                maxLength={14}
                value={form.fssai ?? ""}
                onChange={(e) => setForm({ ...form, fssai: e.target.value.replace(/[^0-9]/g, "") })}
                placeholder="14-digit number"
                className="h-10 w-full rounded-xl border border-line bg-surface px-3 font-semibold outline-none focus:border-ink-text focus:bg-white"
              />
            </label>

            <label className="block">
              <span className="mb-1 block font-bold text-ink-text/80">Service Charge (%)</span>
              <input
                type="number"
                min={0}
                max={25}
                step="0.5"
                value={form.serviceChargePct}
                onChange={(e) => setForm({ ...form, serviceChargePct: Number(e.target.value) })}
                placeholder="5"
                className="h-10 w-full rounded-xl border border-line bg-surface px-3 font-semibold outline-none focus:border-ink-text focus:bg-white"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1 block font-bold text-ink-text/80">CGST (%)</span>
                <input
                  type="number"
                  min={0}
                  max={28}
                  step="0.5"
                  value={form.cgstPct}
                  onChange={(e) => setForm({ ...form, cgstPct: Number(e.target.value) })}
                  placeholder="2.5"
                  className="h-10 w-full rounded-xl border border-line bg-surface px-3 font-semibold outline-none focus:border-ink-text focus:bg-white"
                />
              </label>
              <label className="block">
                <span className="mb-1 block font-bold text-ink-text/80">SGST (%)</span>
                <input
                  type="number"
                  min={0}
                  max={28}
                  step="0.5"
                  value={form.sgstPct}
                  onChange={(e) => setForm({ ...form, sgstPct: Number(e.target.value) })}
                  placeholder="2.5"
                  className="h-10 w-full rounded-xl border border-line bg-surface px-3 font-semibold outline-none focus:border-ink-text focus:bg-white"
                />
              </label>
            </div>
          </div>

          {tenant && (
            <div className="rounded-2xl border border-line p-3.5">
              <span className="mb-1 block font-bold text-ink-text/80">Web address (URL name)</span>
              <div className="flex gap-2">
                <div className="flex h-10 min-w-0 flex-1 items-center rounded-xl border border-line bg-surface px-3 focus-within:border-ink-text focus-within:bg-white">
                  <span className="whitespace-nowrap font-mono text-[11.5px] text-muted">{host ? `${host}/r/` : "/r/"}</span>
                  <input
                    value={slug}
                    onChange={(e) => {
                      setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 40));
                      setSlugMsg(null);
                    }}
                    aria-label="Web address"
                    className="min-w-0 flex-1 bg-transparent font-mono text-[12.5px] font-bold outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void changeAddress()}
                  disabled={moving || slug.length < 2 || slug === tenant.slug}
                  className="h-10 rounded-xl bg-ink px-3.5 text-[12.5px] font-bold text-white hover:bg-ink-soft disabled:opacity-40"
                >
                  {moving ? "Changing…" : "Change"}
                </button>
              </div>
              <span className={`mt-1 block text-[11.5px] font-medium ${slugMsg && !slugMsg.ok ? "font-bold text-nonveg" : "text-muted"}`}>
                {slugMsg?.text ?? "Your QR codes open this link. Changing it means printing new QR codes."}
              </span>
            </div>
          )}
        </div>

        <div className="flex gap-2 border-t border-line bg-surface px-6 py-4">
          <button type="button" onClick={onClose} className="h-11 flex-1 rounded-xl border border-line bg-white text-[13.5px] font-bold text-ink-text hover:bg-line">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="h-11 flex-1 rounded-xl bg-ink text-[13.5px] font-extrabold text-white hover:bg-ink-soft disabled:opacity-60">
            {saving ? "Saving…" : "Save Settings"}
          </button>
        </div>
      </motion.form>
    </motion.div>
  );
}
