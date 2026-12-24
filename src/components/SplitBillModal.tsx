"use client";

import { useMemo, useState } from "react";
import { Minus, Plus, Users, X } from "lucide-react";
import { billOf, formatINR, type DiscountInput } from "@/lib/order";

interface Line {
  name: string;
  qty: number;
  price: number;
}

export function SplitBillModal({
  lines,
  serviceChargePct,
  cgstPct = 2.5,
  sgstPct = 2.5,
  discount,
  grandTotal,
  onClose,
}: {
  lines: Line[];
  serviceChargePct: number;
  cgstPct?: number;
  sgstPct?: number;
  discount?: DiscountInput | null;
  grandTotal: number;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<"equal" | "items">("equal");
  const [ways, setWays] = useState(2);
  const [picked, setPicked] = useState<Record<string, number>>({});

  const perPerson = Math.round((grandTotal / Math.max(1, ways)) * 100) / 100;

  const pickedShare = useMemo(() => {
    const selectedLines = lines
      .map((l) => ({ qty: Math.min(l.qty, picked[l.name] ?? 0), price: l.price }))
      .filter((l) => l.qty > 0);
    if (selectedLines.length === 0) return { subtotal: 0, gst: 0, serviceCharge: 0, total: 0 };
    const b = billOf(selectedLines, serviceChargePct, null, { cgstPct, sgstPct });
    // apply proportional discount if table had one
    const full = billOf(lines, serviceChargePct, discount, { cgstPct, sgstPct });
    const ratio = full.subtotal > 0 ? b.subtotal / full.subtotal : 0;
    const discShare = Math.round(full.discountAmount * ratio * 100) / 100;
    return {
      subtotal: b.subtotal,
      gst: b.gst,
      serviceCharge: b.serviceCharge,
      total: Math.max(0, Math.round((b.subtotal + b.gst + b.serviceCharge - discShare) * 100) / 100),
    };
  }, [lines, picked, serviceChargePct, cgstPct, sgstPct, discount]);

  const setPick = (name: string, max: number, delta: number) => {
    setPicked((p) => {
      const next = Math.min(max, Math.max(0, (p[name] ?? 0) + delta));
      return { ...p, [name]: next };
    });
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-scrim/50 p-4 backdrop-blur-xs" onClick={onClose}>
      <div
        className="flex max-h-[88dvh] w-full max-w-[400px] flex-col overflow-hidden rounded-3xl bg-white text-ink-text shadow-lift"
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
            onClick={() => setMode("equal")}
            className={`h-9 flex-1 rounded-xl text-[12.5px] font-extrabold ${mode === "equal" ? "bg-ink text-white" : "text-ink-text/70"}`}
          >
            Split Equally
          </button>
          <button
            type="button"
            onClick={() => setMode("items")}
            className={`h-9 flex-1 rounded-xl text-[12.5px] font-extrabold ${mode === "items" ? "bg-ink text-white" : "text-ink-text/70"}`}
          >
            Split by Items
          </button>
        </div>

        <div className="overflow-y-auto p-5">
          {mode === "equal" ? (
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
                    className={`rounded-full px-3 py-1 text-[12px] font-bold ${ways === n ? "bg-leaf-500 text-white" : "bg-surface text-ink-text/70"}`}
                  >
                    {n}×
                  </button>
                ))}
              </div>
              <div className="mt-5 rounded-2xl bg-leaf-50 p-4">
                <p className="text-[12px] font-bold text-leaf-600">Each person pays</p>
                <p className="mt-1 text-[28px] font-extrabold tracking-tight text-ink-text">{formatINR(perPerson)}</p>
              </div>
            </div>
          ) : (
            <div>
              <p className="mb-3 text-[12px] font-semibold text-muted">Tap + to pick items for one person&apos;s share:</p>
              <ul className="divide-y divide-dashed divide-line">
                {lines.map((l) => {
                  const sel = picked[l.name] ?? 0;
                  return (
                    <li key={l.name} className="flex items-center justify-between gap-2 py-2.5 text-[13px]">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-bold">{l.name}</p>
                        <p className="text-[11px] font-semibold text-muted">
                          {formatINR(l.price)} each · {l.qty} ordered
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setPick(l.name, l.qty, -1)}
                          className="grid size-7 place-items-center rounded-full bg-surface font-bold hover:bg-line"
                        >
                          <Minus className="size-3.5" />
                        </button>
                        <span className="w-5 text-center font-extrabold tabular-nums">{sel}</span>
                        <button
                          type="button"
                          onClick={() => setPick(l.name, l.qty, 1)}
                          className="grid size-7 place-items-center rounded-full bg-surface font-bold hover:bg-line"
                        >
                          <Plus className="size-3.5" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <div className="mt-4 space-y-1 rounded-2xl bg-leaf-50 p-3.5 text-[12.5px]">
                <div className="flex justify-between font-semibold text-ink-text/70">
                  <span>Selected items + tax/service</span>
                  <span>{formatINR(pickedShare.total)}</span>
                </div>
                <div className="flex justify-between font-extrabold text-ink-text">
                  <span>Remaining balance</span>
                  <span>{formatINR(Math.max(0, Math.round((grandTotal - pickedShare.total) * 100) / 100))}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
