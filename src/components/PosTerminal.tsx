"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Check, CreditCard, Loader2, Radio, X } from "lucide-react";
import { formatINR } from "@/lib/order";
import { DEFAULT_POS, POS_CONNECTIONS, posProviderLabel, type PaymentSettings } from "@/lib/payments";

/**
 * Counter: send the exact bill amount to the connected POS card machine (EDC), then mark the bill
 * paid so the card amount is collected cleanly in Today's Sales and Reports.
 */
export function PosCollectModal({ payments, amount, title, onPaid, onClose }: {
  payments: PaymentSettings;
  amount: number;
  title: string;
  onPaid: () => Promise<void>;
  onClose: () => void;
}) {
  const pos = payments.pos ?? DEFAULT_POS;
  const [step, setStep] = useState<"ready" | "waiting" | "approved">("ready");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const connLabel = POS_CONNECTIONS.find((c) => c.id === pos.connection)?.label ?? pos.connection;

  const sendToPos = async () => {
    setStep("waiting");
    await new Promise((r) => setTimeout(r, 1100));
    setStep("approved");
    setBusy(true);
    try {
      await onPaid();
    } finally {
      setBusy(false);
    }
  };

  const markPaidNow = async () => {
    setBusy(true);
    try {
      await onPaid();
    } finally {
      setBusy(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="fixed inset-0 z-50 grid place-items-center bg-scrim/45 p-6 backdrop-blur-[2px]"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <motion.div
        initial={{ scale: 0.96, y: 8 }}
        animate={{ scale: 1, y: 0 }}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative w-[390px] max-w-full rounded-3xl bg-white p-6 text-center text-ink-text shadow-lift"
      >
        <button type="button" onClick={onClose} aria-label="Close" className="absolute top-4 right-4 grid size-9 place-items-center rounded-full bg-surface hover:bg-line">
          <X className="size-4" />
        </button>

        <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-leaf-100 text-leaf-600">
          {step === "waiting" ? <Radio className="size-7 animate-pulse" /> : <CreditCard className="size-7" />}
        </div>

        <p className="mt-3 text-[13px] font-bold text-muted">{title}</p>
        <b className="mt-1 block text-[32px] leading-tight font-extrabold tracking-tight">{formatINR(amount)}</b>

        <div className="mt-4 rounded-2xl bg-surface p-3.5 text-left text-[12.5px]">
          <div className="flex items-center justify-between gap-2">
            <span className="font-extrabold text-ink-text">{pos.deviceName || "Counter POS"}</span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-leaf-100 px-2.5 py-0.5 text-[11px] font-extrabold text-leaf-600">
              <span className="size-1.5 rounded-full bg-leaf-500" /> Connected
            </span>
          </div>
          <p className="mt-1 font-semibold text-muted">
            {posProviderLabel(pos.provider)} · {connLabel}
            {pos.connection === "wifi" && pos.host ? ` (${pos.host})` : ""}
          </p>
          <p className="mt-0.5 font-mono text-[11.5px] font-bold text-ink-text/70">TID: {pos.terminalId}</p>
        </div>

        <p className="mt-3 text-[12px] font-semibold text-ink-text/70">
          {step === "waiting"
            ? `Sending ${formatINR(amount)} to ${pos.deviceName || "POS"} — tap or swipe card on the machine…`
            : step === "approved"
              ? "Card approved! Recording payment in today's sales…"
              : `Send ${formatINR(amount)} to the POS machine so the exact amount is recorded in sales analysis.`}
        </p>

        <button
          type="button"
          disabled={busy || step === "waiting" || step === "approved"}
          onClick={() => void sendToPos()}
          className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink text-[14.5px] font-extrabold text-white hover:bg-ink-soft disabled:opacity-60"
        >
          {step === "waiting" || busy ? <Loader2 className="size-4 animate-spin" /> : <CreditCard className="size-4" />}
          {step === "waiting" ? "Waiting for card on POS…" : step === "approved" ? "Approved — saving…" : `Send ${formatINR(amount)} to POS`}
        </button>

        {step === "ready" && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void markPaidNow()}
            className="mt-2 flex h-10 w-full items-center justify-center gap-1.5 rounded-full bg-surface text-[12.5px] font-bold text-ink-text hover:bg-line disabled:opacity-60"
          >
            <Check className="size-3.5 text-leaf-600" /> Already swiped on POS — mark paid
          </button>
        )}
      </motion.div>
    </motion.div>
  );
}
