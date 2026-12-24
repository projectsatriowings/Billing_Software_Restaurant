"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Loader2, Minus, Phone, Plus, ReceiptText, Search, ShoppingBag, StickyNote, Trash2, User, X } from "lucide-react";
import type { PayMethod, TakeawayOrder, TakeawayView } from "@/lib/api-types";
import { indexMenu, type MenuDish } from "@/lib/menu";
import { formatINR } from "@/lib/order";
import { canShowUpi, canUsePos } from "@/lib/payments";
import type { ShopReceiptSettings } from "@/lib/restaurant";
import { buildThermalBillData, type ThermalBillData } from "@/lib/thermal-bill";
import { useLive, useServerNow } from "@/lib/use-live";
import { PosCollectModal } from "@/components/PosTerminal";
import { UpiCollectModal } from "@/components/UpiQr";
import { PageSkeleton, useCounterSignOut } from "./CounterShell";
import { ThermalBillModal } from "./SettleCard";
import { ago, rupees } from "./status";

const METHODS: { id: PayMethod; label: string }[] = [
  { id: "upi", label: "UPI" },
  { id: "card", label: "Card" },
  { id: "cash", label: "Cash" },
];

/** Same pills as the dashboard's dish list. */
const STAGE: Record<TakeawayOrder["status"], { label: string; cls: string }> = {
  new: { label: "Sent to kitchen", cls: "bg-[#e4eef9] text-[#3d7cc0]" },
  cooking: { label: "Cooking", cls: "bg-[#fcefd6] text-[#a56d0a]" },
  ready: { label: "Ready", cls: "bg-[#dcf4f3] text-[#0f7f7f]" },
  served: { label: "Handed over", cls: "bg-leaf-100 text-leaf-600" },
};
const ORDER: Record<TakeawayOrder["status"], number> = { ready: 0, cooking: 1, new: 2, served: 3 };

const billOf = (o: TakeawayOrder, shop: ShopReceiptSettings): ThermalBillData =>
  buildThermalBillData({
    shop,
    table: 0,
    takeaway: o.token,
    sessionId: o.id,
    customerName: o.name ?? "",
    lines: o.lines,
    subtotal: o.subtotal,
    gst: o.gst,
    total: o.total,
    paidAt: o.paidAt,
    payment: o.payment,
  });

/**
 * Counter → Takeaway: a till for parcel orders. Paid first, then cooked under a daily token.
 * Test mode records a demo payment; with real payments on, UPI shows the shop's QR for the exact amount.
 */
export function TakeawayScreen() {
  const onSignedOut = useCounterSignOut();
  const live = useLive<TakeawayView>("/api/counter/takeaway", 3000);
  const now = useServerNow(live.offset);
  const v = live.data;
  const [cat, setCat] = useState("all");
  const [q, setQ] = useState("");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [picked, setMethod] = useState<PayMethod>("upi");
  const [upiOpen, setUpiOpen] = useState(false);
  const [posOpen, setPosOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [bill, setBill] = useState<ThermalBillData | null>(null);

  useEffect(() => {
    if (live.error === "Staff only") onSignedOut();
  }, [live.error, onSignedOut]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(id);
  }, [toast]);

  const dishes = useMemo(() => (v ? indexMenu(v.menu.categories) : new Map<string, MenuDish>()), [v]);
  const soldOut = useMemo(() => new Set(v?.menu.soldOut ?? []), [v]);

  const add = useCallback((id: string, delta: number) => {
    setCart((c) => {
      const next = { ...c };
      const n = Math.min(50, (c[id] ?? 0) + delta);
      if (n <= 0) delete next[id];
      else next[id] = n;
      return next;
    });
  }, []);

  if (!v) return <PageSkeleton error={live.error} cards={3} tiles={8} />;

  const needle = q.trim().toLowerCase();
  const cats = v.menu.categories;
  const shown = cats
    .filter((c) => cat === "all" || c.id === cat)
    .flatMap((c) => c.items.map((i) => dishes.get(i.id)!).filter(Boolean))
    .filter((d) => !needle || d.name.toLowerCase().includes(needle));

  const lines = Object.entries(cart).flatMap(([id, qty]) => {
    const d = dishes.get(id);
    return d ? [{ d, qty }] : [];
  });
  const items = lines.reduce((n, l) => n + l.qty, 0);
  const subtotal = lines.reduce((s, l) => s + l.d.price * l.qty, 0);
  const cgst = Math.round(subtotal * ((v.shop.cgstPct ?? 2.5) / 100) * 100) / 100;
  const sgst = Math.round(subtotal * ((v.shop.sgstPct ?? 2.5) / 100) * 100) / 100;
  const gst = Math.round((cgst + sgst) * 100) / 100;
  const total = Math.round((subtotal + gst) * 100) / 100;
  const blocked = lines.find((l) => soldOut.has(l.d.id));

  // only the ways this shop takes money; real UPI shows the shop's QR before the order goes in
  const methods = METHODS.filter((m) => v.payments.methods[m.id]);
  const method = methods.some((m) => m.id === picked) ? picked : (methods[0]?.id ?? "cash");
  const upiQr = v.payments.live && method === "upi" && canShowUpi(v.payments);
  const upiMissing = v.payments.live && method === "upi" && !canShowUpi(v.payments);
  const posReady = v.payments.live && method === "card" && canUsePos(v.payments);

  const today = v.orders;
  const sales = today.reduce((s, o) => s + o.payment.amount, 0);

  const place = async () => {
    setBusy(true);
    try {
      const res = await live.post("/api/counter/takeaway", { action: "place", lines: cart, method, name, phone, note });
      const o = res.placed!;
      setCart({});
      setName("");
      setPhone("");
      setNote("");
      setBill(billOf(o, res.shop));
      setUpiOpen(false);
      setPosOpen(false);
      setToast(`Token #${o.token} sent to the kitchen · paid by ${o.payment.method.toUpperCase()}${o.payment.mode === "test" ? " (test mode)" : ""}`);
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  const handed = async (o: TakeawayOrder) => {
    try {
      await live.post("/api/counter/takeaway", { action: "handed", roundId: o.roundId });
      setToast(`Token #${o.token} handed over`);
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Something went wrong");
    }
  };

  return (
    <>
      <main className="flex min-w-0 flex-1 flex-col gap-4 py-6 pr-6 pl-9">
        <header className="rise flex shrink-0 items-center gap-3.5">
          <div className="min-w-0">
            <h1 className="text-[25px] leading-tight font-extrabold tracking-tight">Takeaway</h1>
            <p className="mt-1 truncate text-[13.5px] font-medium text-muted">Bill parcel orders here — the customer pays first, then the kitchen cooks it under a token number.</p>
          </div>
          <div data-tour="takeaway-token" className="ml-auto flex shrink-0 gap-2.5">
            <Pill label="Next token" value={`#${v.nextToken}`} dark />
            <Pill label="Orders today" value={String(today.length)} />
            <Pill label="Takeaway sales" value={rupees(sales)} />
          </div>
        </header>

        <section className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_380px] gap-4 2xl:grid-cols-[minmax(0,1fr)_420px]">
          <div className="flex min-h-0 min-w-0 flex-col gap-3">
            <div style={{ "--i": 1 } as CSSProperties} className="rise flex shrink-0 items-center gap-2.5">
              <label className="flex h-11 w-[230px] shrink-0 items-center gap-2 rounded-full bg-white px-4 shadow-soft focus-within:ring-2 focus-within:ring-leaf-300">
                <Search className="size-4 shrink-0 text-muted" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Search dishes"
                  aria-label="Search dishes"
                  className="min-w-0 flex-1 bg-transparent text-[13.5px] font-semibold outline-none placeholder:text-muted"
                />
                {q && (
                  <button type="button" aria-label="Clear search" onClick={() => setQ("")} className="grid size-6 place-items-center rounded-full hover:bg-surface">
                    <X className="size-3.5" />
                  </button>
                )}
              </label>
              <div className="no-scrollbar flex min-w-0 gap-1.5 overflow-x-auto">
                {[{ id: "all", name: "All" }, ...cats].map((c) => {
                  const active = cat === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setCat(c.id)}
                      className={`relative h-11 shrink-0 rounded-full px-4 text-[13px] font-extrabold whitespace-nowrap ${active ? "text-white" : "bg-white text-ink-text/75 shadow-soft hover:text-ink-text"}`}
                    >
                      {active && <motion.span layoutId="takeaway-cat" transition={{ type: "spring", stiffness: 480, damping: 36 }} className="absolute inset-0 rounded-full bg-ink" />}
                      <span className="relative">{c.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="-m-1.5 grid min-h-0 flex-1 auto-rows-min grid-cols-3 gap-3 overflow-y-auto p-1.5 xl:grid-cols-4">
              {shown.map((d, i) => (
                <DishTile key={d.id} d={d} i={i} qty={cart[d.id] ?? 0} out={soldOut.has(d.id)} onAdd={() => add(d.id, 1)} />
              ))}
              {shown.length === 0 && (
                <p className="col-span-full py-12 text-center text-[13.5px] font-semibold text-muted">
                  {needle ? `No dish matches “${q.trim()}”.` : "No dishes in this category."}
                </p>
              )}
            </div>

            <TokenStrip orders={today} now={now} onHanded={handed} onBill={(o) => setBill(billOf(o, v.shop))} />
          </div>

          <aside style={{ "--i": 2 } as CSSProperties} className="rise flex min-h-0 flex-col gap-3 rounded-[28px] bg-white p-4 shadow-soft">
            <div className="flex shrink-0 items-center gap-3">
              <span className="grid size-[46px] shrink-0 place-items-center rounded-2xl bg-ink text-white">
                <ShoppingBag className="size-5" />
              </span>
              <div className="min-w-0">
                <b className="block text-[17px] font-extrabold">New takeaway</b>
                <small className="text-[12px] font-semibold text-muted">
                  Token #{v.nextToken} · {items} {items === 1 ? "item" : "items"}
                </small>
              </div>
              {items > 0 && (
                <button type="button" onClick={() => setCart({})} className="ml-auto flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-surface px-3 text-[12px] font-bold hover:bg-line">
                  <Trash2 className="size-3.5" /> Clear
                </button>
              )}
            </div>

            <div className="grid shrink-0 grid-cols-2 gap-2">
              <Field icon={<User className="size-4" />} value={name} onChange={setName} placeholder="Name (optional)" max={30} />
              <Field icon={<Phone className="size-4" />} value={phone} onChange={(s) => setPhone(s.replace(/[^0-9+ ]/g, ""))} placeholder="Phone (optional)" max={16} tel />
            </div>

            <div className="no-scrollbar -mx-1 min-h-0 flex-1 overflow-y-auto px-1">
              {lines.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
                  <span className="grid size-14 place-items-center rounded-full bg-leaf-50 text-leaf-600">
                    <ShoppingBag className="size-6" />
                  </span>
                  <b className="text-[15px] font-extrabold">Nothing added yet</b>
                  <p className="text-[12.5px] font-medium text-muted">Tap dishes on the left to add them to this parcel.</p>
                </div>
              ) : (
                lines.map(({ d, qty }) => (
                  <div key={d.id} className="flex animate-[pop-in_.3s_backwards] items-center gap-2.5 border-b border-dashed border-line py-2">
                    <span className="relative size-11 shrink-0 overflow-hidden rounded-xl" style={{ background: d.tint }}>
                      <Image src={d.image} alt="" fill sizes="44px" unoptimized={d.image.startsWith("/api/")} className="object-cover" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <b className="block truncate text-[13.5px] font-extrabold">{d.name}</b>
                      <small className={`text-[11.5px] font-semibold ${soldOut.has(d.id) ? "text-nonveg" : "text-muted"}`}>
                        {soldOut.has(d.id) ? "Just sold out — remove it" : `${rupees(d.price)} each`}
                      </small>
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5 rounded-full bg-surface p-1">
                      <button type="button" aria-label={`One less ${d.name}`} onClick={() => add(d.id, -1)} className="grid size-7 place-items-center rounded-full bg-white shadow-soft hover:bg-leaf-100">
                        <Minus className="size-3.5" strokeWidth={3} />
                      </button>
                      <b className="w-6 text-center text-[13.5px] font-extrabold">{qty}</b>
                      <button type="button" aria-label={`One more ${d.name}`} disabled={soldOut.has(d.id) || qty >= 50} onClick={() => add(d.id, 1)} className="grid size-7 place-items-center rounded-full bg-white shadow-soft hover:bg-leaf-100 disabled:opacity-40">
                        <Plus className="size-3.5" strokeWidth={3} />
                      </button>
                    </div>
                    <b className="w-[54px] shrink-0 text-right text-[13.5px] font-extrabold">{rupees(d.price * qty)}</b>
                  </div>
                ))
              )}
            </div>

            <Field icon={<StickyNote className="size-4" />} value={note} onChange={setNote} placeholder="Note for the kitchen (less spicy, extra chutney…)" max={200} />

            <div className="relative shrink-0 overflow-hidden rounded-3xl bg-ink px-5 py-4 text-white">
              <span aria-hidden="true" className="pointer-events-none absolute -top-16 -right-12 size-48 rounded-full bg-white/5" />
              <div className="relative flex items-end gap-3">
                <div className="min-w-0">
                  <small className="block text-[11.5px] font-semibold text-white/60">To collect</small>
                  <b className="text-[28px] leading-tight font-extrabold tracking-tight">{formatINR(total)}</b>
                </div>
                <div className="ml-auto text-right text-[11.5px] font-semibold text-white/60">
                  <span className="block">Items {formatINR(subtotal)}</span>
                  <span className="block">GST 5% {formatINR(gst)}</span>
                </div>
              </div>
              <div className="relative mt-3 grid auto-cols-fr grid-flow-col gap-1 rounded-[14px] bg-white/10 p-1">
                {methods.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={method === m.id}
                    onClick={() => setMethod(m.id)}
                    className={`relative h-9 rounded-[11px] text-[13px] font-extrabold ${method === m.id ? "text-ink-text" : "text-white/80 hover:bg-white/10"}`}
                  >
                    {method === m.id && <motion.span layoutId="takeaway-method" transition={{ type: "spring", stiffness: 500, damping: 36 }} className="absolute inset-0 rounded-[11px] bg-white" />}
                    <span className="relative">{m.label}</span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={busy || items === 0 || Boolean(blocked) || methods.length === 0 || upiMissing}
                onClick={() => (upiQr ? setUpiOpen(true) : posReady ? setPosOpen(true) : void place())}
                className="relative mt-2.5 flex h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-leaf-500 text-[14.5px] font-extrabold text-white hover:bg-leaf-600 hover:shadow-[0_8px_20px_color-mix(in_srgb,var(--color-leaf-500)_45%,transparent)] disabled:opacity-50 disabled:hover:bg-leaf-500 disabled:hover:shadow-none"
              >
                {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" strokeWidth={3} />}
                {items
                  ? upiQr
                    ? `Show UPI QR · ${formatINR(total)}`
                    : posReady
                      ? `Send ${formatINR(total)} to POS`
                      : `Collect ${formatINR(total)} & send to kitchen`
                  : "Add dishes to bill"}
              </button>
              {upiMissing ? (
                <p className="relative mt-1.5 text-center text-[11px] font-bold text-[#ffb4a9]">
                  UPI not set up — add your UPI ID in Payments &amp; Wi-Fi
                </p>
              ) : (
                <p className="relative mt-1.5 text-center text-[10.5px] font-semibold text-white/45">
                  {v.payments.live ? "Collect once the money is in" : "Test mode — no real charge"} · the bill shows Token #{v.nextToken}
                </p>
              )}
            </div>
          </aside>
        </section>
      </main>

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

      {bill && <ThermalBillModal bill={bill} onClose={() => setBill(null)} />}
      {upiOpen && items > 0 && (
        <UpiCollectModal
          payments={v.payments}
          amount={total}
          note={`${v.shop.name} · Takeaway #${v.nextToken}`}
          title={`Takeaway #${v.nextToken} · scan to pay`}
          onClose={() => setUpiOpen(false)}
          onPaid={place}
        />
      )}
      {posOpen && items > 0 && (
        <PosCollectModal
          payments={v.payments}
          amount={total}
          title={`Takeaway #${v.nextToken} · POS card payment`}
          onClose={() => setPosOpen(false)}
          onPaid={place}
        />
      )}
    </>
  );
}

function Pill({ label, value, dark }: { label: string; value: string; dark?: boolean }) {
  return (
    <div className={`flex h-[52px] flex-col justify-center rounded-[18px] px-4 ${dark ? "bg-ink text-white" : "bg-white shadow-soft"}`}>
      <small className={`text-[11px] font-semibold ${dark ? "text-white/60" : "text-muted"}`}>{label}</small>
      <b className="text-[17px] leading-tight font-extrabold tracking-tight">{value}</b>
    </div>
  );
}

function Field({ icon, value, onChange, placeholder, max, tel }: {
  icon: ReactNode;
  value: string;
  onChange: (s: string) => void;
  placeholder: string;
  max: number;
  tel?: boolean;
}) {
  return (
    <label className="flex h-10 shrink-0 items-center gap-2 rounded-[14px] bg-surface px-3 text-muted focus-within:ring-2 focus-within:ring-leaf-300">
      {icon}
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        maxLength={max}
        inputMode={tel ? "tel" : undefined}
        className="min-w-0 flex-1 bg-transparent text-[13px] font-semibold text-ink-text outline-none placeholder:text-muted"
      />
    </label>
  );
}

function DishTile({ d, i, qty, out, onAdd }: { d: MenuDish; i: number; qty: number; out: boolean; onAdd: () => void }) {
  return (
    <button
      type="button"
      disabled={out}
      onClick={onAdd}
      style={{ "--i": Math.min(i, 12) } as CSSProperties}
      className={`group rise flex flex-col overflow-hidden rounded-[20px] bg-white p-2 text-left shadow-soft transition-shadow enabled:hover:shadow-lift disabled:cursor-not-allowed ${qty ? "ring-2 ring-leaf-500" : ""}`}
    >
      <span className="relative block aspect-[4/3] overflow-hidden rounded-[14px]" style={{ background: d.tint }}>
        <Image src={d.image} alt="" fill sizes="(min-width: 1280px) 220px, 280px" unoptimized={d.image.startsWith("/api/")} className={`object-cover transition-transform duration-500 ${out ? "grayscale" : "group-hover:scale-105"}`} />
        {qty > 0 && (
          <span className="absolute top-2 right-2 grid h-7 min-w-7 animate-[pop-in_.25s_backwards] place-items-center rounded-full bg-ink px-2 text-[12.5px] font-extrabold text-white">{qty}</span>
        )}
        {out && (
          <span className="absolute inset-0 grid place-items-center bg-white/55">
            <b className="rounded-full bg-ink px-3 py-1 text-[11.5px] font-extrabold text-white">Sold out</b>
          </span>
        )}
      </span>
      <span className="mt-2 flex items-center gap-1.5 px-1">
        <VegMark veg={d.isVeg} />
        <b className="truncate text-[13.5px] font-extrabold">{d.name}</b>
      </span>
      <span className="mt-1 flex items-center px-1 pb-0.5">
        <b className={`text-[14px] font-extrabold ${out ? "text-muted" : ""}`}>{rupees(d.price)}</b>
        {!out && (
          <span className="ml-auto grid size-7 place-items-center rounded-full bg-leaf-100 text-leaf-600 transition-colors group-hover:bg-leaf-500 group-hover:text-white">
            <Plus className="size-4" strokeWidth={3} />
          </span>
        )}
      </span>
    </button>
  );
}

function VegMark({ veg }: { veg: boolean }) {
  return (
    <span className={`grid size-3 shrink-0 place-items-center rounded-[3px] border-[1.5px] ${veg ? "border-veg" : "border-nonveg"}`} aria-label={veg ? "Veg" : "Non-veg"}>
      {veg ? <span className="size-1.5 rounded-full bg-veg" /> : <span className="size-0 border-x-[3.5px] border-b-[6px] border-x-transparent border-b-nonveg" />}
    </span>
  );
}

/** Today's tokens: ready ones first (hand them over), then the kitchen's, then the ones already collected. */
function TokenStrip({ orders, now, onHanded, onBill }: {
  orders: TakeawayOrder[];
  now: number;
  onHanded: (o: TakeawayOrder) => Promise<void>;
  onBill: (o: TakeawayOrder) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const list = [...orders].sort((a, b) => ORDER[a.status] - ORDER[b.status] || (a.status === "served" ? b.token - a.token : a.token - b.token));
  const count = (s: TakeawayOrder["status"][]) => orders.filter((o) => s.includes(o.status)).length;

  return (
    <div style={{ "--i": 3 } as CSSProperties} className="rise shrink-0 rounded-[24px] bg-white p-3 shadow-soft">
      <div className="mb-2 flex items-center gap-2 px-1">
        <b className="text-[14px] font-extrabold">Today&apos;s tokens</b>
        <small className="text-[11.5px] font-semibold text-muted">
          {count(["new", "cooking"])} in the kitchen · {count(["ready"])} ready · {count(["served"])} handed over
        </small>
      </div>
      <div className="no-scrollbar flex gap-2 overflow-x-auto">
        {list.length === 0 && (
          <span className="flex h-[58px] items-center rounded-[18px] bg-surface px-4 text-[12.5px] font-semibold text-muted">No takeaway yet today — the first order gets Token #1.</span>
        )}
        {list.map((o) => (
          <div
            key={o.id}
            className={`flex h-[58px] shrink-0 animate-[pop-in_.3s_backwards] items-center gap-2.5 rounded-[18px] pr-2 pl-1.5 ${o.status === "ready" ? "bg-[#dcf4f3]" : "bg-surface"} ${o.status === "served" ? "opacity-65" : ""}`}
          >
            <span className={`grid h-[44px] min-w-[44px] place-items-center rounded-[14px] px-1.5 text-[15px] font-extrabold text-white ${o.status === "ready" ? "bg-[#14a3a3]" : "bg-ink"}`}>#{o.token}</span>
            <div className="min-w-0">
              <b className="block max-w-[130px] truncate text-[12.5px] font-extrabold">{o.name || `${o.items} ${o.items === 1 ? "item" : "items"} · ${rupees(o.total)}`}</b>
              <span className="flex items-center gap-1.5">
                <em className={`rounded-full px-2 py-px text-[10.5px] font-extrabold not-italic ${STAGE[o.status].cls}`}>{STAGE[o.status].label}</em>
                <small className="text-[10.5px] font-semibold whitespace-nowrap text-muted">{ago(now - (o.handedAt ?? o.readyAt ?? o.acceptedAt ?? o.placedAt))}</small>
              </span>
            </div>
            {o.status === "ready" && (
              <button
                type="button"
                disabled={busy === o.id}
                onClick={async () => {
                  setBusy(o.id);
                  await onHanded(o);
                  setBusy(null);
                }}
                className="flex h-9 items-center gap-1.5 rounded-full bg-ink px-3 text-[12px] font-extrabold whitespace-nowrap text-white hover:bg-leaf-600 disabled:opacity-60"
              >
                {busy === o.id ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" strokeWidth={3} />} Handed over
              </button>
            )}
            <button type="button" title={`Bill for Token #${o.token}`} aria-label={`Bill for Token #${o.token}`} onClick={() => onBill(o)} className="grid size-9 shrink-0 place-items-center rounded-full bg-white shadow-soft hover:bg-leaf-100">
              <ReceiptText className="size-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
