"use client";

import { Fragment, useCallback, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, ArrowRight, Check, Download, Globe, Loader2, Pencil, Plus, Printer, QrCode, RefreshCw, Smartphone, Trash2, Users, Wifi, X } from "lucide-react";
import { CountUp } from "@/components/ui/CountUp";
import { useLive, useServerNow } from "@/lib/use-live";
import type { TablesView } from "@/server/tables";
import { PageSkeleton, useCounterSignOut } from "./CounterShell";
import { PrintSheet, pageCss } from "./PrintSheet";
import { CARD_STYLES, QrSvg, TableCard, downloadQrPng, type CardData, type CardStyle } from "./QrCard";
import { STATUS, ago } from "./status";

type Row = TablesView["tables"][number];
type Dialog = { kind: "add" } | { kind: "edit"; table: number } | { kind: "new-code"; table: number } | null;

const KIND = {
  local: { label: "Only works on this laptop", cls: "bg-[#fcefd6] text-[#a56d0a]" },
  lan: { label: "Works for phones on the shop Wi-Fi", cls: "bg-leaf-100 text-leaf-600" },
  public: { label: "Phones can reach it", cls: "bg-leaf-100 text-leaf-600" },
} as const;

const bare = (url: string) => url.replace(/^https?:\/\//, "");

export function TablesScreen() {
  const onSignedOut = useCounterSignOut();
  const live = useLive<TablesView>("/api/counter/tables", 4000);
  const now = useServerNow(live.offset, 15_000);
  const v = live.data;
  const livePost = live.post;
  const [picked, setPicked] = useState<number | null>(null);
  const [style, setStyle] = useState<CardStyle>("stand");
  const [showWifi, setShowWifi] = useState(true);
  const [showSeats, setShowSeats] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [printing, setPrinting] = useState<number[] | null>(null);

  useEffect(() => {
    if (live.error === "Staff only") onSignedOut();
  }, [live.error, onSignedOut]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(id);
  }, [toast]);

  /** Sends an action; returns true if it worked. Errors become a toast. */
  const post = useCallback(
    async (payload: Record<string, unknown>, done?: string) => {
      try {
        await livePost("/api/counter/tables", payload);
        if (done) setToast(done);
        return true;
      } catch (e) {
        setToast(e instanceof Error ? e.message : "Something went wrong");
        return false;
      }
    },
    [livePost],
  );

  // print: render the sheet, set the paper size, open the print dialog, then mark the cards printed
  useEffect(() => {
    if (!printing) return;
    let cancelled = false;
    const css = document.createElement("style");
    css.textContent = pageCss(style);
    document.head.appendChild(css);
    (async () => {
      await document.fonts.ready;
      await new Promise((r) => setTimeout(r, 150));
      if (cancelled) return;
      window.print();
      css.remove();
      setPrinting(null);
      void post({ action: "printed", tables: printing }, `${printing.length === 1 ? `Table ${printing[0]} card` : `${printing.length} cards`} sent to the printer`);
    })();
    return () => {
      cancelled = true;
      css.remove();
    };
  }, [printing, style, post]);

  if (!v) {
    return <PageSkeleton error={live.error} cards={2} tiles={6} />;
  }

  const rows = v.tables;
  const shown = rows.find((t) => t.table === picked) ?? rows[0] ?? null;
  const seats = rows.reduce((n, t) => n + t.seats, 0);
  // Wi-Fi comes from Payments & Wi-Fi; with none shared there, the card shows the "order from your phone" line
  const cardOf = (t: Row): CardData => ({ ...t, restaurant: v.restaurant, logo: v.logo, wifi: v.wifi, showWifi: showWifi && Boolean(v.wifi.ssid), showSeats });
  const sheet = printing ? rows.filter((t) => printing.includes(t.table)).map(cardOf) : [];

  return (
    <>
      <div className="flex min-w-0 flex-1 overflow-hidden print:hidden">

        <main className="flex min-w-0 flex-1 flex-col gap-4 py-6 pr-6 pl-9">
          <header className="rise flex shrink-0 items-center gap-3.5">
            <div className="min-w-0">
              <h1 className="text-[25px] leading-tight font-extrabold tracking-tight">Tables &amp; QR codes</h1>
              <p className="mt-1 truncate text-[13.5px] font-medium text-muted">Every table gets its own QR code. Print the cards and put one on each table stand.</p>
            </div>
            <button type="button" data-tour="add-table" onClick={() => setDialog({ kind: "add" })} className="group ml-auto flex h-12 shrink-0 items-center gap-2 rounded-full bg-white px-6 text-[14.5px] font-extrabold shadow-soft hover:bg-surface hover:shadow-lift">
              <Plus className="size-[18px] transition-transform duration-300 group-hover:rotate-90" /> Add table
            </button>
            <button
              type="button"
              disabled={!rows.length}
              onClick={() => setPrinting(rows.map((t) => t.table))}
              className="flex h-12 shrink-0 items-center gap-2 rounded-full bg-ink px-6 text-[14.5px] font-extrabold whitespace-nowrap text-white hover:bg-ink-soft hover:shadow-nav disabled:opacity-50"
            >
              <Printer className="size-[18px]" /> Print all {rows.length} {rows.length === 1 ? "card" : "cards"}
            </button>
          </header>

          <section style={{ "--i": 1 } as CSSProperties} className="rise grid shrink-0 grid-cols-[minmax(0,1fr)_400px] gap-4 2xl:grid-cols-[minmax(0,1fr)_420px]">
            <AddressCard v={v} post={post} />
            <div className="grid grid-cols-2 gap-4">
              <Fact icon={<TableIcon />} label="Tables" value={rows.length} />
              <Fact icon={<Users className="size-[22px]" />} label="Seats in total" value={seats} />
            </div>
          </section>

          <section className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_400px] gap-4 2xl:grid-cols-[minmax(0,1fr)_420px]">
            {rows.length === 0 ? (
              <EmptyTables
                onAdd={() => setDialog({ kind: "add" })}
                onAddMany={async (count) => {
                  for (let n = 1; n <= count; n++) {
                    if (!(await post({ action: "add", table: n, seats: 4 }))) return;
                  }
                  setPicked(1);
                  setToast(`${count} tables added — print their cards`);
                }}
              />
            ) : (
            <div className="flex min-h-0 flex-col gap-3.5">
              <div className="-m-1.5 grid min-h-0 flex-1 auto-rows-min grid-cols-2 gap-3.5 overflow-y-auto p-1.5 xl:grid-cols-3">
                {rows.map((t, i) => (
                  <TableTile
                    key={t.table}
                    i={i + 2}
                    t={t}
                    logo={v.logo}
                    now={now}
                    active={shown?.table === t.table}
                    onPick={() => setPicked(t.table)}
                    onEdit={() => setDialog({ kind: "edit", table: t.table })}
                    onPrint={() => {
                      setPicked(t.table);
                      setPrinting([t.table]);
                    }}
                    onNewCode={() => setDialog({ kind: "new-code", table: t.table })}
                  />
                ))}
                <button
                  type="button"
                  onClick={() => setDialog({ kind: "add" })}
                  style={{ "--i": rows.length + 2 } as CSSProperties}
                  className="group rise lift grid min-h-[200px] place-items-center rounded-3xl border-2 border-dashed border-leaf-300 bg-leaf-50/40 text-center hover:border-leaf-500 hover:bg-leaf-50"
                >
                  <span>
                    <span className="mx-auto grid size-[52px] place-items-center rounded-full bg-white text-leaf-600 shadow-soft transition-transform duration-300 group-hover:scale-110">
                      <Plus className="size-6 transition-transform duration-300 group-hover:rotate-90" />
                    </span>
                    <b className="mt-3 block text-[16px] font-extrabold text-leaf-600">Add a table</b>
                    <small className="text-[12px] font-semibold text-muted">Number, seats — QR made instantly</small>
                  </span>
                </button>
              </div>
              <div className="rise flex shrink-0 items-start gap-3 rounded-[18px] bg-[#fff1ea] px-[18px] py-3 text-[12.5px] leading-snug font-medium text-ink-text/80">
                <AlertTriangle className="mt-0.5 size-5 shrink-0 text-spice" />
                <span>
                  <b className="font-extrabold text-ink-text">Each QR has a secret code.</b> Typing a table number in the browser won&apos;t work — only the printed QR does. If a QR gets
                  photographed or copied, press <b className="font-extrabold text-ink-text">New code</b>: the old one stops working at once, then print the new card.
                </span>
              </div>
            </div>
            )}

            {shown ? (
              <Preview
                d={cardOf(shown)}
                style={style}
                onStyle={setStyle}
                showWifi={showWifi}
                onWifi={setShowWifi}
                showSeats={showSeats}
                onSeats={setShowSeats}
                onPrint={() => setPrinting([shown.table])}
              />
            ) : (
              <SampleCard restaurant={v.restaurant} />
            )}
          </section>
        </main>
      </div>

      {printing && <PrintSheet style={style} cards={sheet} />}

      <AnimatePresence>
        {dialog && (
          <DialogShell key="dialog" onClose={() => setDialog(null)}>
            {dialog.kind === "add" && (
              <AddDialog
                next={Math.max(0, ...rows.map((t) => t.table)) + 1}
                onCancel={() => setDialog(null)}
                onAdd={async (table, seats) => {
                  if (await post({ action: "add", table, seats }, `Table ${table} added — print its card`)) {
                    setPicked(table);
                    setDialog(null);
                  }
                }}
              />
            )}
            {dialog.kind === "edit" && rows.some((t) => t.table === dialog.table) && (
              <EditDialog
                t={rows.find((t) => t.table === dialog.table)!}
                onCancel={() => setDialog(null)}
                onSave={async (seats) => {
                  if (await post({ action: "edit", table: dialog.table, seats }, `Table ${dialog.table} now has ${seats} seats`)) setDialog(null);
                }}
                onRemove={async () => {
                  if (await post({ action: "remove", table: dialog.table }, `Table ${dialog.table} removed — its QR no longer works`)) {
                    setPicked(null);
                    setDialog(null);
                  }
                }}
              />
            )}
            {dialog.kind === "new-code" && (
              <NewCodeDialog
                table={dialog.table}
                onCancel={() => setDialog(null)}
                onConfirm={async () => {
                  if (await post({ action: "new-code", table: dialog.table }, `Table ${dialog.table} has a new QR — print its card`)) {
                    setPicked(dialog.table);
                    setDialog(null);
                  }
                }}
              />
            )}
          </DialogShell>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            role="status"
            className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-ink px-5 py-3 text-[14px] font-bold text-white shadow-nav print:hidden"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

/* ------------------------------------------------------------------ */

/** A new restaurant has no tables yet: what this page is for, in three steps, and the way to start. */
function EmptyTables({ onAdd, onAddMany }: { onAdd: () => void; onAddMany: (count: number) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const steps = [
    { icon: <Plus className="size-14 text-leaf-500" strokeWidth={1.8} />, title: "1 · Add a table", text: "Its number and how many seats. You can add more any time." },
    { icon: <QrCode className="size-16" strokeWidth={1.4} />, title: "2 · Print its QR card", text: "Stand card, tent card or sticker — put it on the table." },
    { icon: <Smartphone className="size-14" strokeWidth={1.4} />, title: "3 · Guests scan & order", text: "Orders reach the counter and kitchen. Bills settle here." },
  ];
  return (
    <div style={{ "--i": 2 } as CSSProperties} className="rise flex min-h-0 flex-col overflow-y-auto rounded-3xl bg-white p-8 shadow-soft">
      <span className="w-fit rounded-full bg-leaf-50 px-3 py-1 text-[12px] font-extrabold text-leaf-600">New here? Start with your tables</span>
      <h2 className="mt-3 text-[24px] leading-tight font-extrabold tracking-tight">No tables yet — add one and its QR code is ready</h2>
      <p className="mt-1.5 max-w-[640px] text-[14px] leading-relaxed font-semibold text-muted">
        Every table gets its own QR card. Guests scan it with their phone camera, see your menu, order and pay — and the order comes straight to your counter and
        kitchen.
      </p>
      <div className="mt-6 grid grid-cols-[1fr_auto_1fr_auto_1fr] items-stretch gap-2">
        {steps.map((s, i) => (
          <Fragment key={s.title}>
            {i > 0 && <ArrowRight className="size-6 self-center text-leaf-300" />}
            <div className="rounded-[22px] bg-surface p-4">
              <div className="grid h-[120px] place-items-center rounded-2xl bg-white">{s.icon}</div>
              <b className="mt-3 block text-[15px] font-extrabold">{s.title}</b>
              <span className="mt-0.5 block text-[12.5px] leading-snug font-semibold text-muted">{s.text}</span>
            </div>
          </Fragment>
        ))}
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button type="button" onClick={onAdd} className="flex h-12 items-center gap-2 rounded-full bg-ink px-6 text-[14.5px] font-extrabold text-white hover:bg-ink-soft">
          <Plus className="size-[18px]" /> Add your first table
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await onAddMany(5);
            setBusy(false);
          }}
          className="flex h-12 items-center gap-2 rounded-full bg-surface px-6 text-[14.5px] font-extrabold hover:bg-line disabled:opacity-60"
        >
          {busy && <Loader2 className="size-4 animate-spin" />} Add 5 tables at once
        </button>
        <span className="text-[12px] font-semibold text-muted">4 seats each — change any table later</span>
      </div>
    </div>
  );
}

/** Before the first table: how a table's QR card will look (a sample, nothing to scan). */
function SampleCard({ restaurant }: { restaurant: string }) {
  return (
    <div style={{ "--i": 3 } as CSSProperties} className="rise flex flex-col rounded-3xl bg-white p-6 shadow-soft">
      <h2 className="text-[18px] font-extrabold">Card preview</h2>
      <p className="text-[12.5px] font-semibold text-muted">This is how a table&apos;s QR card will look</p>
      <div className="grid flex-1 place-items-center py-6">
        <div className="relative w-[250px] rounded-[22px] bg-gradient-to-b from-leaf-50 to-white to-40% p-6 text-center shadow-lift">
          <span className="absolute top-3 -right-2 rounded-full bg-ink px-2.5 py-1 text-[11px] font-extrabold text-white">Sample</span>
          <svg className="mx-auto size-8 text-leaf-600" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
            <path d="M6 34h36" />
            <path d="M10 34a14 14 0 0 1 28 0" />
            <path d="M24 14v-4M21 10h6" />
          </svg>
          <p className="mt-1.5 text-[11px] font-extrabold tracking-[0.2em]">{restaurant.toUpperCase()}</p>
          <p className="mt-3 text-[11px] font-extrabold tracking-[0.2em]">TABLE</p>
          <p className="text-[44px] leading-none font-extrabold">1</p>
          <div className="mx-auto mt-3 grid size-[140px] place-items-center rounded-2xl border-[3px] border-ink-text">
            <QrCode className="size-[100px] text-[#c9c9c4]" strokeWidth={1.3} />
          </div>
          <p className="mt-2.5 text-[13px] font-extrabold">Scan to order</p>
        </div>
      </div>
    </div>
  );
}

function TableIcon() {
  return (
    <svg className="size-[22px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
      <path d="M3 10h18M5 10v9M19 10v9M7 10V6h10v4" />
    </svg>
  );
}

function Fact({ icon, label, value }: { icon: ReactNode; label: string; value: number }) {
  return (
    <div className="group lift flex items-center gap-3.5 rounded-3xl bg-white px-5 shadow-soft">
      <span className="grid size-12 shrink-0 place-items-center rounded-full bg-gradient-to-br from-leaf-500 to-leaf-600 text-white transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6">{icon}</span>
      <span>
        <small className="block text-[12.5px] font-semibold text-muted">{label}</small>
        <b className="text-[24px] leading-tight font-extrabold">
          <CountUp value={value} />
        </b>
      </span>
    </div>
  );
}

/** Where every QR points to, with a warning if phones can't open it. */
function AddressCard({ v, post }: { v: TablesView; post: (p: Record<string, unknown>, done?: string) => Promise<boolean> }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const k = KIND[v.base.kind];
  const lan = v.suggestions[0];

  const save = async (url: string | null, done: string) => {
    setBusy(true);
    const ok = await post({ action: "base", url }, done);
    setBusy(false);
    if (ok) setEditing(false);
  };

  if (editing) {
    return (
      <form
        className="flex min-h-[82px] items-center gap-3 rounded-3xl bg-white px-5 py-3 shadow-soft"
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.trim()) void save(draft.trim(), "QR address changed — print all cards again");
        }}
      >
        <div className="min-w-0 flex-1">
          <label htmlFor="base-url" className="block text-[12px] font-semibold text-muted">
            Address phones should open <span className="text-spice">· changing it changes every QR — print all cards again</span>
          </label>
          <input
            id="base-url"
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="https://order.yourshop.in  or  http://192.168.1.20:3100"
            className="mt-1 h-10 w-full rounded-xl bg-surface px-3 text-[14.5px] font-bold outline-none focus:ring-2 focus:ring-leaf-500"
          />
        </div>
        {lan && lan !== v.base.url && (
          <button type="button" disabled={busy} onClick={() => setDraft(lan)} className="h-10 shrink-0 rounded-full bg-surface px-3.5 text-[12.5px] font-bold hover:bg-leaf-50">
            Shop Wi-Fi: {bare(lan)}
          </button>
        )}
        {v.base.fromSettings && (
          <button type="button" disabled={busy} onClick={() => save(null, "QR address reset — print all cards again")} className="h-10 shrink-0 rounded-full bg-surface px-3.5 text-[12.5px] font-bold hover:bg-leaf-50">
            Reset
          </button>
        )}
        <button type="button" aria-label="Cancel" onClick={() => setEditing(false)} className="grid size-10 shrink-0 place-items-center rounded-full bg-surface hover:bg-line">
          <X className="size-4" />
        </button>
        <button type="submit" disabled={busy || !draft.trim()} className="flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-ink px-4 text-[13px] font-extrabold text-white disabled:opacity-50">
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Save
        </button>
      </form>
    );
  }

  return (
    <div className="lift flex min-h-[82px] items-center gap-4 rounded-3xl bg-white px-5 py-3 shadow-soft">
      <span className="grid size-12 shrink-0 place-items-center rounded-full bg-leaf-50 text-leaf-600">
        <Globe className="size-6" />
      </span>
      <div className="min-w-0">
        <small className="block text-[12px] font-semibold text-muted">Every QR code opens</small>
        <div className="flex min-w-0 items-center gap-2.5">
          <b className="truncate text-[18px] font-extrabold tracking-tight">{v.base.url}</b>
          <span className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-bold whitespace-nowrap ${k.cls}`}>
            {v.base.kind === "local" ? <AlertTriangle className="size-3" /> : <Check className="size-3" strokeWidth={3.2} />} {k.label}
          </span>
        </div>
      </div>
      <div className="ml-auto hidden text-right text-[12px] leading-snug font-medium text-muted 2xl:block">
        {v.base.kind === "local" ? (
          <>
            Phones can&apos;t open this laptop&apos;s own address.
            {lan && (
              <>
                <br />
                Use the shop Wi-Fi address:{" "}
                <button type="button" onClick={() => save(lan, "QRs now use the shop Wi-Fi address — print all cards")} className="font-bold text-ink-text underline">
                  {bare(lan)}
                </button>
              </>
            )}
          </>
        ) : v.base.kind === "lan" ? (
          <>
            Phones must join the shop Wi-Fi first.
            <br />
            Going online? Set your website address here.
          </>
        ) : (
          lan && (
            <>
              Testing in the shop without the internet?
              <br />
              Use this laptop on the shop Wi-Fi: <span className="font-bold text-ink-text underline">{bare(lan)}</span>
            </>
          )
        )}
      </div>
      {v.base.kind === "local" && lan && (
        <button
          type="button"
          onClick={() => save(lan, "QRs now use the shop Wi-Fi address — print all cards")}
          className="ml-auto h-10 shrink-0 rounded-full bg-leaf-500 px-4 text-[13px] font-extrabold whitespace-nowrap text-white hover:bg-leaf-600 2xl:hidden"
        >
          Use shop Wi-Fi
        </button>
      )}
      <button
        type="button"
        onClick={() => {
          setDraft(v.base.kind === "local" && lan ? lan : v.base.url);
          setEditing(true);
        }}
        className={`h-10 shrink-0 rounded-full bg-white px-5 text-[13px] font-extrabold shadow-[0_0_0_1.5px_var(--color-line)] hover:bg-surface 2xl:ml-0 ${v.base.kind === "local" && lan ? "" : "ml-auto"}`}
      >
        Change
      </button>
    </div>
  );
}

function StatusPill({ t }: { t: Row }) {
  const s = STATUS[t.status];
  const bg = { free: "#f1f1ee", bill: "#fde9e0", cooking: "#fcefd6", ready: "#dcf4f3", eating: "#eef5e2", cleaning: "#efeafd" }[t.status as string] ?? "#e4eef9";
  return <Pill color={s.color} bg={bg} label={t.status === "bill" ? "Wants the bill" : s.short} />;
}

function Pill({ color, bg, label }: { color: string; bg: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11.5px] font-bold whitespace-nowrap" style={{ background: bg, color: color === "#b9b9b3" ? "#8b8b8b" : color }}>
      <i className="size-1.5 rounded-full" style={{ background: color }} />
      {label}
    </span>
  );
}

function TableTile({ t, logo, i, now, active, onPick, onEdit, onPrint, onNewCode }: {
  t: Row;
  logo?: string | null;
  i: number;
  now: number;
  active: boolean;
  onPick: () => void;
  onEdit: () => void;
  onPrint: () => void;
  onNewCode: () => void;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onPick}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && e.target === e.currentTarget && onPick()}
      aria-pressed={active}
      style={{ "--i": i } as CSSProperties}
      className={`group rise lift relative grid cursor-pointer grid-cols-[auto_minmax(0,1fr)] gap-x-3 rounded-3xl bg-white p-3.5 shadow-soft outline-none focus-visible:ring-2 focus-visible:ring-leaf-500 2xl:gap-x-4 2xl:p-4 ${active ? "ring-[3px] ring-ink-text" : "hover:ring-2 hover:ring-line"}`}
    >
      <div className="relative size-[84px] shrink-0 rounded-2xl bg-white p-1.5 shadow-[0_0_0_1.5px_var(--color-line)] transition-transform duration-300 group-hover:scale-[1.04] group-hover:-rotate-2 2xl:size-[100px]">
        <QrSvg text={t.url} className="size-full" />
        <span
          className={`absolute top-1/2 left-1/2 grid size-6 -translate-1/2 place-items-center overflow-hidden rounded-lg border-[3px] border-white 2xl:size-7 ${
            logo ? "bg-white" : "bg-leaf-500 text-white"
          }`}
        >
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element -- a data: URL the shop uploaded
            <img src={logo} alt="" className="size-full object-contain" />
          ) : (
            <svg className="size-3 2xl:size-3.5" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" aria-hidden="true">
              <path d="M6 34h36" />
              <path d="M10 34a14 14 0 0 1 28 0" />
            </svg>
          )}
        </span>
      </div>
      <div className="min-w-0 overflow-hidden">
        <b className="block truncate pr-8 text-[18px] leading-tight font-extrabold tracking-tight 2xl:text-[20px]">Table {t.table}</b>
        <small className="text-[12.5px] font-semibold text-muted">{t.seats} seats</small>
        <div className="mt-1.5">
          <StatusPill t={t} />
        </div>
        <div className="mt-1.5 flex items-center gap-2 text-[12.5px] font-semibold text-muted">
          <span className="hidden 2xl:inline">Code</span>
          <code title="Secret code in this table's QR" className="rounded-lg bg-surface px-2 py-0.5 font-mono text-[13px] font-bold tracking-wide text-ink-text">{t.code}</code>
        </div>
      </div>
      <p className={`col-span-2 mt-2.5 truncate text-[11.5px] font-semibold ${t.printedAt ? "text-muted" : "text-spice"}`}>
        {t.printedAt
          ? `Scanned ${t.scansToday} ${t.scansToday === 1 ? "time" : "times"} today`
          : `Not printed yet · new code ${ago(now - t.codeAt) === "just now" ? "just now" : `${ago(now - t.codeAt)} ago`}`}
      </p>
      <div className="col-span-2 mt-2 grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onPrint();
          }}
          className="flex h-9 items-center justify-center gap-1.5 rounded-full bg-ink text-[12.5px] font-extrabold text-white hover:bg-ink-soft"
        >
          <Printer className="size-3.5" /> Print
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onNewCode();
          }}
          className="group/new flex h-9 items-center justify-center gap-1.5 rounded-full bg-surface text-[12.5px] font-extrabold whitespace-nowrap hover:bg-line"
        >
          <RefreshCw className="size-3.5 transition-transform duration-500 group-hover/new:rotate-180" /> New code
        </button>
      </div>
      <button
        type="button"
        aria-label={`Edit table ${t.table}`}
        onClick={(e) => {
          e.stopPropagation();
          onEdit();
        }}
        className="absolute top-3.5 right-3.5 grid size-8 place-items-center rounded-full bg-surface text-ink-text/70 hover:bg-line hover:text-ink-text"
      >
        <Pencil className="size-3.5" />
      </button>
    </div>
  );
}

function Preview({ d, style, onStyle, showWifi, onWifi, showSeats, onSeats, onPrint }: {
  d: CardData;
  style: CardStyle;
  onStyle: (s: CardStyle) => void;
  showWifi: boolean;
  onWifi: (on: boolean) => void;
  showSeats: boolean;
  onSeats: (on: boolean) => void;
  onPrint: () => void;
}) {
  const size = CARD_STYLES.find((s) => s.id === style)!.size;
  // card size follows the space available (it's drawn in em)
  const font = {
    stand: "min(10px, calc(100cqh / 37), calc(100cqw / 28))",
    tent: "min(10px, calc(100cqh / 28), calc(100cqw / 38))",
    sticker: "min(13px, calc(100cqh / 23), calc(100cqw / 23))",
  }[style];
  return (
    <div style={{ "--i": 2 } as CSSProperties} className="rise flex min-h-0 flex-col rounded-3xl bg-white p-5 shadow-soft">
      <h2 className="flex items-baseline text-[18px] font-extrabold tracking-tight">
        Card preview <small className="ml-auto text-[12px] font-semibold text-muted">Table {d.table} · {size}</small>
      </h2>
      <div className="mt-3 grid grid-cols-3 gap-1 rounded-2xl bg-surface p-1">
        {CARD_STYLES.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={style === s.id}
            onClick={() => onStyle(s.id)}
            className={`relative h-9 rounded-xl text-[12.5px] font-bold ${style === s.id ? "text-ink-text" : "text-muted hover:text-ink-text"}`}
          >
            {style === s.id && <motion.span layoutId="card-style-pill" transition={{ type: "spring", stiffness: 500, damping: 36 }} className="absolute inset-0 rounded-xl bg-white shadow-soft" />}
            <span className="relative">{s.label}</span>
          </button>
        ))}
      </div>
      <div className="relative my-3.5 grid min-h-[160px] flex-1 place-items-center rounded-[20px] bg-[repeating-linear-gradient(45deg,#f3f4ef_0_12px,#eef0ea_12px_24px)] [container-type:size]">
        <div key={`${style}-${d.table}`} className="animate-[pop-in_.45s_backwards] shadow-[0_18px_40px_rgb(20_20_20/0.18)]" style={{ fontSize: font, borderRadius: style === "sticker" ? "2em" : "1.6em" }}>
          <TableCard style={style} d={d} />
        </div>
      </div>
      <Toggle
        label={d.wifi.ssid ? "Show free Wi-Fi on the card" : "Show free Wi-Fi (add it in Payments & Wi-Fi)"}
        icon={<Wifi className="size-3.5" />}
        on={showWifi}
        onChange={onWifi}
        disabled={style === "sticker" || !d.wifi.ssid}
      />
      <Toggle label={`Show table seats (“Seats ${d.seats}”)`} on={showSeats} onChange={onSeats} disabled={style === "sticker"} />
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => downloadQrPng(d.url, `table-${d.table}-qr.png`)}
          className="flex h-12 items-center justify-center gap-2 rounded-full bg-white text-[14px] font-extrabold shadow-[0_0_0_1.5px_var(--color-line)] hover:bg-surface hover:shadow-[0_0_0_1.5px_var(--color-leaf-300)]"
        >
          <Download className="size-4" /> Download QR
        </button>
        <button type="button" onClick={onPrint} className="flex h-12 items-center justify-center gap-2 rounded-full bg-leaf-500 text-[14px] font-extrabold text-white hover:bg-leaf-600 hover:shadow-[0_8px_20px_color-mix(in_srgb,var(--color-leaf-500)_40%,transparent)]">
          <Printer className="size-4" /> Print this card
        </button>
      </div>
    </div>
  );
}

function Toggle({ label, icon, on, onChange, disabled }: { label: string; icon?: ReactNode; on: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on && !disabled}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className="flex h-9 items-center gap-2 text-left text-[13.5px] font-semibold disabled:opacity-40"
    >
      {icon}
      {label}
      <span className={`relative ml-auto h-6 w-10 shrink-0 rounded-full transition ${on && !disabled ? "bg-leaf-500" : "bg-line"}`}>
        <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-all ${on && !disabled ? "left-[18px]" : "left-0.5"}`} />
      </span>
    </button>
  );
}

/* ---------------------------- dialogs ----------------------------- */

function DialogShell({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-40 grid place-items-center bg-scrim/40 p-6 backdrop-blur-[2px] print:hidden"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <motion.div initial={{ scale: 0.96, y: 8 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.96, y: 8 }} role="dialog" aria-modal="true" className="w-[420px] max-w-full rounded-3xl bg-white p-6 shadow-lift">
        {children}
      </motion.div>
    </motion.div>
  );
}

function NumberField({ id, label, value, onChange, min, max }: { id: string; label: string; value: string; onChange: (v: string) => void; min: number; max: number }) {
  return (
    <label htmlFor={id} className="block">
      <span className="text-[12.5px] font-semibold text-muted">{label}</span>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 h-12 w-full rounded-2xl bg-surface px-4 text-[18px] font-extrabold outline-none focus:ring-2 focus:ring-leaf-500"
      />
    </label>
  );
}

function DialogButtons({ busy, label, onCancel, disabled, danger }: { busy: boolean; label: string; onCancel: () => void; disabled?: boolean; danger?: boolean }) {
  return (
    <div className="mt-6 flex justify-end gap-2.5">
      <button type="button" onClick={onCancel} className="h-11 rounded-full bg-surface px-5 text-[14px] font-bold hover:bg-line">
        Cancel
      </button>
      <button
        type="submit"
        disabled={busy || disabled}
        className={`flex h-11 items-center gap-2 rounded-full px-5 text-[14px] font-extrabold text-white disabled:opacity-50 ${danger ? "bg-spice hover:brightness-95" : "bg-ink hover:bg-ink-soft"}`}
      >
        {busy && <Loader2 className="size-4 animate-spin" />} {label}
      </button>
    </div>
  );
}

function useBusy() {
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };
  return [busy, run] as const;
}

function AddDialog({ next, onAdd, onCancel }: { next: number; onAdd: (table: number, seats: number) => Promise<void>; onCancel: () => void }) {
  const [table, setTable] = useState(String(next));
  const [seats, setSeats] = useState("4");
  const [busy, run] = useBusy();
  const ok = Number.isInteger(Number(table)) && Number(table) >= 1 && Number(table) <= 999 && Number.isInteger(Number(seats)) && Number(seats) >= 1 && Number(seats) <= 40;
  return (
    <form onSubmit={(e) => (e.preventDefault(), ok && run(() => onAdd(Number(table), Number(seats))))}>
      <h2 className="text-[20px] font-extrabold tracking-tight">Add a table</h2>
      <p className="mt-1 text-[13px] font-medium text-muted">It gets its own QR code straight away. Print the card and put it on the table.</p>
      <div className="mt-5 grid grid-cols-2 gap-3">
        <NumberField id="add-table" label="Table number" value={table} onChange={setTable} min={1} max={999} />
        <NumberField id="add-seats" label="Seats" value={seats} onChange={setSeats} min={1} max={40} />
      </div>
      <DialogButtons busy={busy} label="Add table" onCancel={onCancel} disabled={!ok} />
    </form>
  );
}

function EditDialog({ t, onSave, onRemove, onCancel }: { t: Row; onSave: (seats: number) => Promise<void>; onRemove: () => Promise<void>; onCancel: () => void }) {
  const [seats, setSeats] = useState(String(t.seats));
  const [confirm, setConfirm] = useState(false);
  const [busy, run] = useBusy();
  const ok = Number.isInteger(Number(seats)) && Number(seats) >= 1 && Number(seats) <= 40;

  if (confirm) {
    return (
      <form onSubmit={(e) => (e.preventDefault(), run(onRemove))}>
        <h2 className="text-[20px] font-extrabold tracking-tight">Remove Table {t.table}?</h2>
        <p className="mt-2 text-[13.5px] leading-relaxed font-medium text-muted">
          Its QR code stops working, guests can&apos;t order from it and it leaves the floor plan. You can add it again later — it will get a new code.
        </p>
        <DialogButtons busy={busy} label="Remove table" onCancel={() => setConfirm(false)} danger />
      </form>
    );
  }

  return (
    <form onSubmit={(e) => (e.preventDefault(), ok && run(() => onSave(Number(seats))))}>
      <h2 className="text-[20px] font-extrabold tracking-tight">Table {t.table}</h2>
      <p className="mt-1 text-[13px] font-medium text-muted">Change how many people it seats.</p>
      <div className="mt-5">
        <NumberField id="edit-seats" label="Seats" value={seats} onChange={setSeats} min={1} max={40} />
      </div>
      <div className="mt-6 flex items-center gap-2.5">
        <button type="button" onClick={() => setConfirm(true)} className="flex h-11 items-center gap-1.5 rounded-full px-3 text-[13.5px] font-bold text-nonveg hover:bg-[#fdecea]">
          <Trash2 className="size-4" /> Remove table
        </button>
        <span className="ml-auto" />
        <button type="button" onClick={onCancel} className="h-11 rounded-full bg-surface px-5 text-[14px] font-bold hover:bg-line">
          Cancel
        </button>
        <button type="submit" disabled={busy || !ok} className="flex h-11 items-center gap-2 rounded-full bg-ink px-5 text-[14px] font-extrabold text-white hover:bg-ink-soft disabled:opacity-50">
          {busy && <Loader2 className="size-4 animate-spin" />} Save
        </button>
      </div>
    </form>
  );
}

function NewCodeDialog({ table, onConfirm, onCancel }: { table: number; onConfirm: () => Promise<void>; onCancel: () => void }) {
  const [busy, run] = useBusy();
  return (
    <form onSubmit={(e) => (e.preventDefault(), run(onConfirm))}>
      <span className="grid size-12 place-items-center rounded-full bg-[#fff1ea] text-spice">
        <RefreshCw className="size-5" />
      </span>
      <h2 className="mt-3 text-[20px] font-extrabold tracking-tight">New QR code for Table {table}?</h2>
      <p className="mt-2 text-[13.5px] leading-relaxed font-medium text-muted">
        The card on the table stops working at once — and so does any copy or photo of it. Guests sitting there now will need to scan the new card. Print it right after.
      </p>
      <DialogButtons busy={busy} label="Make new code" onCancel={onCancel} danger />
    </form>
  );
}
