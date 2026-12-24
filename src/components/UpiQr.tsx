"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Check, Loader2, X } from "lucide-react";
import QRCode from "qrcode";
import { formatINR } from "@/lib/order";
import { upiLink, type PaymentSettings } from "@/lib/payments";

/** A UPI QR for the exact amount: any UPI app scans it and pays the shop's UPI ID directly. */
export function UpiQr({ payments, amount, note, className = "size-44" }: { payments: PaymentSettings; amount: number; note: string; className?: string }) {
  const link = upiLink(payments, amount, note);
  const [qr, setQr] = useState<{ link: string; svg: string } | null>(null);

  useEffect(() => {
    let live = true;
    void QRCode.toString(link, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#141414", light: "#ffffff" } }).then((svg) => {
      if (live) setQr({ link, svg });
    });
    return () => {
      live = false;
    };
  }, [link]);

  return (
    <div
      role="img"
      aria-label={`UPI QR code to pay ${formatINR(amount)} to ${payments.payeeName || payments.upiId}`}
      className={`shrink-0 overflow-hidden rounded-2xl bg-white p-1.5 [&_svg]:size-full ${className}`}
      dangerouslySetInnerHTML={{ __html: qr?.link === link ? qr.svg : "" }}
    />
  );
}

/**
 * Counter: show the guest a UPI QR for the bill, then mark it paid once the money shows in the
 * shop's UPI app (the app can't see the money arrive without a payment gateway).
 */
export function UpiCollectModal({ payments, amount, note, title, onPaid, onClose }: {
  payments: PaymentSettings;
  amount: number;
  note: string;
  title: string;
  onPaid: () => Promise<void>;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="fixed inset-0 z-50 grid place-items-center bg-scrim/45 p-6 backdrop-blur-[2px]"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <motion.div initial={{ scale: 0.96, y: 8 }} animate={{ scale: 1, y: 0 }} role="dialog" aria-modal="true" aria-label={title} className="relative w-[380px] max-w-full rounded-3xl bg-white p-6 text-center text-ink-text shadow-lift">
        <button type="button" onClick={onClose} aria-label="Close" className="absolute top-4 right-4 grid size-9 place-items-center rounded-full bg-surface hover:bg-line">
          <X className="size-4" />
        </button>
        <p className="text-[13px] font-bold text-muted">{title}</p>
        <b className="mt-1 block text-[30px] leading-tight font-extrabold tracking-tight">{formatINR(amount)}</b>
        <UpiQr payments={payments} amount={amount} note={note} className="mx-auto mt-4 size-56" />
        <p className="mt-3 text-[13.5px] font-extrabold">{payments.payeeName || payments.upiId}</p>
        <p className="text-[12px] font-semibold text-muted">{payments.upiId}</p>
        <p className="mt-3 rounded-2xl bg-surface px-3 py-2 text-[12px] font-semibold text-ink-text/70">
          Ask the guest to scan with any UPI app. Mark it paid when the money shows in your UPI app or soundbox.
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onPaid();
            } finally {
              setBusy(false);
            }
          }}
          className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-leaf-500 text-[14.5px] font-extrabold text-white hover:bg-leaf-600 disabled:opacity-60"
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Money received — mark paid
        </button>
      </motion.div>
    </motion.div>
  );
}
