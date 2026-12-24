"use client";

import Image from "next/image";
import { Check, ChefHat, Flame, HandPlatter, MapPin, MousePointerClick, StickyNote } from "lucide-react";
import type { CounterOrder, CounterTable, PayMethod, PaymentSplit } from "@/lib/api-types";
import type { PaymentSettings } from "@/lib/payments";
import type { ShopReceiptSettings } from "@/lib/restaurant";
import { SettleCard } from "./SettleCard";
import { TableStage } from "./TableStage";
import { STATUS, ago, requestLabel, rupees } from "./status";

const clock = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit" });
const DISH_PILL: Record<CounterOrder["status"], { label: string; cls: string }> = {
  new: { label: "New", cls: "bg-[#e4eef9] text-[#3d7cc0]" },
  cooking: { label: "Cooking", cls: "bg-[#fcefd6] text-[#a56d0a]" },
  ready: { label: "Ready", cls: "bg-[#dcf4f3] text-[#0f7f7f]" },
  served: { label: "Served", cls: "bg-leaf-100 text-leaf-600" },
};

/** Right panel: the picked table up close, its order, and the bill (SettleCard). */
export function FocusPanel({ t, room, shop, payments, menu, now, onPay, onCleaned, onAction }: {
  t: CounterTable | null;
  room: string | null;
  shop: ShopReceiptSettings;
  /** how the shop takes money (methods, UPI ID, test or real) */
  payments: PaymentSettings;
  /** orderable dishes, for adding items from the bill's Orders window */
  menu: { id: string; name: string; price: number }[];
  now: number;
  onPay: (table: number, method: PayMethod, splits?: PaymentSplit[]) => Promise<void>;
  onCleaned: (table: number) => Promise<void>;
  onAction: (payload: Record<string, unknown>, done?: string) => Promise<void>;
}) {
  if (!t) {
    return (
      <>
        <div className="relative h-[clamp(120px,19vh,250px)] min-h-[100px] shrink overflow-hidden rounded-[20px] bg-[radial-gradient(320px_200px_at_50%_62%,#fff_0%,#fdf3e2_45%,#f4ecdf_100%)]">
          <TableStage seats={4} status="free" occupied={false} />
          <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-b from-transparent to-white/85" />
        </div>
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
          <MousePointerClick className="size-7 text-leaf-600" />
          <b className="text-[16px] font-extrabold">Pick a table</b>
          <p className="text-[12.5px] font-medium text-muted">Tap any table on the floor to see its order and settle the bill here.</p>
        </div>
        <SettleCard t={null} shop={shop} payments={payments} menu={menu} now={now} onPay={onPay} onCleaned={onCleaned} onAction={onAction} />
      </>
    );
  }

  const s = STATUS[t.status];
  const busy = t.status !== "free";
  const rounds = new Set(t.dishes.map((d) => d.round)).size;
  const steps: { label: string; at: number | null; icon: React.ReactNode }[] = [
    { label: "Ordered", at: t.timeline.ordered, icon: <Check className="size-3.5" strokeWidth={3.4} /> },
    { label: "Cooking", at: t.timeline.cooking, icon: <Flame className="size-3.5" /> },
    { label: "Ready", at: t.timeline.ready, icon: <ChefHat className="size-3.5" /> },
    { label: "Served", at: t.timeline.served, icon: <HandPlatter className="size-3.5" /> },
  ];
  const done = steps.filter((x) => x.at).length;
  const nowStep = t.status === "ordered" ? 1 : t.status === "cooking" ? 2 : t.status === "ready" ? 3 : -1;

  return (
    <>
      <div key={t.table} className="relative h-[clamp(120px,19vh,250px)] min-h-[100px] shrink animate-[pop-in_.35s_backwards] overflow-hidden rounded-[20px] bg-[radial-gradient(320px_200px_at_50%_62%,#fff_0%,#fdf3e2_45%,#f4ecdf_100%)]">
        <TableStage seats={t.seats ?? 4} status={t.status} occupied={busy} turn={0} />
        <span className="absolute top-3 left-3 flex h-[30px] items-center gap-2 rounded-full bg-white pr-3 pl-2.5 text-[12px] font-extrabold shadow-soft">
          <i className="size-2.5 rounded-full" style={{ background: s.color, boxShadow: `0 0 0 4px ${s.color}38` }} />
          {t.requests.length ? requestLabel(t.requests.at(-1)!.kind) : s.label}
        </span>
        {room && (
          <span className="absolute top-3 right-3 flex h-[30px] items-center gap-1.5 rounded-full bg-white/75 px-3 text-[11.5px] font-bold">
            <MapPin className="size-3.5" /> {room}
          </span>
        )}
        <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-b from-transparent to-white/90" />
        <div className="absolute bottom-3 left-4">
          <b className="block text-[30px] leading-none font-extrabold tracking-tight">Table {t.table}</b>
          <p className="mt-1 text-[12px] font-semibold text-ink-text/60">
            {t.seats ? `${t.seats} seats · ` : ""}
            {t.status === "free" ? "Ready for guests" : `${s.short} ${ago(now - t.since)}`}
            {t.customerName && t.rounds > 0 && t.customerName !== "Dine In Guest" ? ` · ${t.customerName}` : ""}
          </p>
        </div>
      </div>

      {t.rounds > 0 ? (
        <>
          <ol className="relative mx-1 mt-1 grid shrink-0 grid-cols-4">
            <span className="absolute top-3 right-[12%] left-[12%] h-[3px] rounded bg-surface" />
            <span className="absolute top-3 left-[12%] h-[3px] rounded bg-leaf-500 transition-[width] duration-700" style={{ width: `${(Math.max(0, done - 1) / 3) * 76}%` }} />
            {steps.map((x, i) => {
              const isNow = i === nowStep && !x.at;
              return (
                <li key={x.label} className="relative z-10 text-center">
                  <i
                    className={`mx-auto mb-1 grid size-[26px] place-items-center rounded-full border-2 not-italic ${x.at ? "border-leaf-500 bg-leaf-500 text-white" : isNow ? "animate-pulse border-white text-white" : "border-line bg-white text-muted"}`}
                    style={isNow ? { background: s.color, boxShadow: `0 0 0 4px ${s.color}40` } : undefined}
                  >
                    {x.at || isNow ? x.icon : null}
                  </i>
                  <small className="block text-[11px] font-extrabold">{x.label}</small>
                  <em className="text-[10px] font-semibold text-muted not-italic">{x.at ? clock.format(new Date(x.at)) : isNow ? "next" : "—"}</em>
                </li>
              );
            })}
          </ol>

          <div className="mx-1 mt-1 flex shrink-0 items-center gap-2">
            <h3 className="shrink-0 text-[15px] font-extrabold">Order · {rounds} {rounds === 1 ? "round" : "rounds"}</h3>
            <small className="truncate text-[11.5px] font-semibold text-muted">
              {t.activeRounds.map((r) => `#${r.code}`).join(" · ")} · {t.items} items
            </small>
            <b className="ml-auto shrink-0 text-[13px] font-extrabold">{rupees(t.total)}</b>
          </div>
          <div className="no-scrollbar mx-1 min-h-[96px] flex-1 overflow-y-auto">
            {t.dishes.map((d, i) => (
              <div key={d.id} style={{ "--i": i } as React.CSSProperties} className="rise flex items-center gap-2.5 border-b border-dashed border-line py-1">
                <span className="relative size-9 shrink-0 overflow-hidden rounded-xl bg-surface">
                  <Image src={d.image} alt="" fill sizes="36px" unoptimized={d.image.startsWith("/api/")} className="object-cover" />
                </span>
                <div className="min-w-0">
                  <b className="block truncate text-[13px] font-extrabold">{d.name}</b>
                  <small className="text-[11px] font-semibold text-muted">× {d.qty} · round {d.round}</small>
                </div>
                <span className={`ml-auto shrink-0 rounded-full px-2.5 py-1 text-[10.5px] font-extrabold ${DISH_PILL[d.status].cls}`}>{DISH_PILL[d.status].label}</span>
                <span className="w-[52px] shrink-0 text-right text-[13px] font-extrabold">{rupees(d.price * d.qty)}</span>
              </div>
            ))}
            {t.notes.map((n, i) => (
              <div key={i} className="mt-2 flex items-start gap-2 rounded-2xl bg-[#fff4ec] px-3 py-2 text-[11.5px] font-semibold text-ink-text/80">
                <StickyNote className="mt-px size-[15px] shrink-0 text-spice" />
                <span>
                  <b className="font-extrabold text-ink-text">Note:</b> {n}
                </span>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-1.5 px-6 text-center">
          <b className="text-[15px] font-extrabold">{t.status === "seated" ? "Guests are looking at the menu" : "Nothing ordered yet"}</b>
          <p className="text-[12.5px] font-medium text-muted">Orders from this table&apos;s QR show up here as they come in.</p>
        </div>
      )}

      <div className="shrink-0">
        <SettleCard t={t} shop={shop} payments={payments} menu={menu} now={now} onPay={onPay} onCleaned={onCleaned} onAction={onAction} />
      </div>
    </>
  );
}
