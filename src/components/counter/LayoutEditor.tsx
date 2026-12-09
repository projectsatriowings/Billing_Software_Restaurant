"use client";

import { useState, type CSSProperties } from "react";
import { Check, Copy, GripVertical, Loader2, Minus, Move, Pencil, Plus, QrCode, RotateCw, Trash2, Undo2, X } from "lucide-react";
import type { CounterTable, CounterView } from "@/lib/api-types";
import { MAX_ROOMS, footprint, freeSpot, overlaps, type FloorRoom, type PlacedTable, type Turn } from "@/lib/layout";
import { TableStage } from "./TableStage";

/* ------------------------------------------------------------------ */
/* The draft floor plan while "Edit layout" is open                    */
/* ------------------------------------------------------------------ */

export interface DraftTable extends PlacedTable {
  /** added in this edit — gets its QR code when saved */
  isNew: boolean;
}
export interface Draft {
  rooms: FloorRoom[];
  tables: DraftTable[];
}

export function draftFrom(v: CounterView): Draft {
  return {
    rooms: v.rooms,
    tables: v.tables.flatMap((t) => (t.place && t.seats ? [{ table: t.table, seats: t.seats, ...t.place, isNew: false }] : [])),
  };
}

/** What the server needs to save the draft. */
export function layoutPayload(base: Draft, d: Draft) {
  const now = new Set(d.tables.map((t) => t.table));
  return {
    rooms: d.rooms,
    tables: d.tables.map(({ table, seats, room, x, z, turn }) => ({ table, seats, room, x, z, turn })),
    added: d.tables.filter((t) => t.isNew).map((t) => t.table),
    removed: base.tables.filter((t) => !now.has(t.table)).map((t) => t.table),
  };
}

/** An open bill (or a table still in use) can't be removed. */
export const busyTable = (t: CounterTable | undefined) => Boolean(t && t.rounds > 0 && !t.paidAt);

/** Lowest table number that is free (also skips numbers that still have an open order). */
export function nextNumber(d: Draft, v: CounterView) {
  const used = new Set([...d.tables.map((t) => t.table), ...v.tables.map((t) => t.table)]);
  let n = 1;
  while (used.has(n)) n++;
  return n;
}

/** Puts a table on a free spot of its room if it now overlaps a neighbour. Returns the table and whether it moved. */
export function settle(d: Draft, t: DraftTable): [DraftTable, boolean] {
  const others = d.tables.filter((o) => o.room === t.room && o.table !== t.table);
  if (!others.some((o) => overlaps(t, o))) return [t, false];
  return [{ ...t, ...freeSpot(others, t.seats, t.turn) }, true];
}

export function addTable(d: Draft, v: CounterView, room: string, seats: number, turn: Turn = 0): [Draft, number] {
  const table = nextNumber(d, v);
  const spot = freeSpot(d.tables.filter((t) => t.room === room), seats, turn);
  return [{ ...d, tables: [...d.tables, { table, seats, room, ...spot, isNew: true }] }, table];
}

export const roomId = (name: string, rooms: FloorRoom[]) => {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 18) || "room";
  let id = base, i = 2;
  while (rooms.some((r) => r.id === id)) id = `${base}-${i++}`;
  return id;
};

/* ------------------------------------------------------------------ */
/* Floor card while editing                                            */
/* ------------------------------------------------------------------ */

const btn = "flex h-[38px] items-center gap-1.5 rounded-xl px-3.5 text-[13px] font-extrabold whitespace-nowrap transition";

export function RoomTabs({ rooms, counts, active, editing, onPick, onAdd, onRemove }: {
  rooms: FloorRoom[];
  counts: Record<string, number>;
  active: string;
  editing: boolean;
  onPick: (id: string) => void;
  onAdd?: (name: string) => void;
  onRemove?: (id: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  return (
    <div className="no-scrollbar flex min-w-0 items-center gap-1.5 overflow-x-auto">
      {rooms.map((r) => {
        const on = r.id === active;
        return (
          <span key={r.id} className="relative shrink-0">
            <button
              type="button"
              onClick={() => onPick(r.id)}
              className={`flex h-9 items-center gap-2 rounded-xl border-[1.5px] px-3.5 text-[13px] font-bold whitespace-nowrap transition ${on ? "border-ink-text bg-ink text-white" : "border-line bg-white text-ink-text/70 hover:border-ink-text/30 hover:text-ink-text"}`}
            >
              {r.name}
              <em className={`rounded-full px-1.5 text-[11px] font-extrabold not-italic ${on ? "bg-white/20" : "bg-surface"}`}>{counts[r.id] ?? 0}</em>
            </button>
            {editing && onRemove && rooms.length > 1 && !counts[r.id] && (
              <button
                type="button"
                onClick={() => onRemove(r.id)}
                aria-label={`Remove room ${r.name}`}
                className="absolute -top-1.5 -right-1.5 grid size-[18px] place-items-center rounded-full border-2 border-white bg-ink text-white hover:bg-spice"
              >
                <X className="size-2.5" strokeWidth={3.5} />
              </button>
            )}
          </span>
        );
      })}
      {editing && onAdd && rooms.length < MAX_ROOMS && (
        adding ? (
          <form
            className="flex shrink-0 items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) onAdd(name.trim());
              setName("");
              setAdding(false);
            }}
          >
            <input
              autoFocus
              value={name}
              maxLength={24}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => !name.trim() && setAdding(false)}
              placeholder="Room name"
              className="h-9 w-[130px] rounded-xl border-[1.5px] border-ink-text bg-white px-3 text-[13px] font-bold outline-none"
            />
            <button type="submit" aria-label="Add room" className="grid size-9 place-items-center rounded-xl bg-leaf-500 text-white hover:bg-leaf-600">
              <Check className="size-4" strokeWidth={3} />
            </button>
          </form>
        ) : (
          <button type="button" onClick={() => setAdding(true)} className="flex h-9 shrink-0 items-center gap-1 rounded-xl border-[1.5px] border-dashed border-[#d9d9d2] px-3 text-[13px] font-bold text-muted hover:border-leaf-500 hover:text-leaf-600">
            <Plus className="size-3.5" strokeWidth={3} /> Room
          </button>
        )
      )}
    </div>
  );
}

export function EditActions({ canUndo, dirty, saving, onUndo, onCancel, onSave }: {
  canUndo: boolean;
  dirty: boolean;
  saving: boolean;
  onUndo: () => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  return (
    <div className="ml-auto flex shrink-0 gap-2">
      <button type="button" onClick={onUndo} disabled={!canUndo} aria-label="Undo" title="Undo" className={`${btn} w-[38px] justify-center border-[1.5px] border-line bg-white px-0 text-ink-text/75 hover:border-ink-text/30 disabled:opacity-40`}>
        <Undo2 className="size-[15px]" />
      </button>
      <button type="button" onClick={onCancel} className={`${btn} border-[1.5px] border-line bg-white text-ink-text/75 hover:border-ink-text/30 hover:text-ink-text`}>
        Cancel
      </button>
      <button type="button" onClick={onSave} disabled={saving || !dirty} className={`${btn} bg-leaf-500 text-white shadow-[0_10px_22px_color-mix(in_srgb,var(--color-leaf-600)_30%,transparent)] hover:bg-leaf-600 disabled:opacity-50 disabled:shadow-none`}>
        {saving ? <Loader2 className="size-[15px] animate-spin" /> : <Check className="size-[15px]" strokeWidth={3} />} Save layout
      </button>
    </div>
  );
}

/** Small top-view picture of a table with sofas. */
function TablePict({ seats }: { seats: number }) {
  const k = Math.ceil(seats / 2), w = k * 9 + 4;
  return (
    <svg width={w + 4} height="24" viewBox={`0 0 ${w + 4} 24`} aria-hidden="true" className="text-leaf-600">
      <rect x="2" y="8" width={w} height="8" rx="2" fill="currentColor" />
      {Array.from({ length: k }, (_, i) => (
        <g key={i} fill="currentColor" opacity=".45">
          <rect x={4 + i * 9} y="2" width="7" height="4" rx="1.6" />
          <rect x={4 + i * 9} y="18" width="7" height="4" rx="1.6" />
        </g>
      ))}
    </svg>
  );
}

export function AddBar({ onAdd }: { onAdd: (seats: number) => void }) {
  return (
    <div className="flex shrink-0 items-center gap-2">
      <b className="mr-0.5 text-[12.5px] font-extrabold whitespace-nowrap">Add a table</b>
      <div className="no-scrollbar flex min-w-0 gap-1.5 overflow-x-auto">
        {[2, 4, 6, 8].map((n, i) => (
          <button
            key={n}
            type="button"
            onClick={() => onAdd(n)}
            style={{ "--i": i } as CSSProperties}
            className="rise flex h-10 shrink-0 items-center gap-2 rounded-[13px] bg-surface pr-3.5 pl-2.5 text-[12px] font-extrabold whitespace-nowrap text-ink-text/80 transition hover:-translate-y-0.5 hover:bg-leaf-50 hover:text-ink-text hover:shadow-soft"
          >
            <TablePict seats={n} />+ {n} seats
          </button>
        ))}
        <button type="button" onClick={() => onAdd(10)} className="flex h-10 shrink-0 items-center rounded-[13px] border-[1.5px] border-dashed border-[#d9d9d2] px-3.5 text-[12px] font-extrabold whitespace-nowrap text-ink-text/70 hover:border-leaf-500 hover:text-leaf-600">
          Bigger…
        </button>
      </div>
      <span className="ml-auto hidden shrink-0 items-center gap-1.5 text-[11.5px] font-semibold whitespace-nowrap text-muted min-[1760px]:flex">
        <Move className="size-[15px]" /> Drag to move · snaps into place · tables can&apos;t overlap
      </span>
    </div>
  );
}

/** Label over each table while editing. */
export function EditLabel({ t, isNew, selected, dragging, fits, onTurn, onCopy, onRemove }: {
  t: { table: number; seats: number };
  isNew: boolean;
  selected: boolean;
  dragging: boolean;
  fits: boolean;
  onTurn: () => void;
  onCopy: () => void;
  onRemove: () => void;
}) {
  const stop = (fn: () => void) => ({
    onPointerDown: (e: React.PointerEvent) => e.stopPropagation(),
    onClick: (e: React.MouseEvent) => {
      e.stopPropagation();
      fn();
    },
  });
  return (
    <div className="relative mb-[-6px] flex flex-col items-center">
      {selected && !dragging && (
        <div className="absolute bottom-full mb-2.5 flex animate-[pop-in_.25s_backwards] gap-0.5 rounded-xl bg-ink p-[3px] shadow-[0_12px_26px_rgb(20_20_20/0.28)]">
          <button type="button" {...stop(onTurn)} className="flex h-7 items-center gap-1 rounded-[9px] px-2.5 text-[11px] font-extrabold whitespace-nowrap text-white/90 hover:bg-white/15">
            <RotateCw className="size-3.5" /> Turn
          </button>
          <button type="button" {...stop(onCopy)} className="flex h-7 items-center gap-1 rounded-[9px] px-2.5 text-[11px] font-extrabold whitespace-nowrap text-white/90 hover:bg-white/15">
            <Copy className="size-3.5" /> Copy
          </button>
          <button type="button" {...stop(onRemove)} className="flex h-7 items-center gap-1 rounded-[9px] px-2.5 text-[11px] font-extrabold whitespace-nowrap text-[#ffb08f] hover:bg-white/15">
            <Trash2 className="size-3.5" /> Remove
          </button>
          <i className="absolute -bottom-[5px] left-1/2 size-2.5 -translate-x-1/2 rotate-45 rounded-[2px] bg-ink" />
        </div>
      )}
      <span
        className={`relative inline-flex h-[30px] items-center gap-1.5 rounded-full pr-3 pl-1.5 text-[11.5px] font-extrabold whitespace-nowrap transition ${
          dragging ? "bg-ink text-white shadow-[0_14px_30px_rgb(20_20_20/0.3)]" : "bg-white shadow-[0_6px_16px_rgb(20_20_20/0.1)] hover:-translate-y-0.5"
        } ${selected && !dragging ? "ring-[2.5px] ring-ink-text" : ""}`}
      >
        {dragging ? <Move className="ml-1 size-3.5" /> : <GripVertical className="size-3.5 text-[#b8b8b0]" />}
        <span className={`grid h-[22px] min-w-[22px] place-items-center rounded-full px-1.5 text-[11px] ${dragging ? "bg-white text-ink-text" : isNew ? "bg-leaf-500 text-white" : "bg-ink text-white"}`}>T{t.table}</span>
        {t.seats} seats
        {isNew && !dragging && <em className="absolute -top-2.5 -right-2.5 rounded-full border-2 border-white bg-leaf-500 px-1.5 py-px text-[9px] font-extrabold text-white not-italic">NEW</em>}
      </span>
      {dragging && (
        <span className={`mt-1.5 flex h-6 items-center gap-1 rounded-full px-2.5 text-[11px] font-extrabold whitespace-nowrap text-white ${fits ? "bg-leaf-500" : "bg-spice"}`}>
          {fits ? <><Check className="size-3" strokeWidth={3.5} /> Fits here</> : <><X className="size-3" strokeWidth={3.5} /> Too close to another table</>}
        </span>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Right panel while editing                                           */
/* ------------------------------------------------------------------ */

const chip = (on: boolean) =>
  `flex h-[38px] items-center justify-center gap-1.5 rounded-xl text-[12.5px] font-extrabold whitespace-nowrap transition ${on ? "bg-ink text-white" : "bg-surface text-ink-text/70 hover:bg-leaf-50 hover:text-ink-text"}`;

export function TableSettings({ t, live, rooms, dirty, onNumber, onSeats, onRoom, onTurn, onRemove, onDone }: {
  t: DraftTable;
  live: CounterTable | undefined;
  rooms: FloorRoom[];
  dirty: boolean;
  onNumber: (n: number) => boolean;
  onSeats: (n: number) => void;
  onRoom: (id: string) => void;
  onTurn: (turn: Turn) => void;
  onRemove: () => void;
  onDone: () => void;
}) {
  const [num, setNum] = useState(String(t.table));
  const [numFor, setNumFor] = useState(t.table);
  if (numFor !== t.table) {
    setNumFor(t.table);
    setNum(String(t.table));
  }
  const busy = busyTable(live);
  const room = rooms.find((r) => r.id === t.room)?.name ?? "";
  const status = live?.status ?? "free";
  const fp = footprint(t.seats, t.turn);

  return (
    <>
      <div className="flex items-center gap-2 px-1">
        <h2 className="text-[17px] font-extrabold tracking-tight">Table settings</h2>
        {dirty && <span className="ml-auto rounded-full bg-[#fff4ec] px-2.5 py-1 text-[11px] font-extrabold text-[#c8582c]">Not saved yet</span>}
      </div>

      <div key={t.table} className="relative h-[210px] shrink-0 animate-[pop-in_.35s_backwards] overflow-hidden rounded-[20px] bg-[radial-gradient(320px_200px_at_50%_62%,#fff_0%,#fdf3e2_45%,#f4ecdf_100%)] 2xl:h-[240px]">
        <TableStage seats={t.seats} status={status} occupied={status !== "free"} turn={0} glow={false} />
        <span className="absolute top-3 left-3 flex h-[30px] items-center gap-2 rounded-full bg-white pr-3 pl-2.5 text-[12px] font-extrabold shadow-soft">
          <i className="size-2.5 rounded-full bg-leaf-500 shadow-[0_0_0_4px_color-mix(in_srgb,var(--color-leaf-500)_22%,transparent)]" />
          {t.isNew ? "New table" : busy ? "Guests here now" : "On the floor"}
        </span>
        <span className="absolute top-3 right-3 flex h-[30px] items-center rounded-full bg-white/75 px-3 text-[11.5px] font-bold">{room}</span>
        <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-b from-transparent to-white/85" />
        <div className="absolute bottom-3 left-4">
          <b className="block text-[28px] leading-none font-extrabold tracking-tight">Table {t.table}</b>
          <p className="mt-1 text-[12px] font-semibold text-ink-text/60">{t.seats} seats · {fp.w.toFixed(1)} × {fp.d.toFixed(1)} m with walkway</p>
        </div>
      </div>

      <div className="no-scrollbar flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-1 pt-1">
        <Field label="Table number">
          {t.isNew ? (
            <form
              className="flex items-center gap-2.5"
              onSubmit={(e) => {
                e.preventDefault();
                if (!onNumber(Number(num))) setNum(String(t.table));
              }}
            >
              <span className="flex h-10 w-[96px] items-center rounded-xl border-[1.5px] border-ink-text px-3 text-[16px] font-extrabold focus-within:ring-2 focus-within:ring-leaf-500/40">
                <span className="mr-0.5 text-muted">T</span>
                <input
                  inputMode="numeric"
                  value={num}
                  onChange={(e) => setNum(e.target.value.replace(/\D/g, "").slice(0, 3))}
                  onBlur={() => num !== String(t.table) && !onNumber(Number(num)) && setNum(String(t.table))}
                  aria-label="Table number"
                  className="w-full min-w-0 bg-transparent outline-none"
                />
              </span>
              <small className="text-[11px] font-semibold text-muted">Next free number — you can change it</small>
            </form>
          ) : (
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-[96px] items-center rounded-xl bg-surface px-3 text-[16px] font-extrabold"><span className="mr-0.5 text-muted">T</span>{t.table}</span>
              <small className="text-[11px] font-semibold text-muted">The number is in its printed QR, so it stays</small>
            </div>
          )}
        </Field>

        <Field label="Seats">
          <div className="flex gap-1.5">
            {[2, 4, 6, 8].map((n) => (
              <button key={n} type="button" onClick={() => onSeats(n)} className={`${chip(t.seats === n)} w-[46px] shrink-0`}>
                {n}
              </button>
            ))}
            <div className={`flex h-[38px] flex-1 items-center justify-between rounded-xl border-[1.5px] px-1.5 ${[2, 4, 6, 8].includes(t.seats) ? "border-line" : "border-ink-text"}`}>
              <button type="button" onClick={() => onSeats(Math.max(1, t.seats - 1))} aria-label="One seat less" className="grid size-[26px] place-items-center rounded-lg bg-surface hover:bg-line">
                <Minus className="size-3.5" />
              </button>
              <span className="text-[12.5px] font-extrabold">{[2, 4, 6, 8].includes(t.seats) ? <span className="text-muted">Other</span> : `${t.seats} seats`}</span>
              <button type="button" onClick={() => onSeats(Math.min(40, t.seats + 1))} aria-label="One seat more" className="grid size-[26px] place-items-center rounded-lg bg-surface hover:bg-line">
                <Plus className="size-3.5" />
              </button>
            </div>
          </div>
        </Field>

        {rooms.length > 1 && (
          <Field label="Room">
            <div className="flex flex-wrap gap-1.5">
              {rooms.map((r) => (
                <button key={r.id} type="button" onClick={() => onRoom(r.id)} className={`${chip(t.room === r.id)} flex-1 px-3`}>
                  {r.name}
                </button>
              ))}
            </div>
          </Field>
        )}

        <Field label="Turn">
          <div className="flex gap-1.5">
            {([0, 90] as Turn[]).map((turn) => (
              <button key={turn} type="button" onClick={() => onTurn(turn)} className={`${chip(t.turn === turn)} flex-1`}>
                <svg width="18" height="14" viewBox="0 0 30 22" aria-hidden="true" fill="currentColor">
                  {turn === 0 ? (
                    <><rect x="7" y="7" width="16" height="8" rx="2" /><rect x="7" y="1" width="16" height="4" rx="2" opacity=".45" /><rect x="7" y="17" width="16" height="4" rx="2" opacity=".45" /></>
                  ) : (
                    <><rect x="11" y="3" width="8" height="16" rx="2" /><rect x="5" y="3" width="4" height="16" rx="2" opacity=".45" /><rect x="21" y="3" width="4" height="16" rx="2" opacity=".45" /></>
                  )}
                </svg>
                {turn === 0 ? "Along the row" : "Across"}
              </button>
            ))}
          </div>
        </Field>

        <div className="flex items-center gap-3 rounded-2xl bg-leaf-50 p-2.5">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white text-leaf-600">
            <QrCode className="size-6" />
          </span>
          <div className="min-w-0">
            <b className="block text-[12.5px] font-extrabold">{t.isNew ? `QR for Table ${t.table} is made when you save` : "Moving this table keeps its QR"}</b>
            <small className="text-[10.5px] font-semibold text-muted">{t.isNew ? "Print it afterwards from Tables & QR" : "No need to reprint the card"}</small>
          </div>
        </div>
      </div>

      <div className="grid shrink-0 grid-cols-[1fr_1.3fr] gap-2">
        <button
          type="button"
          onClick={onRemove}
          disabled={busy}
          title={busy ? "Settle the bill first" : undefined}
          className="flex h-[46px] items-center justify-center gap-1.5 rounded-[14px] border-[1.5px] border-[#f6d3c4] bg-white text-[13.5px] font-extrabold text-[#d9582a] transition hover:bg-[#fff4ec] disabled:opacity-45"
        >
          <Trash2 className="size-[15px]" /> Remove table
        </button>
        <button type="button" onClick={onDone} className="flex h-[46px] items-center justify-center gap-1.5 rounded-[14px] bg-ink text-[13.5px] font-extrabold text-white transition hover:bg-ink-soft">
          <Check className="size-[15px]" strokeWidth={3} /> Done
        </button>
      </div>
      <p className="-mt-1 shrink-0 text-center text-[10px] font-semibold text-muted">
        {busy ? "Guests are at this table — it can move, but can't be removed until the bill is settled" : "Changes go live when you press Save layout"}
      </p>
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <span className="mb-1.5 block px-0.5 text-[11.5px] font-extrabold text-ink-text/55">{label}</span>
      {children}
    </div>
  );
}

/** Right panel while editing with no table picked. */
export function EditHints({ room, tables, seats }: { room: string; tables: number; seats: number }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
      <span className="grid size-16 place-items-center rounded-3xl bg-leaf-50 text-leaf-600">
        <Pencil className="size-7" />
      </span>
      <h2 className="text-[18px] font-extrabold tracking-tight">Editing the floor</h2>
      <p className="text-[13px] leading-relaxed font-medium text-muted">
        {room} has {tables} {tables === 1 ? "table" : "tables"} · {seats} seats.
        <br />Drag a table to move it, tap it to change its seats, room or turn, or add a new one from the bar above.
      </p>
      <ul className="mt-1 grid w-full gap-2 text-left text-[12.5px] font-semibold">
        {["Tables snap into place and can't overlap", "Moving a table never changes its QR", "Nothing changes for guests until you save"].map((s) => (
          <li key={s} className="flex items-center gap-2 rounded-2xl bg-surface px-3 py-2.5">
            <Check className="size-4 shrink-0 text-leaf-600" strokeWidth={3} /> {s}
          </li>
        ))}
      </ul>
    </div>
  );
}
