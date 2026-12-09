"use client";

import { useState } from "react";
import { Check, Loader2, Minus, Plus, QrCode, Users, X } from "lucide-react";
import { UpiQr } from "@/components/UpiQr";
import type { PayMethod, PaymentSplit } from "@/lib/api-types";
import { formatINR } from "@/lib/order";
import { PAY_METHODS, canShowUpi, type PaymentSettings } from "@/lib/payments";

const round2 = (n: number) => Math.round(n * 100) / 100;

export function SplitBillModal({
  grandTotal,
  payments,
  paid = false,
  upiNote,
  collectLabel,
  onCollectSplit,
  onClose,
}: {
  grandTotal: number;
  payments: PaymentSettings;
  paid?: boolean;
  upiNote?: string;
  collectLabel?: string;
  onCollectSplit?: (splits: PaymentSplit[]) => Promise<void>;
  onClose: () => void;
}) {
  const enabledMethods = PAY_METHODS.filter((m) => payments.methods[m.id]);
  const [mode, setMode] = useState<"payment" | "equal">("payment");
  const [ways, setWays] = useState(2);

  const defaultM1: PayMethod = enabledMethods[0]?.id ?? "cash";
  const defaultM2: PayMethod = enabledMethods[1]?.id ?? enabledMethods[0]?.id ?? "upi";
  const initialA1 = grandTotal >= 2 ? Math.floor(grandTotal / 2) : round2(grandTotal / 2);
  const initialA2 = round2(grandTotal - initialA1);

  const [method1, setMethod1] = useState<PayMethod>(defaultM1);
  const [method2, setMethod2] = useState<PayMethod>(defaultM2);
  const [amount1Str, setAmount1Str] = useState<string>(String(initialA1));
  const [amount2Str, setAmount2Str] = useState<string>(String(initialA2));
  const [showUpiQr, setShowUpiQr] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const perPerson = round2(grandTotal / Math.max(1, ways));
  const canSplitPayment = enabledMethods.length >= 2;

  const pickMethod1 = (m: PayMethod) => {
    setError(null);
    if (m === method2) setMethod2(method1);
    setMethod1(m);
  };

  const pickMethod2 = (m: PayMethod) => {
    setError(null);
    if (m === method1) setMethod1(method2);
    setMethod2(m);
  };

  const handleAmount1Change = (val: string) => {
    setError(null);
    setAmount1Str(val);
    if (val.trim() === "") {
      setAmount2Str(String(round2(grandTotal)));
      return;
    }
    const n = Number(val);
    if (!Number.isFinite(n)) return;
    const clamped = round2(Math.min(grandTotal, Math.max(0, n)));
    setAmount2Str(String(round2(grandTotal - clamped)));
  };

  const handleAmount2Change = (val: string) => {
    setError(null);
    setAmount2Str(val);
    if (val.trim() === "") {
      setAmount1Str(String(round2(grandTotal)));
      return;
    }
    const n = Number(val);
    if (!Number.isFinite(n)) return;
    const clamped = round2(Math.min(grandTotal, Math.max(0, n)));
    setAmount1Str(String(round2(grandTotal - clamped)));
  };

  const a1 = round2(Number(amount1Str) || 0);
  const a2 = round2(Number(amount2Str) || 0);
  const sumOk = Math.abs(a1 + a2 - grandTotal) <= 0.01;
  const validSplit = canSplitPayment && method1 !== method2 && a1 > 0 && a2 > 0 && sumOk;

  const labelOf = (m: PayMethod) => enabledMethods.find((x) => x.id === m)?.label ?? m.toUpperCase();
  const upiAmount = method1 === "upi" ? a1 : method2 === "upi" ? a2 : 0;
  const upiQrAvailable = payments.live && canShowUpi(payments) && upiAmount > 0;

  const submitSplit = async () => {
    if (!onCollectSplit || !validSplit) return;
    setBusy(true);
    setError(null);
    try {
      await onCollectSplit([
        { method: method1, amount: a1 },
        { method: method2, amount: a2 },
      ]);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not record split payment");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/50 p-4 backdrop-blur-xs" onClick={onClose}>
      <div
        className="flex max-h-[88dvh] w-full max-w-[420px] flex-col overflow-hidden rounded-3xl bg-white text-ink shadow-lift"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Users className="size-4 text-leaf-600" />
            <b className="text-[15px] font-extrabold">Split Bill</b>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-8 place-items-center rounded-full bg-surface hover:bg-line">
            <X className="size-4" />
          </button>
        </div>

        <div className="flex gap-1.5 bg-surface p-2">
          <button
            type="button"
            onClick={() => setMode("payment")}
            className={`h-9 flex-1 rounded-xl text-[12.5px] font-extrabold ${mode === "payment" ? "bg-ink text-white" : "text-ink/70"}`}
          >
            Split by Payment
          </button>
          <button
            type="button"
            onClick={() => setMode("equal")}
            className={`h-9 flex-1 rounded-xl text-[12.5px] font-extrabold ${mode === "equal" ? "bg-ink text-white" : "text-ink/70"}`}
          >
            Split Equally
          </button>
        </div>

        <div className="overflow-y-auto p-5">
          {mode === "payment" ? (
            !canSplitPayment ? (
              <div className="rounded-2xl bg-surface p-4 text-center">
                <p className="text-[13.5px] font-bold text-ink">Split by payment needs at least 2 payment methods</p>
                <p className="mt-1 text-[12px] font-semibold text-muted">
                  Enable at least 2 methods (such as Cash and UPI) in Payments &amp; Wi-Fi.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between text-[12.5px] font-bold text-muted">
                  <span>Total Bill</span>
                  <span className="text-[15px] font-extrabold text-ink">{formatINR(grandTotal)}</span>
                </div>

                {/* First payment */}
                <div className="rounded-2xl bg-surface p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] font-extrabold uppercase tracking-wide text-muted">First Payment</span>
                    <div className="flex gap-1">
                      {enabledMethods.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => pickMethod1(m.id)}
                          className={`rounded-lg px-2.5 py-1 text-[12px] font-extrabold transition ${
                            method1 === m.id ? "bg-ink text-white" : "bg-white text-ink/70 hover:bg-line"
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="mt-2.5 flex items-center gap-2 rounded-xl bg-white px-3 py-2 ring-1 ring-line focus-within:ring-2 focus-within:ring-ink">
                    <span className="text-[14px] font-extrabold text-muted">₹</span>
                    <input
                      type="number"
                      min={0}
                      max={grandTotal}
                      step="any"
                      value={amount1Str}
                      onChange={(e) => handleAmount1Change(e.target.value)}
                      aria-label="First payment amount"
                      className="w-full bg-transparent text-[16px] font-extrabold text-ink outline-none tabular-nums"
                    />
                  </div>
                </div>

                {/* Second payment */}
                <div className="rounded-2xl bg-surface p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] font-extrabold uppercase tracking-wide text-muted">Second Payment</span>
                    <div className="flex gap-1">
                      {enabledMethods.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => pickMethod2(m.id)}
                          className={`rounded-lg px-2.5 py-1 text-[12px] font-extrabold transition ${
                            method2 === m.id ? "bg-ink text-white" : "bg-white text-ink/70 hover:bg-line"
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="mt-2.5 flex items-center gap-2 rounded-xl bg-white px-3 py-2 ring-1 ring-line focus-within:ring-2 focus-within:ring-ink">
                    <span className="text-[14px] font-extrabold text-muted">₹</span>
                    <input
                      type="number"
                      min={0}
                      max={grandTotal}
                      step="any"
                      value={amount2Str}
                      onChange={(e) => handleAmount2Change(e.target.value)}
                      aria-label="Second payment amount"
                      className="w-full bg-transparent text-[16px] font-extrabold text-ink outline-none tabular-nums"
                    />
                  </div>
                </div>

                {/* Summary */}
                <div className="space-y-1 rounded-2xl bg-leaf-50 p-3.5 text-[12.5px]">
                  <div className="flex justify-between font-semibold text-ink/75">
                    <span>{labelOf(method1)}</span>
                    <span className="tabular-nums">{formatINR(a1)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-ink/75">
                    <span>{labelOf(method2)}</span>
                    <span className="tabular-nums">{formatINR(a2)}</span>
                  </div>
                  <div className="flex justify-between border-t border-leaf-600/15 pt-1.5 font-extrabold text-ink">
                    <span>Total</span>
                    <span className="tabular-nums">{formatINR(round2(a1 + a2))}</span>
                  </div>
                </div>

                {upiQrAvailable && (
                  <div className="text-center">
                    <button
                      type="button"
                      onClick={() => setShowUpiQr((s) => !s)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3.5 py-1.5 text-[12px] font-bold text-ink hover:bg-line"
                    >
                      <QrCode className="size-3.5" />
                      {showUpiQr ? "Hide UPI QR" : `Show UPI QR (${formatINR(upiAmount)})`}
                    </button>
                    {showUpiQr && (
                      <div className="mt-3 rounded-2xl bg-surface p-3">
                        <UpiQr payments={payments} amount={upiAmount} note={upiNote ?? "Split Bill"} className="mx-auto size-36" />
                        <p className="mt-1.5 text-[11px] font-semibold text-muted">{payments.upiId}</p>
                      </div>
                    )}
                  </div>
                )}

                {error && <p className="text-center text-[12px] font-bold text-nonveg">{error}</p>}

                {!paid && onCollectSplit && (
                  <button
                    type="button"
                    disabled={!validSplit || busy}
                    onClick={() => void submitSplit()}
                    className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-leaf-500 text-[13.5px] font-extrabold text-white transition hover:bg-leaf-600 disabled:opacity-50"
                  >
                    {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
                    {collectLabel ?? `Collect ${labelOf(method1)} ${formatINR(a1)} + ${labelOf(method2)} ${formatINR(a2)}`}
                  </button>
                )}
              </div>
            )
          ) : (
            <div className="text-center">
              <p className="text-[12px] font-semibold text-muted">Total Bill: {formatINR(grandTotal)}</p>
              <div className="mt-4 flex items-center justify-center gap-4">
                <button
                  type="button"
                  onClick={() => setWays((w) => Math.max(2, w - 1))}
                  className="grid size-11 place-items-center rounded-full bg-surface hover:bg-line"
                  aria-label="Decrease people"
                >
                  <Minus className="size-4" />
                </button>
                <div className="min-w-[90px]">
                  <b className="block text-[28px] leading-none font-extrabold">{ways}</b>
                  <span className="text-[11.5px] font-semibold text-muted">people</span>
                </div>
                <button
                  type="button"
                  onClick={() => setWays((w) => Math.min(20, w + 1))}
                  className="grid size-11 place-items-center rounded-full bg-surface hover:bg-line"
                  aria-label="Increase people"
                >
                  <Plus className="size-4" />
                </button>
              </div>
              <div className="mt-4 flex justify-center gap-1.5">
                {[2, 3, 4, 5, 6].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setWays(n)}
                    className={`rounded-full px-3 py-1 text-[12px] font-bold ${ways === n ? "bg-leaf-500 text-white" : "bg-surface text-ink/70"}`}
                  >
                    {n}×
                  </button>
                ))}
              </div>
              <div className="mt-5 rounded-2xl bg-leaf-50 p-4">
                <p className="text-[12px] font-bold text-leaf-600">Each person pays</p>
                <p className="mt-1 text-[28px] font-extrabold tracking-tight text-ink">{formatINR(perPerson)}</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
