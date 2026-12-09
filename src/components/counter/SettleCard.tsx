"use client";

import { motion } from "motion/react";
import { useState } from "react";
import { Check, ClipboardEdit, CreditCard, Download, Loader2, Minus, Percent, Plus, Printer, QrCode, ReceiptText, Sparkles, Trash2, Users, X } from "lucide-react";
import { PosCollectModal } from "@/components/PosTerminal";
import { SplitBillModal } from "@/components/SplitBillModal";
import { ThermalBillPreview } from "@/components/ThermalBillPreview";
import { UpiCollectModal } from "@/components/UpiQr";
import type { CounterRound, CounterTable, PayMethod, PaymentSplit } from "@/lib/api-types";
import { formatINR } from "@/lib/order";
import { canShowUpi, canUsePos, type PaymentSettings } from "@/lib/payments";
import type { ShopReceiptSettings } from "@/lib/restaurant";
import { buildThermalBillData, downloadThermalBillPng, printThermalBill, type ThermalBillData } from "@/lib/thermal-bill";
import { ago, rupees } from "./status";

const METHODS: { id: PayMethod; label: string }[] = [
  { id: "upi", label: "UPI" },
  { id: "card", label: "Card" },
  { id: "cash", label: "Cash" },
];

/**
 * Bill for the picked table: collect the payment, then free the table once it's wiped.
 * Test mode records a demo payment; with real payments on, staff mark it paid once the money is in
 * (UPI to the shop's UPI ID — shown here as a QR — card machine, or cash).
 */
export function SettleCard({ t, shop, payments, menu, now, onPay, onCleaned, onAction }: {
  t: CounterTable | null;
  shop: ShopReceiptSettings;
  payments: PaymentSettings;
  menu: { id: string; name: string; price: number }[];
  now: number;
  onPay: (table: number, method: PayMethod, splits?: PaymentSplit[]) => Promise<void>;
  onCleaned: (table: number) => Promise<void>;
  onAction: (payload: Record<string, unknown>, done?: string) => Promise<void>;
}) {
  const [picked, setPicked] = useState<{ table: number; method: PayMethod } | null>(null);
  const [upiOpen, setUpiOpen] = useState(false);
  const [posOpen, setPosOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [billOpen, setBillOpen] = useState(false);
  const [ordersOpen, setOrdersOpen] = useState(false);
  const [discountOpen, setDiscountOpen] = useState(false);
  const [splitOpen, setSplitOpen] = useState(false);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  const shell = "lift relative flex min-h-0 flex-col overflow-hidden rounded-3xl bg-ink px-4 py-3.5 text-white";
  const circle = <span aria-hidden="true" className="pointer-events-none absolute -top-16 -right-12 size-48 rounded-full bg-white/5" />;

  if (!t || t.rounds === 0) {
    return (
      <div className={shell}>
        {circle}
        <b className="text-[16px] font-extrabold">{t ? `Table ${t.table} is ${t.status === "seated" ? "looking at the menu" : "free"}` : "Settle a table"}</b>
        <p className="mt-1 text-[12.5px] font-semibold text-white/60">{t ? "Nothing ordered yet." : "Tap a table on the floor to see its bill here."}</p>
        <p className="mt-auto text-center text-[10.5px] font-semibold text-white/45">
          {payments.live ? "Mark a bill paid once the money is in" : "Payments here are test mode — no real charge"}
        </p>
      </div>
    );
  }

  const paid = Boolean(t.paidAt);
  // the ways this shop takes money; the guest's own "I'm paying by …" is picked first
  const methods = METHODS.filter((m) => payments.methods[m.id]);
  const claimedRaw = t.requests.findLast((r) => r.kind.startsWith("pay-"))?.kind.slice(4);
  const claimed = (claimedRaw && !claimedRaw.includes("+") ? claimedRaw : undefined) as PayMethod | undefined;
  const claimedSplit = claimedRaw?.includes("+") ? claimedRaw.toUpperCase() : undefined;
  const allowed = (m: PayMethod | undefined) => (m && methods.some((x) => x.id === m) ? m : undefined);
  const method: PayMethod = allowed(picked?.table === t.table ? picked.method : undefined) ?? allowed(claimed) ?? methods[0]?.id ?? "cash";
  const setMethod = (m: PayMethod) => setPicked({ table: t.table, method: m });
  const upiQr = payments.live && method === "upi" && canShowUpi(payments);
  const posReady = payments.live && method === "card" && canUsePos(payments);
  const modeNote = payments.live ? "" : " · test mode";
  const bill = buildThermalBillData({
    shop,
    table: t.table,
    sessionId: t.sessionId,
    customerName: t.customerName,
    lines: t.lines,
    subtotal: t.subtotal,
    gst: t.gst,
    serviceCharge: t.serviceCharge,
    discount: t.discount,
    total: t.total,
    paidAt: t.paidAt,
    payment: t.payment,
    now,
  });

  // Items + GST (+ service charge) (− discount), shown in the small line under the buttons
  const money = (n: number) => (Number.isInteger(n) ? rupees(n) : formatINR(n)); // ₹640, ₹34.50
  const breakdown =
    `Items ${money(t.subtotal)} + GST ${money(t.gst)}` +
    (t.serviceCharge > 0 ? ` + Svc ${money(t.serviceCharge)}` : "") +
    (t.discount && t.discount.amount > 0 ? ` − Disc ${money(t.discount.amount)}` : "");

  const collectAndShowBill = async () => {
    await run(async () => {
      await onPay(t.table, method);
      setBillOpen(true);
    });
  };

  return (
    <>
    <div className={shell}>
      {circle}
      {/* one strip: the amount, then edit order / discount / split and the bill (preview, download, print) */}
      <div key={`${t.table}-${paid}`} className="relative flex animate-[rise_.45s_backwards] items-end gap-2">
        <div className="min-w-0">
          <small className="block truncate text-[11px] font-semibold text-white/60">
            {paid
              ? t.payment?.splits?.length
                ? `Table ${t.table} paid by ${t.payment.splits.map((s) => `${s.method.toUpperCase()} ${money(s.amount)}`).join(" + ")}`
                : `Table ${t.table} paid by ${t.payment?.method.toUpperCase()}`
              : claimedSplit
                ? `To collect · guest paying by ${claimedSplit}`
                : claimed
                  ? `To collect · guest ${claimed === "upi" ? "says paid by UPI" : `paying by ${claimed}`}`
                  : t.billRequestedAt
                    ? `To collect · asked ${ago(now - t.billRequestedAt)} ago`
                    : `To collect · Table ${t.table}`}
          </small>
          <b className="block text-[24px] leading-tight font-extrabold tracking-tight">{rupees(paid ? t.payment?.amount ?? t.total : t.total)}</b>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-1 pb-0.5">
          <button type="button" onClick={() => setOrdersOpen(true)} title="Orders — change status, items or quantities" aria-label="Manage orders" className="grid size-7 shrink-0 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/25">
            <ClipboardEdit className="size-3.5" />
          </button>
          {!paid && (
            <button type="button" onClick={() => setDiscountOpen(true)} title="Discount" aria-label="Discount" className="grid size-7 shrink-0 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/25">
              <Percent className="size-3.5" />
            </button>
          )}
          <button type="button" onClick={() => setSplitOpen(true)} title="Split the bill" aria-label="Split the bill" className="grid size-7 shrink-0 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/25">
            <Users className="size-3.5" />
          </button>
          <button type="button" onClick={() => setBillOpen(true)} title="Preview thermal bill" aria-label="Preview thermal bill" className="grid size-7 shrink-0 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/25">
            <ReceiptText className="size-3.5" />
          </button>
          <button type="button" onClick={() => downloadThermalBillPng(bill)} title="Download PNG bill" aria-label="Download PNG bill" className="grid size-7 shrink-0 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/25">
            <Download className="size-3.5" />
          </button>
          <button type="button" onClick={() => printThermalBill(bill)} title="Print thermal bill" aria-label="Print thermal bill" className="grid size-7 shrink-0 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/25">
            <Printer className="size-3.5" />
          </button>
        </div>
      </div>

      {paid ? (
        <div className="relative mt-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => run(() => onCleaned(t.table))}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-[14px] bg-white text-[14px] font-extrabold text-ink hover:bg-leaf-100 disabled:opacity-60"
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Table wiped — free it
          </button>
          <p className="mt-1.5 text-center text-[10.5px] font-semibold text-white/45">
            Paid {ago(now - (t.paidAt ?? now))} ago · {breakdown}
            {t.payment?.mode === "counter" ? "" : " · test mode"}
          </p>
        </div>
      ) : (
        <div className="relative mt-2.5">
          <div className="flex gap-2">
            <div className="grid flex-1 auto-cols-fr grid-flow-col gap-1 rounded-[14px] bg-white/10 p-1">
              {methods.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={method === m.id}
                  onClick={() => setMethod(m.id)}
                  className={`relative h-9 rounded-[11px] text-[13px] font-extrabold ${method === m.id ? "text-ink" : "text-white/80 hover:bg-white/10"}`}
                >
                  {method === m.id && <motion.span layoutId="settle-method" transition={{ type: "spring", stiffness: 500, damping: 36 }} className="absolute inset-0 rounded-[11px] bg-white" />}
                  <span className="relative">{m.label}</span>
                </button>
              ))}
            </div>
            {upiQr && (
              <button
                type="button"
                onClick={() => setUpiOpen(true)}
                title="Show the UPI QR for this bill"
                aria-label="Show the UPI QR for this bill"
                className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-white/10 text-white hover:bg-white/25"
              >
                <QrCode className="size-5" />
              </button>
            )}
            {posReady && (
              <button
                type="button"
                onClick={() => setPosOpen(true)}
                title={`Send to POS (${payments.pos?.deviceName || "EDC"})`}
                aria-label="Send to POS machine"
                className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-white/10 text-white hover:bg-white/25"
              >
                <CreditCard className="size-5" />
              </button>
            )}
            {methods.length >= 2 && (
              <button
                type="button"
                onClick={() => setSplitOpen(true)}
                title="Split payment across 2 methods"
                aria-label="Split payment"
                className="flex h-11 shrink-0 items-center gap-1 rounded-[14px] bg-white/10 px-3 text-[12.5px] font-extrabold text-white hover:bg-white/25"
              >
                <Users className="size-3.5" /> Split
              </button>
            )}
            <button
              type="button"
              disabled={busy || methods.length === 0}
              onClick={() => (posReady ? setPosOpen(true) : void collectAndShowBill())}
              className="flex h-11 items-center gap-2 rounded-[14px] bg-leaf-500 px-4 text-[14px] font-extrabold text-white hover:bg-leaf-600 hover:shadow-[0_8px_20px_rgb(127_165_58/0.45)] disabled:opacity-60"
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} {posReady ? "POS" : "Collect"}
            </button>
          </div>
          <p className="mt-1.5 text-center text-[10.5px] font-semibold text-white/45">
            {breakdown}
            {modeNote}
          </p>
        </div>
      )}
    </div>
    {billOpen && <ThermalBillModal bill={bill} onClose={() => setBillOpen(false)} />}
    {upiOpen && !paid && (
      <UpiCollectModal
        payments={payments}
        amount={t.total}
        note={`${shop.name} · Table ${t.table}`}
        title={`Table ${t.table} · scan to pay`}
        onClose={() => setUpiOpen(false)}
        onPaid={async () => {
          await onPay(t.table, "upi");
          setUpiOpen(false);
          setBillOpen(true);
        }}
      />
    )}
    {posOpen && !paid && (
      <PosCollectModal
        payments={payments}
        amount={t.total}
        title={`Table ${t.table} · POS card payment`}
        onClose={() => setPosOpen(false)}
        onPaid={async () => {
          await onPay(t.table, "card");
          setPosOpen(false);
          setBillOpen(true);
        }}
      />
    )}
    {ordersOpen && (
      <ManageOrdersModal
        table={t.table}
        paid={paid}
        rounds={t.activeRounds}
        menu={menu}
        onAction={onAction}
        onClose={() => setOrdersOpen(false)}
      />
    )}
    {discountOpen && (
      <DiscountModal
        table={t.table}
        initial={t.discount}
        onAction={onAction}
        onClose={() => setDiscountOpen(false)}
      />
    )}
    {splitOpen && (
      <SplitBillModal
        grandTotal={t.total}
        payments={payments}
        paid={paid}
        upiNote={`${shop.name} · Table ${t.table}`}
        onCollectSplit={async (splits) => {
          await onPay(t.table, splits[0].method, splits);
          setBillOpen(true);
        }}
        onClose={() => setSplitOpen(false)}
      />
    )}
    </>
  );
}

export function ThermalBillModal({ bill, onClose }: { bill: ThermalBillData; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/50 p-4 backdrop-blur-xs" onClick={onClose}>
      <div
        className="flex max-h-[90dvh] w-full max-w-[400px] flex-col overflow-hidden rounded-3xl bg-surface shadow-lift"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line bg-white px-5 py-3.5">
          <div>
            <b className="text-[15px] font-extrabold text-ink">Thermal Bill · {bill.orderType === "Takeaway" ? `Takeaway ${bill.tokenNo}` : bill.tableNo}</b>
            <p className="text-[11px] font-semibold text-muted">{bill.billNo} · {bill.paid ? `Paid (${bill.paymentMode})` : "Unpaid preview"}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-8 place-items-center rounded-full bg-surface text-ink hover:bg-line">
            <X className="size-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-4">
          <ThermalBillPreview bill={bill} />
        </div>

        <div className="flex gap-2 border-t border-line bg-white p-3.5">
          <button
            type="button"
            onClick={() => downloadThermalBillPng(bill)}
            className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-line bg-surface text-[13px] font-extrabold text-ink hover:bg-line"
          >
            <Download className="size-4" /> Download PNG
          </button>
          <button
            type="button"
            onClick={() => printThermalBill(bill)}
            className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-ink text-[13px] font-extrabold text-white hover:bg-ink-soft"
          >
            <Printer className="size-4" /> Print Bill
          </button>
        </div>
      </div>
    </div>
  );
}

const ORDER_STAGES: { id: CounterRound["status"]; label: string }[] = [
  { id: "new", label: "Placed" },
  { id: "cooking", label: "Cooking" },
  { id: "ready", label: "Ready" },
  { id: "served", label: "Served" },
];

function ManageOrdersModal({
  table,
  paid,
  rounds,
  menu,
  onAction,
  onClose,
}: {
  table: number;
  paid: boolean;
  rounds: CounterRound[];
  menu: { id: string; name: string; price: number }[];
  onAction: (payload: Record<string, unknown>, done?: string) => Promise<void>;
  onClose: () => void;
}) {
  const [addMenuId, setAddMenuId] = useState(menu[0]?.id ?? "");
  const [busy, setBusy] = useState(false);

  const run = async (payload: Record<string, unknown>, msg?: string) => {
    setBusy(true);
    try {
      await onAction(payload, msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/50 p-4 backdrop-blur-xs" onClick={onClose}>
      <div
        className="flex max-h-[90dvh] w-full max-w-[520px] flex-col overflow-hidden rounded-3xl bg-white text-ink shadow-lift"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <div>
            <b className="text-[15.5px] font-extrabold">Manage Orders · Table {table}</b>
            <p className="text-[11.5px] font-semibold text-muted">Update order status or edit items &amp; quantities</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-8 place-items-center rounded-full bg-surface hover:bg-line">
            <X className="size-4" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-5">
          {rounds.length === 0 ? (
            <p className="py-6 text-center text-[13px] font-semibold text-muted">No orders on this table yet.</p>
          ) : (
            rounds.map((r, idx) => (
              <div key={r.id} className="rounded-2xl border border-line bg-surface p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <b className="text-[13.5px] font-extrabold">Order #{r.code} · Round {idx + 1}</b>
                  {!paid && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void run({ action: "cancel-round", roundId: r.id }, `Order #${r.code} cancelled`)}
                      className="flex items-center gap-1 rounded-full bg-[#fdecea] px-2.5 py-1 text-[11px] font-extrabold text-nonveg hover:bg-nonveg hover:text-white disabled:opacity-60"
                    >
                      <Trash2 className="size-3" /> Cancel order
                    </button>
                  )}
                </div>

                {/* Status stepper */}
                <div className="mt-2.5 grid grid-cols-4 gap-1 rounded-xl bg-white p-1">
                  {ORDER_STAGES.map((st) => {
                    const active = r.status === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        disabled={busy}
                        onClick={() => void run({ action: "set-round-status", roundId: r.id, status: st.id }, `Order #${r.code} → ${st.label}`)}
                        className={`h-8 rounded-lg text-[11.5px] font-extrabold transition-colors ${
                          active ? "bg-ink text-white" : "text-ink/65 hover:bg-surface"
                        }`}
                      >
                        {st.label}
                      </button>
                    );
                  })}
                </div>

                {/* Items */}
                <ul className="mt-3 divide-y divide-dashed divide-line">
                  {r.items.map((it) => (
                    <li key={it.id} className="flex items-center justify-between gap-2 py-2 text-[13px]">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-bold">{it.name}</p>
                        <p className="text-[11px] font-semibold text-muted">{formatINR(it.price)} each</p>
                      </div>
                      {!paid ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void run({ action: "update-item-qty", roundId: r.id, itemId: it.id, qty: it.qty - 1 })}
                            className="grid size-7 place-items-center rounded-full bg-white shadow-xs hover:bg-line disabled:opacity-50"
                            aria-label={`Decrease ${it.name}`}
                          >
                            <Minus className="size-3.5" />
                          </button>
                          <span className="w-6 text-center font-extrabold tabular-nums">{it.qty}</span>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void run({ action: "update-item-qty", roundId: r.id, itemId: it.id, qty: it.qty + 1 })}
                            className="grid size-7 place-items-center rounded-full bg-white shadow-xs hover:bg-line disabled:opacity-50"
                            aria-label={`Increase ${it.name}`}
                          >
                            <Plus className="size-3.5" />
                          </button>
                        </div>
                      ) : (
                        <span className="font-bold">× {it.qty}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}

          {!paid && menu.length > 0 && (
            <div className="flex items-center gap-2 rounded-2xl border border-dashed border-ink/20 p-3">
              <select
                value={addMenuId}
                onChange={(e) => setAddMenuId(e.target.value)}
                className="h-10 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-[13px] font-semibold outline-none"
              >
                {menu.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({formatINR(m.price, { whole: true })})
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy || !addMenuId}
                onClick={() => void run({ action: "add-item", table, menuId: addMenuId, qty: 1 }, "Item added")}
                className="h-10 shrink-0 rounded-xl bg-leaf-500 px-4 text-[13px] font-extrabold text-white hover:bg-leaf-600 disabled:opacity-60"
              >
                + Add item
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function DiscountModal({
  table,
  initial,
  onAction,
  onClose,
}: {
  table: number;
  initial: CounterTable["discount"];
  onAction: (payload: Record<string, unknown>, done?: string) => Promise<void>;
  onClose: () => void;
}) {
  const [type, setType] = useState<"percent" | "flat">(initial?.type ?? "percent");
  const [value, setValue] = useState(initial ? String(initial.value) : "");
  const [reason, setReason] = useState(initial?.reason ?? "");
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const num = Number(value);
      await onAction(
        { action: "set-discount", table, discount: num > 0 ? { type, value: num, reason } : null },
        num > 0 ? "Discount applied" : "Discount removed",
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/50 p-4 backdrop-blur-xs" onClick={onClose}>
      <form
        onSubmit={(e) => void submit(e)}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[380px] overflow-hidden rounded-3xl bg-white text-ink shadow-lift"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <b className="text-[15.5px] font-extrabold">Discount · Table {table}</b>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-8 place-items-center rounded-full bg-surface hover:bg-line">
            <X className="size-4" />
          </button>
        </div>

        <div className="space-y-3.5 p-5 text-[13px]">
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-surface p-1">
            <button
              type="button"
              onClick={() => setType("percent")}
              className={`h-9 rounded-lg font-extrabold ${type === "percent" ? "bg-ink text-white" : "text-ink/70"}`}
            >
              Percentage (%)
            </button>
            <button
              type="button"
              onClick={() => setType("flat")}
              className={`h-9 rounded-lg font-extrabold ${type === "flat" ? "bg-ink text-white" : "text-ink/70"}`}
            >
              Flat Amount (₹)
            </button>
          </div>

          <label className="block">
            <span className="mb-1 block font-bold text-ink/80">{type === "percent" ? "Discount %" : "Discount Amount (₹)"}</span>
            <input
              type="number"
              min="0"
              max={type === "percent" ? 100 : 100000}
              step="any"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={type === "percent" ? "e.g. 10" : "e.g. 50"}
              className="h-10 w-full rounded-xl border border-line bg-surface px-3 font-semibold outline-none focus:border-ink focus:bg-white"
            />
          </label>

          <label className="block">
            <span className="mb-1 block font-bold text-ink/80">Reason (optional)</span>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Regular guest, coupon"
              className="h-10 w-full rounded-xl border border-line bg-surface px-3 font-semibold outline-none focus:border-ink focus:bg-white"
            />
          </label>
        </div>

        <div className="flex gap-2 border-t border-line bg-surface px-5 py-3.5">
          {initial && (
            <button
              type="button"
              disabled={saving}
              onClick={() =>
                void (async () => {
                  setSaving(true);
                  await onAction({ action: "set-discount", table, discount: null }, "Discount removed");
                  setSaving(false);
                  onClose();
                })()
              }
              className="h-10 rounded-xl border border-line bg-white px-3.5 text-[12.5px] font-bold text-nonveg hover:bg-[#fdecea]"
            >
              Clear
            </button>
          )}
          <button type="submit" disabled={saving} className="h-10 flex-1 rounded-xl bg-ink text-[13px] font-extrabold text-white hover:bg-ink-soft disabled:opacity-60">
            {saving ? "Saving…" : "Apply Discount"}
          </button>
        </div>
      </form>
    </div>
  );
}
