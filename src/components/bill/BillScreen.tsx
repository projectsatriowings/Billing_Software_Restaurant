"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Banknote, BellRing, CreditCard, Download, ExternalLink, FlaskConical, Loader2, ReceiptText, ShieldCheck, Smartphone, Star, Users } from "lucide-react";
import { BottomNav } from "@/components/BottomNav";
import { SplitBillModal } from "@/components/SplitBillModal";
import { ThermalBillPreview } from "@/components/ThermalBillPreview";
import { UpiQr } from "@/components/UpiQr";
import { ChefMascot } from "@/components/mascot/ChefMascot";
import type { MascotState } from "@/components/mascot/mascot";
import { ChefAvatar } from "@/components/orders/ChefAvatar";
import type { PayMethod, TableView } from "@/lib/api-types";
import { GST_RATE, billOf, formatINR } from "@/lib/order";
import { canShowUpi, canUsePos, payModeLabel, posProviderLabel, upiLink } from "@/lib/payments";
import { buildThermalBillData, downloadThermalBillPng, type ThermalBillData } from "@/lib/thermal-bill";
import { useLive } from "@/lib/use-live";

const METHODS: { id: PayMethod; label: string; hint: string; Icon: typeof Smartphone }[] = [
  { id: "upi", label: "UPI", hint: "GPay, PhonePe, Paytm or any UPI app", Icon: Smartphone },
  { id: "card", label: "Card", hint: "Debit or credit card", Icon: CreditCard },
  { id: "cash", label: "Cash", hint: "Pay the waiter at your table", Icon: Banknote },
];

export function BillScreen({ table, mascotClips }: { table: number; mascotClips: readonly MascotState[] }) {
  const live = useLive<TableView>(`/api/tables/${table}`, 4000);
  const view = live.data;
  const [picked, setPicked] = useState<PayMethod>("upi");
  const [paying, setPaying] = useState(false);
  const [splitOpen, setSplitOpen] = useState(false);
  const [changing, setChanging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lines = useMemo(() => {
    const map = new Map<string, { name: string; qty: number; price: number }>();
    for (const r of view?.rounds ?? []) {
      for (const i of r.items) {
        const row = map.get(i.menuId) ?? { name: i.name, qty: 0, price: i.price };
        row.qty += i.qty;
        map.set(i.menuId, row);
      }
    }
    return [...map.values()];
  }, [view]);
  const serviceChargePct = view?.shop.serviceChargePct ?? 0;
  const { subtotal, gst, serviceCharge, discountAmount, total } = billOf(lines, serviceChargePct, view?.discount);

  // only the ways this shop takes money; real payments go to the shop (UPI ID / card machine / cash)
  const methods = METHODS.filter((m) => view?.payments.methods[m.id] ?? true);
  const method = methods.some((m) => m.id === picked) ? picked : (methods[0]?.id ?? "cash");
  const realPay = view?.payments.live ?? false;
  const upiReady = Boolean(view && canShowUpi(view.payments));
  const posReady = Boolean(view && canUsePos(view.payments));
  const pos = view?.payments.pos;
  const upiNote = `${view?.shop.name ?? "Bill"} · Table ${table}`;
  const claim = view?.payClaim ?? null;
  const showClaim = realPay && claim && !changing;

  const pay = async () => {
    setPaying(true);
    setError(null);
    try {
      if (!realPay) await new Promise((r) => setTimeout(r, 1200)); // test mode: feels like a payment app hand-off
      await live.post(`/api/tables/${table}/pay`, { method });
      setChanging(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Payment failed");
    } finally {
      setPaying(false);
    }
  };

  return (
    <div className="min-h-dvh bg-backdrop">
      <main className="relative mx-auto min-h-dvh w-full max-w-[440px] bg-page px-4 pt-4 pb-32 sm:shadow-[0_0_80px_rgba(20,20,20,0.08)]">
        <header className="grid grid-cols-[1fr_auto_1fr] items-center">
          <Link href={`/table/${table}/orders`} aria-label="Back to your order" className="grid size-11 place-items-center rounded-full bg-surface">
            <ArrowLeft className="size-5" />
          </Link>
          <div className="text-center">
            <h1 className="text-[17px] font-extrabold">Bill</h1>
            <p className="text-[11.5px] font-medium text-ink/55">Table {table}</p>
          </div>
        </header>

        {!view ? (
          <div className="mt-6 h-64 animate-pulse rounded-[28px] bg-surface" />
        ) : view.paidAt && view.payment ? (
          <PaidView
            table={table}
            view={view}
            bill={buildThermalBillData({
              shop: view.shop,
              table,
              sessionId: view.sessionId,
              customerName: view.customerName,
              lines,
              subtotal,
              gst,
              serviceCharge,
              discount: view.discount,
              total,
              paidAt: view.paidAt,
              payment: view.payment,
              now: view.now,
            })}
            mascotClips={mascotClips}
            onRate={(stars, comment) => live.post(`/api/tables/${table}/rating`, { stars, comment })}
          />
        ) : lines.length === 0 ? (
          <section className="mt-6 rounded-[28px] bg-surface p-6 text-center">
            <p className="text-[18px] font-extrabold">Nothing to pay yet</p>
            <p className="mt-1 text-[13px] text-muted">Your bill fills up as you order.</p>
            <Link href={`/table/${table}`} className="mx-auto mt-5 flex h-12 w-fit items-center rounded-full bg-ink px-6 text-[14px] font-semibold text-white">
              Browse the menu
            </Link>
          </section>
        ) : (
          <>
            {realPay ? (
              <div className="mt-5 flex items-center gap-2 rounded-2xl bg-leaf-50 px-4 py-3 text-[12.5px] font-semibold text-ink/80">
                <ShieldCheck className="size-4 shrink-0 text-leaf-600" />
                You pay {view.shop.name} directly — the counter confirms it and your bill turns paid.
              </div>
            ) : (
              <div className="mt-5 flex items-center gap-2 rounded-2xl bg-butter px-4 py-3 text-[12.5px] font-semibold text-ink/80">
                <FlaskConical className="size-4 shrink-0" />
                Test mode — no real charge. Real payments switch on when the restaurant goes live.
              </div>
            )}

            <section className="mt-4 rounded-[28px] bg-surface p-4">
              <h2 className="mb-2 text-[15px] font-bold">Your items</h2>
              <ul className="divide-y divide-dashed divide-ink/10 text-[13.5px]">
                {lines.map((l) => (
                  <li key={l.name} className="flex justify-between py-2">
                    <span>
                      <span className="font-semibold">{l.name}</span> <span className="text-muted">× {l.qty}</span>
                    </span>
                    <span className="font-semibold">{formatINR(l.qty * l.price, { whole: true })}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-2 space-y-1 border-t border-ink/10 pt-3 text-[13px] text-ink/65">
                <div className="flex justify-between"><span>Item total</span><span className="text-ink">{formatINR(subtotal)}</span></div>
                <div className="flex justify-between"><span>GST ({Math.round(GST_RATE * 100)}%)</span><span className="text-ink">{formatINR(gst)}</span></div>
                {serviceCharge > 0 && (
                  <div className="flex justify-between"><span>Service charge ({serviceChargePct}%)</span><span className="text-ink">{formatINR(serviceCharge)}</span></div>
                )}
                {discountAmount > 0 && (
                  <div className="flex justify-between font-semibold text-leaf-600">
                    <span>Discount{view.discount?.type === "percent" ? ` (${view.discount.value}%)` : ""}</span>
                    <span>-{formatINR(discountAmount)}</span>
                  </div>
                )}
              </div>
              <div className="mt-3 flex items-baseline justify-between">
                <span className="text-[15px] font-bold">To pay</span>
                <span className="text-[26px] font-extrabold tracking-tight">{formatINR(total)}</span>
              </div>
              <button
                type="button"
                onClick={() => setSplitOpen(true)}
                className="mt-3 flex h-10 w-full items-center justify-center gap-1.5 rounded-full bg-white text-[13px] font-bold text-ink shadow-xs"
              >
                <Users className="size-4 text-leaf-600" /> Split bill
              </button>
            </section>
            {splitOpen && (
              <SplitBillModal
                grandTotal={total}
                payments={view.payments}
                paid={Boolean(view.paidAt)}
                upiNote={upiNote}
                collectLabel={realPay ? "Tell counter I'm paying split" : "Confirm split payment"}
                onCollectSplit={async (splits) => {
                  if (!realPay) await new Promise((r) => setTimeout(r, 1200));
                  await live.post(`/api/tables/${table}/pay`, { method: splits[0].method, splits });
                  setChanging(false);
                }}
                onClose={() => setSplitOpen(false)}
              />
            )}

            {showClaim ? (
              <ClaimCard
                method={claim.method}
                total={total}
                onChange={() => {
                  setPicked(claim.method);
                  setChanging(true);
                }}
              />
            ) : (
            <>
            <section className="mt-5">
              <h2 className="mb-3 text-[17px] font-bold">Pay with</h2>
              <div role="radiogroup" aria-label="Payment method" className="space-y-2.5">
                {methods.map(({ id, label, hint, Icon }) => {
                  const on = method === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setPicked(id)}
                      className={`flex w-full items-center gap-3 rounded-3xl border-2 p-3 text-left transition-colors ${
                        on ? "border-ink bg-white" : "border-transparent bg-surface"
                      }`}
                    >
                      <span className={`grid size-11 place-items-center rounded-2xl ${on ? "bg-ink text-white" : "bg-white text-ink"}`}>
                        <Icon className="size-5" />
                      </span>
                      <span className="flex-1">
                        <span className="block text-[14.5px] font-bold">{label}</span>
                        <span className="block text-[12px] text-muted">{realPay && id === "card" ? "The waiter brings the card machine" : hint}</span>
                      </span>
                      <span className={`grid size-5 place-items-center rounded-full border-2 ${on ? "border-ink" : "border-ink/20"}`}>
                        {on && <span className="size-2.5 rounded-full bg-ink" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {realPay && method === "upi" && upiReady && (
              <section className="mt-4 rounded-[28px] bg-surface p-4 text-center">
                <a
                  href={upiLink(view.payments, total, upiNote)}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink text-[14px] font-bold text-white"
                >
                  <ExternalLink className="size-4" /> Open UPI app · {formatINR(total)}
                </a>
                <p className="mt-3 text-[11.5px] font-semibold text-muted">or scan from another phone</p>
                <UpiQr payments={view.payments} amount={total} note={upiNote} className="mx-auto mt-2 size-44" />
                <p className="mt-2 text-[13px] font-extrabold">{view.payments.payeeName || view.shop.name}</p>
                <p className="text-[11.5px] font-semibold text-muted">{view.payments.upiId}</p>
              </section>
            )}

            {method === "card" && posReady && pos && (
              <section className="mt-4 flex items-center gap-3 rounded-[24px] bg-surface p-4">
                <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-leaf-100 text-leaf-600">
                  <CreditCard className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13.5px] font-extrabold">
                    POS connected · {pos.deviceName || posProviderLabel(pos.provider)}
                  </p>
                  <p className="text-[11.5px] font-semibold text-muted">
                    TID {pos.terminalId} · {formatINR(total)} will be collected on the card machine
                  </p>
                </div>
              </section>
            )}

            {error && <p className="mt-3 text-center text-[12.5px] font-semibold text-nonveg">{error}</p>}

            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              disabled={paying || methods.length === 0}
              onClick={() => void pay()}
              className="mt-5 flex h-14 w-full items-center justify-between rounded-full bg-leaf-500 pr-2 pl-6 text-[15px] font-semibold text-white shadow-lift disabled:opacity-80"
            >
              <span className="flex items-center gap-2">
                {paying && <Loader2 className="size-5 animate-spin" />}
                {paying
                  ? realPay ? "Telling the counter…" : "Processing…"
                  : realPay
                    ? method === "upi" ? (upiReady ? "I've paid by UPI" : "Pay by UPI at the counter") : method === "card" ? "Ask for the card machine" : "I'll pay cash"
                    : method === "cash" ? "Confirm cash payment" : `Pay with ${METHODS.find((m) => m.id === method)?.label}`}
              </span>
              <span className="rounded-full bg-white/20 px-4 py-2.5 text-[14px] font-bold">{formatINR(total, { whole: true })}</span>
            </motion.button>
            {changing && claim && (
              <button type="button" onClick={() => setChanging(false)} className="mx-auto mt-3 block text-[12.5px] font-bold text-muted">
                Keep {claim.method.toUpperCase()}
              </button>
            )}
            <Link
              href={`/table/${table}`}
              className="mt-4 flex h-11 items-center justify-center gap-2 rounded-full border-[1.5px] border-dashed border-ink/15 text-[13px] font-semibold text-ink/70"
            >
              Order more — joins this same bill
            </Link>
            </>
            )}
          </>
        )}
      </main>
      <BottomNav table={table} active="orders" />
    </div>
  );
}

function PaidView({
  table, view, bill, mascotClips, onRate,
}: {
  table: number;
  view: TableView;
  bill: ThermalBillData;
  mascotClips: readonly MascotState[];
  onRate: (stars: number, comment: string) => Promise<unknown>;
}) {
  // celebrate once → ask for feedback (loops) → "Vanakkam" once after the rating is sent → calm idle
  const [stars, setStars] = useState(view.rating?.stars ?? 0);
  const [comment, setComment] = useState(view.rating?.comment ?? "");
  const [sent, setSent] = useState(Boolean(view.rating));
  const [mascot, setMascot] = useState<MascotState>("celebrate");
  const afterOneShot = () => setMascot((m) => (m === "celebrate" && !sent ? "feedback" : "idle"));
  const sendRating = async () => {
    await onRate(stars, comment);
    setSent(true);
    setMascot("vanakkam");
  };
  const payment = view.payment!;

  return (
    <section className="mt-5 text-center">
      <div className="relative mx-auto size-40 overflow-hidden rounded-full border-[5px] border-white bg-white shadow-lift">
        <ChefMascot
          state={mascot}
          clips={mascotClips}
          onOneShotEnd={afterOneShot}
          fallback={<ChefAvatar pose="served" />}
        />
      </div>
      <h2 className="mt-4 text-[24px] font-extrabold tracking-tight">Paid — thank you!</h2>
      <p className="mt-1 text-[13px] text-muted">
        {payment.splits?.length
          ? payment.splits.map((s) => `${formatINR(s.amount)} ${s.method.toUpperCase()}`).join(" + ")
          : `${formatINR(payment.amount)} via ${payment.method.toUpperCase()}`}{" "}
        · <span className="font-semibold">{payment.mode === "counter" ? payModeLabel(payment.mode) : "test mode, no real charge"}</span>
      </p>

      <div className="mt-5 space-y-3">
        <button
          type="button"
          onClick={() => downloadThermalBillPng(bill)}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink text-[14px] font-bold text-white shadow-soft active:scale-[0.99]"
        >
          <Download className="size-4" /> Download bill (PNG)
        </button>

        <div className="rounded-[28px] bg-surface p-3.5">
          <div className="mb-2.5 flex items-center justify-center gap-1.5 text-[12px] font-bold text-ink/65">
            <ReceiptText className="size-3.5" /> Your thermal receipt
          </div>
          <ThermalBillPreview bill={bill} />
        </div>
      </div>

      <div className="mt-6 rounded-[28px] bg-surface p-5">
        <AnimatePresence mode="wait" initial={false}>
          {sent ? (
            <motion.div key="thanks" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
              <p className="text-[16px] font-bold">Thanks for the {stars}★ rating!</p>
              <p className="mt-1 text-[12.5px] text-muted">It helps the kitchen get even better.</p>
            </motion.div>
          ) : (
            <motion.div key="form" exit={{ opacity: 0, y: -8 }}>
              <p className="text-[16px] font-bold">How was your meal?</p>
              <div className="mt-3 flex justify-center gap-1.5" role="radiogroup" aria-label="Rating">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n} stars`} onClick={() => setStars(n)}>
                    <Star className={`size-9 transition-transform active:scale-90 ${n <= stars ? "fill-amber-400 text-amber-400" : "text-ink/20"}`} />
                  </button>
                ))}
              </div>
              <textarea
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Anything you loved or we can improve? (optional)"
                rows={3}
                className="mt-4 w-full resize-none rounded-2xl bg-white p-3 text-[13.5px] outline-none placeholder:text-muted"
              />
              <button
                type="button"
                disabled={stars === 0}
                onClick={() => void sendRating()}
                className="mt-3 h-12 w-full rounded-full bg-ink text-[14px] font-semibold text-white disabled:opacity-40"
              >
                Send rating
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <Link href={`/table/${table}/play`} className="mt-4 inline-block text-[13px] font-semibold text-leaf-600">
        Stay a while — play XO with other tables →
      </Link>
    </section>
  );
}

/** Real payments: the guest told the counter how they're paying; the bill turns paid once staff confirm. */
function ClaimCard({ method, total, onChange }: { method: PayMethod; total: number; onChange: () => void }) {
  const text =
    method === "upi"
      ? { title: "Checking your UPI payment", body: "The counter is checking the money arrived. Your bill turns paid here in a moment." }
      : method === "card"
        ? { title: "The card machine is on its way", body: "A waiter is coming to your table. Your bill turns paid once the card goes through." }
        : { title: "A waiter is coming for the cash", body: "Hand over the cash at your table. Your bill turns paid once the counter has it." };
  return (
    <section className="mt-5 rounded-[28px] bg-surface p-6 text-center">
      <span className="relative mx-auto grid size-14 place-items-center rounded-full bg-white">
        <span className="absolute inset-0 animate-ping rounded-full bg-leaf-500/20" />
        <BellRing className="relative size-6 text-leaf-600" />
      </span>
      <p className="mt-4 text-[17px] font-extrabold">{text.title}</p>
      <p className="mt-1 text-[13px] text-muted">{text.body}</p>
      <p className="mt-3 text-[22px] font-extrabold tracking-tight">{formatINR(total)}</p>
      <button type="button" onClick={onChange} className="mt-4 h-10 rounded-full bg-white px-5 text-[13px] font-bold text-ink shadow-xs">
        Pay a different way
      </button>
    </section>
  );
}
