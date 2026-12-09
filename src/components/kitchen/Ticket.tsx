"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { Check, Flame, Printer, RotateCcw, ShoppingBag, StickyNote, X } from "lucide-react";
import type { KitchenTicket } from "@/lib/api-types";
import type { StationId } from "@/lib/stations";
import { mmss } from "@/lib/use-live";

/** An action on this ticket — one kitchen section's part of an order. */
type Act = (action: string, t: KitchenTicket, itemId?: string) => void;

const MIN = 60_000;

/** Timer text + colour for a ticket at `now`. */
function timerOf(t: KitchenTicket, now: number) {
  if (t.status === "new") {
    const waited = now - t.placedAt;
    return { text: mmss(waited), sub: "waiting", tone: waited > 6 * MIN ? "late" : waited > 3 * MIN ? "warn" : "new" } as const;
  }
  if (t.status === "cooking") {
    const cooking = now - (t.acceptedAt ?? now);
    const over = cooking - t.targetMs;
    if (over > 0) return { text: mmss(cooking), sub: `${Math.ceil(over / MIN)} min late`, tone: "late" } as const;
    return { text: mmss(cooking), sub: `of ${mmss(t.targetMs)}`, tone: cooking > t.targetMs * 0.8 ? "warn" : "ok" } as const;
  }
  const waiting = now - (t.readyAt ?? now);
  return { text: mmss(waiting), sub: "on the pass", tone: waiting > 5 * MIN ? "late" : waiting > 2 * MIN ? "warn" : "ok" } as const;
}

const TONE = {
  new: "bg-surface text-ink-text",
  ok: "bg-leaf-100 text-leaf-600",
  warn: "bg-[#fdf5e1] text-[#b07a00]",
  late: "bg-[#fdecea] text-nonveg",
} as const;

const timeFmt = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit" });

export function Ticket({
  t, now, station, sections, busy, act, fresh, waiterName,
}: {
  t: KitchenTicket;
  now: number;
  station: StationId | "all";
  /** how many kitchen sections the shop has (one kitchen = no section names on tickets) */
  sections: number;
  busy: boolean;
  act: Act;
  fresh: boolean;
  waiterName: string;
}) {
  const [confirmCancel, setConfirmCancel] = useState(false);
  const timer = timerOf(t, now);
  const mine = station === "all" ? t.items : t.items.filter((i) => i.station === station);
  const done = mine.filter((i) => i.doneAt).length;
  const late = timer.tone === "late";

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 16, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ type: "spring", stiffness: 380, damping: 30 }}
      className={`rounded-[24px] border-2 p-3.5 shadow-soft transition-[box-shadow,translate,border-color] duration-300 hover:-translate-y-0.5 hover:shadow-lift ${
        t.status === "ready" ? "bg-leaf-50" : "bg-white"
      } ${late ? "border-nonveg" : fresh ? "border-ink-text" : "border-transparent"}`}
    >
      {/* head */}
      <div className="flex items-center gap-2.5">
        <div className={`grid size-[46px] shrink-0 place-items-center rounded-2xl text-[17px] font-extrabold text-white ${t.status === "ready" ? "bg-leaf-500" : "bg-ink"}`}>
          {t.takeaway !== null ? `#${t.takeaway}` : `T${t.table}`}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14.5px] font-extrabold">
            {t.takeaway !== null && (
              <span className="mr-1.5 inline-flex items-center gap-1 rounded-full bg-peach px-2 py-0.5 align-[1px] text-[10.5px] font-extrabold">
                <ShoppingBag className="size-3" /> Takeaway
              </span>
            )}
            Order #{t.code}
            {t.round > 1 && <span className="font-semibold text-muted"> · round {t.round}</span>}
            {fresh && <span className="ml-1.5 animate-pulse rounded-full bg-leaf-500 px-1.5 py-0.5 align-[2px] text-[10px] text-white">NEW</span>}
          </p>
          <p className="truncate text-[11.5px] font-semibold text-muted">
            {station === "all" && sections > 1 && <b className="font-extrabold text-ink-text/70">{t.stationName} · </b>}
            {!t.cook && t.status === "ready"
              ? "No cooking — hand it out"
              : t.status === "new"
                ? `Placed ${timeFmt.format(t.placedAt)}${t.by ? ` · by ${t.by}` : ""}`
                : t.status === "cooking"
                  ? `Started ${timeFmt.format(t.acceptedAt!)} · target ${Math.round(t.targetMs / MIN)} min`
                  : `Ready at ${timeFmt.format(t.readyAt!)}`}
          </p>
        </div>
        <div className={`rounded-xl px-2.5 py-1.5 text-right leading-tight tabular-nums ${TONE[timer.tone]}`}>
          <b className="block text-[15px] font-extrabold">{timer.text}</b>
          <small className="block text-[10px] font-bold opacity-80">{timer.sub}</small>
        </div>
      </div>

      {t.note && (
        <p className="mt-2.5 flex items-start gap-1.5 rounded-xl bg-[#fff0e8] px-3 py-2 text-[12px] font-bold text-spice">
          <StickyNote className="mt-px size-3.5 shrink-0" /> {t.note}
        </p>
      )}

      {/* dishes */}
      <ul className="mt-2.5 space-y-1.5">
        {t.items.map((it) => {
          const other = station !== "all" && it.station !== station;
          const isDone = Boolean(it.doneAt);
          const canTick = !other && t.status !== "ready";
          return (
            <li key={it.id}>
              <button
                type="button"
                disabled={!canTick || busy}
                onClick={() => act("toggle-item", t, it.id)}
                className={`flex w-full items-center gap-2.5 rounded-[14px] px-2.5 py-2 text-left transition-colors ${
                  other
                    ? "bg-surface/60 opacity-40"
                    : t.status === "ready"
                      ? "bg-white"
                      : isDone
                        ? "bg-leaf-50"
                        : station !== "all"
                          ? "bg-surface ring-1 ring-ink-text/12 hover:bg-[#efefea]"
                          : "bg-surface hover:bg-[#efefea]"
                }`}
                aria-label={`${isDone ? "Undo" : "Mark done"}: ${it.qty} × ${it.name}`}
              >
                <span className="grid h-[30px] min-w-[30px] place-items-center rounded-[10px] bg-white text-[14px] font-extrabold">{it.qty}</span>
                <span className="min-w-0 flex-1">
                  <span className={`flex items-center gap-1.5 text-[14px] font-bold ${isDone && t.status !== "ready" ? "text-ink-text/45 line-through" : ""}`}>
                    <VegMark veg={it.isVeg} /> <span className="truncate">{it.name}</span>
                  </span>
                  {isDone && !other && t.status === "cooking" && (
                    <span className="block text-[11px] font-semibold text-muted">Done {timeFmt.format(it.doneAt!)}</span>
                  )}
                </span>
                {t.status !== "new" && !other && (
                  <span
                    className={`grid size-7 shrink-0 place-items-center rounded-full border-2 ${
                      isDone ? "border-leaf-500 bg-leaf-500 text-white" : "border-dashed border-spice bg-white"
                    }`}
                  >
                    {isDone && <Check className="size-3.5" strokeWidth={3.5} />}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>

      {/* actions */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {t.status === "new" && (
          <>
            <button type="button" disabled={busy} onClick={() => act("start", t)} className="group flex h-[44px] min-w-[140px] flex-1 items-center justify-center gap-2 rounded-full bg-ink text-[13.5px] font-bold text-white hover:bg-ink-soft hover:shadow-nav disabled:opacity-60">
              <Flame className="size-[18px] transition-transform duration-300 group-hover:scale-125 group-hover:-rotate-12" /> Start cooking
            </button>
          </>
        )}
        {t.status === "cooking" && (
          <>
            <div className="min-w-[120px] flex-1">
              <span className="mb-1 block text-[11px] font-bold text-muted">{done} of {mine.length} dishes ready</span>
              <div className="h-1.5 overflow-hidden rounded-full bg-surface">
                <motion.div className="h-full rounded-full bg-spice" animate={{ width: `${mine.length ? (done / mine.length) * 100 : 0}%` }} />
              </div>
            </div>
            {/* only this section's dishes on this card — other sections' dishes are on their own cards */}
            <button
              type="button"
              disabled={busy}
              onClick={() => act("all-ready", t)}
              title={`Mark these ${t.stationName} dishes ready`}
              className="h-[44px] rounded-full bg-leaf-500 px-4 text-[13.5px] font-bold text-white hover:bg-leaf-600 hover:shadow-[0_8px_20px_color-mix(in_srgb,var(--color-leaf-500)_40%,transparent)] disabled:opacity-60"
            >
              Mark ready
            </button>
          </>
        )}
        {t.status === "ready" && (
          <>
            {t.takeaway !== null ? (
              <span className="flex items-center gap-2 rounded-full bg-white py-1.5 pr-3 pl-1.5 text-[12px] font-bold text-leaf-600">
                <span className="grid size-6 place-items-center rounded-full bg-peach text-ink-text">
                  <ShoppingBag className="size-3.5" />
                </span>
                Counter notified
              </span>
            ) : (
              <span className="flex items-center gap-2 rounded-full bg-white py-1.5 pr-3 pl-1.5 text-[12px] font-bold text-leaf-600">
                <span className="grid size-6 place-items-center rounded-full bg-peach text-[10px] font-extrabold text-ink-text">
                  {waiterName.split(" ").map((w) => w[0]).join("").slice(0, 2)}
                </span>
                {waiterName.split(" ")[0]} notified
              </span>
            )}
            <button type="button" disabled={busy} onClick={() => act("picked", t)} className="h-[44px] min-w-[110px] flex-1 rounded-full border-[1.5px] border-ink-text/12 bg-white text-[13.5px] font-bold hover:border-ink-text hover:bg-ink hover:text-white disabled:opacity-60">
              {t.takeaway !== null ? "Handed over" : "Picked up"}
            </button>
            <button type="button" disabled={busy} onClick={() => act("back-to-cooking", t)} title="Send back to cooking" aria-label="Send back to cooking" className="group grid size-[44px] shrink-0 place-items-center rounded-full bg-white hover:bg-surface">
              <RotateCcw className="size-[17px] transition-transform duration-500 group-hover:-rotate-180" />
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => printKOT(t)}
          title="Print KOT (Kitchen Order Ticket)"
          aria-label="Print KOT"
          className={`flex h-[44px] shrink-0 items-center gap-1.5 rounded-full px-3 text-[12px] font-extrabold ${t.status === "ready" ? "bg-white hover:bg-surface" : "bg-surface hover:bg-line"}`}
        >
          <Printer className="size-4" /> KOT
        </button>
        {t.status !== "ready" && (
          confirmCancel ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setConfirmCancel(false);
                act("cancel", t);
              }}
              onBlur={() => setConfirmCancel(false)}
              className="h-[44px] shrink-0 rounded-full bg-nonveg px-3.5 text-[12px] font-extrabold text-white disabled:opacity-60"
            >
              Confirm cancel?
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmCancel(true)}
              title={`Cancel these ${t.stationName} dishes`}
              aria-label={`Cancel these ${t.stationName} dishes`}
              className="grid size-[44px] shrink-0 place-items-center rounded-full bg-[#fdecea] text-nonveg hover:bg-nonveg hover:text-white disabled:opacity-60"
            >
              <X className="size-4" />
            </button>
          )
        )}
      </div>
    </motion.article>
  );
}

function VegMark({ veg }: { veg: boolean }) {
  return (
    <span className={`grid size-3 shrink-0 place-items-center rounded-[3px] border-[1.5px] ${veg ? "border-veg" : "border-nonveg"}`} aria-label={veg ? "Veg" : "Non-veg"}>
      {veg ? <span className="size-1.5 rounded-full bg-veg" /> : <span className="size-0 border-x-[3.5px] border-b-[6px] border-x-transparent border-b-nonveg" />}
    </span>
  );
}

/** Opens an 80mm Kitchen Order Ticket (KOT) print window — only this kitchen section's dishes. */
function printKOT(t: KitchenTicket) {
  const w = window.open("", "_blank", "width=360,height=620");
  if (!w) return;
  const esc = (s: string) => s.replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c]!);
  const rows = t.items
    .map(
      (i) => `<tr>
        <td style="font-size:18px;font-weight:800;padding:6px 8px 6px 0;vertical-align:top;width:44px">${i.qty}×</td>
        <td style="padding:6px 0;font-size:15px;font-weight:700">${esc(i.name)}</td>
      </tr>`,
    )
    .join("");
  w.document.write(`<!doctype html><html><head><meta charset="utf-8" /><title>KOT #${esc(t.code)} · ${esc(t.stationName)}</title>
  <style>@page{size:80mm auto;margin:4mm}body{width:72mm;margin:0 auto;font-family:"Courier New",monospace;color:#141414;padding:8px 4px}</style>
  </head><body>
    <div style="text-align:center;border-bottom:2px solid #141414;padding-bottom:6px;margin-bottom:8px">
      <div style="font-size:12px;font-weight:800;letter-spacing:1px">KITCHEN ORDER TICKET (KOT)</div>
      <div style="font-size:24px;font-weight:800;margin-top:2px">${t.takeaway !== null ? `TAKEAWAY #${t.takeaway}` : `TABLE ${t.table}`}</div>
      <div style="font-size:13px;font-weight:800;margin-top:4px;text-transform:uppercase">${esc(t.stationName)}</div>
    </div>
    <div style="font-size:11.5px;line-height:1.5;margin-bottom:8px">
      <div><b>KOT / Order:</b> #${esc(t.code)}${t.round > 1 ? ` (Round ${t.round})` : ""}</div>
      <div><b>Time:</b> ${timeFmt.format(t.placedAt)}</div>
      ${t.by ? `<div><b>Guest:</b> ${esc(t.by)}</div>` : ""}
    </div>
    ${t.note ? `<div style="border:2px solid #141414;padding:6px 8px;margin-bottom:8px;font-size:12px;font-weight:800">NOTE: ${esc(t.note)}</div>` : ""}
    <div style="border-top:1px dashed #666;border-bottom:1px dashed #666;padding:4px 0">
      <table style="width:100%;border-collapse:collapse">${rows}</table>
    </div>
    <div style="text-align:center;font-size:11px;margin-top:10px">-- END OF KOT --</div>
    <script>print();setTimeout(()=>close(),350)</script>
  </body></html>`);
  w.document.close();
}
