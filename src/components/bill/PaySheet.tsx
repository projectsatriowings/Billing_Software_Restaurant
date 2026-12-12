"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Banknote, ChevronDown, CreditCard, Info, LayoutGrid, Loader2, QrCode, Smartphone, X } from "lucide-react";
import { UpiQr } from "@/components/UpiQr";
import type { PayMethod } from "@/lib/api-types";
import { formatINR } from "@/lib/order";
import { phoneKind, posProviderLabel, UPI_APPS, upiAppLink, upiLink, type PaymentSettings, type PhoneKind, type UpiAppId } from "@/lib/payments";

const TABS: { id: PayMethod; label: string; Icon: typeof Smartphone }[] = [
  { id: "upi", label: "UPI", Icon: Smartphone },
  { id: "card", label: "Card", Icon: CreditCard },
  { id: "cash", label: "Cash", Icon: Banknote },
];

/**
 * "Pay now" sheet on the guest's phone: UPI / Card / Cash. UPI lists the UPI apps — each opens
 * with the shop and the bill amount already filled in (on Android, "Other UPI apps" shows every
 * UPI app on the phone). After paying, the guest taps "I've paid" and the counter confirms.
 */
export function PaySheet({
  open,
  onClose,
  methods,
  method,
  onMethod,
  realPay,
  upiReady,
  payments,
  shopName,
  total,
  note,
  paying,
  error,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  methods: PayMethod[];
  method: PayMethod;
  onMethod: (m: PayMethod) => void;
  /** false = test mode, no real money */
  realPay: boolean;
  /** the shop has a UPI ID guests can pay to */
  upiReady: boolean;
  payments: PaymentSettings;
  shopName: string;
  total: number;
  note: string;
  paying: boolean;
  error: string | null;
  onConfirm: () => void;
}) {
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center">
          <motion.button
            type="button"
            aria-label="Close"
            className="absolute inset-0 bg-scrim/40 backdrop-blur-[2px]"
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Pay the bill"
            className="relative flex max-h-[90dvh] w-full max-w-[440px] flex-col rounded-t-[32px] bg-white pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 320, damping: 32 }}
          >
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line" />
            <div className="flex items-start justify-between px-5">
              <div>
                <p className="text-[12px] font-bold text-muted">Pay {shopName}</p>
                <h2 className="text-[28px] leading-tight font-extrabold tracking-tight">{formatINR(total)}</h2>
              </div>
              <button type="button" onClick={onClose} aria-label="Close" className="grid size-10 place-items-center rounded-full bg-surface">
                <X className="size-5" />
              </button>
            </div>

            {methods.length > 1 && (
              <div role="tablist" aria-label="Pay with" className="mx-5 mt-4 grid gap-1 rounded-full bg-surface p-1" style={{ gridTemplateColumns: `repeat(${methods.length}, minmax(0, 1fr))` }}>
                {TABS.filter((t) => methods.includes(t.id)).map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={method === id}
                    onClick={() => onMethod(id)}
                    className={`flex h-11 items-center justify-center gap-1.5 rounded-full text-[14px] font-bold transition-colors ${method === id ? "bg-white shadow-soft" : "text-muted"}`}
                  >
                    <Icon className="size-[17px]" /> {label}
                  </button>
                ))}
              </div>
            )}

            <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-4">
              {method === "upi" && realPay && upiReady ? (
                <UpiApps payments={payments} total={total} note={note} shopName={shopName} />
              ) : (
                <MethodNote method={method} realPay={realPay} upiReady={upiReady} payments={payments} />
              )}
            </div>

            <div className="px-5 pt-3">
              {error && <p className="mb-2 text-center text-[12.5px] font-semibold text-nonveg">{error}</p>}
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                disabled={paying}
                onClick={onConfirm}
                className="flex h-14 w-full items-center justify-between rounded-full bg-leaf-500 pr-2 pl-6 text-[15px] font-semibold text-white shadow-lift disabled:opacity-80"
              >
                <span className="flex items-center gap-2">
                  {paying && <Loader2 className="size-5 animate-spin" />}
                  {confirmLabel(method, realPay, upiReady, paying)}
                </span>
                <span className="rounded-full bg-white/20 px-4 py-2.5 text-[14px] font-bold">{formatINR(total, { whole: true })}</span>
              </motion.button>
              {method === "upi" && realPay && upiReady && (
                <p className="mt-2 text-center text-[11.5px] font-semibold text-muted">Tap this once the payment goes through in your UPI app.</p>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

function confirmLabel(method: PayMethod, realPay: boolean, upiReady: boolean, paying: boolean) {
  if (paying) return realPay ? "Telling the counter…" : "Processing…";
  if (!realPay) return method === "cash" ? "Confirm cash payment" : `Pay with ${method === "upi" ? "UPI" : "Card"}`;
  if (method === "upi") return upiReady ? "I've paid" : "Pay by UPI at the counter";
  if (method === "card") return "Ask for the card machine";
  return "I'll pay cash";
}

/** Card / cash / test mode: what happens next, in one card. */
function MethodNote({ method, realPay, upiReady, payments }: { method: PayMethod; realPay: boolean; upiReady: boolean; payments: PaymentSettings }) {
  const pos = payments.pos;
  const posReady = Boolean(payments.methods.card && pos?.connected && pos.terminalId.trim());
  const text = !realPay
    ? { title: "Test mode", body: "No real money moves. Real payments switch on when the restaurant goes live.", Icon: Info }
    : method === "upi"
      ? { title: "Pay by UPI at the counter", body: upiReady ? "" : "This restaurant hasn't added its UPI ID yet — the counter shows you its QR code.", Icon: Smartphone }
      : method === "card"
        ? {
            title: "The waiter brings the card machine",
            body: posReady && pos ? `${pos.deviceName || posProviderLabel(pos.provider)} · the amount is set on the machine` : "Debit or credit card, tapped or inserted at your table.",
            Icon: CreditCard,
          }
        : { title: "Pay cash at your table", body: "A waiter comes to collect it. Your bill turns paid once the counter has it.", Icon: Banknote };
  return (
    <div className="flex items-start gap-3 rounded-3xl bg-surface p-4">
      <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-white text-leaf-600">
        <text.Icon className="size-5" />
      </span>
      <div>
        <p className="text-[14.5px] font-extrabold">{text.title}</p>
        {text.body && <p className="mt-0.5 text-[12.5px] font-semibold text-muted">{text.body}</p>}
      </div>
    </div>
  );
}

function UpiAppIcon({ id }: { id: UpiAppId }) {
  if (id === "gpay") {
    return (
      <span className="grid size-11 place-items-center rounded-2xl border border-line bg-white shadow-xs" aria-hidden="true">
        <svg viewBox="0 0 24 24" className="size-6">
          <path fill="#4285F4" d="M23.5 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.57-5.17 3.57-8.82z" />
          <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
          <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
          <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
        </svg>
      </span>
    );
  }
  if (id === "phonepe") {
    return (
      <span className="grid size-11 place-items-center rounded-2xl bg-[#5f259f] shadow-xs" aria-hidden="true">
        <svg viewBox="0 0 24 24" className="size-6" fill="none">
          <path
            d="M17.2 8.2H9.8l-.6-.9c-.4-.6-.9-.9-1.6-.9H5.4v1.8h2c.3 0 .5.1.7.4l.9 1.4H6.5v1.8h2.6v4.8c0 1.4 1 2.4 2.4 2.4 1.1 0 1.9-.5 2.4-1.3V19h2V10h1.3V8.2zm-3.3 6.2c-.3.9-1 1.4-1.8 1.4-.6 0-1-.4-1-1.1v-2.9h2.8v2.6z"
            fill="#ffffff"
          />
          <rect x="6" y="5" width="11.5" height="1.6" rx="0.8" fill="#ffffff" />
        </svg>
      </span>
    );
  }
  if (id === "paytm") {
    return (
      <span className="grid size-11 place-items-center rounded-2xl border border-line bg-white shadow-xs" aria-hidden="true">
        <svg viewBox="0 0 40 16" className="w-8">
          <text x="2" y="12" fontFamily="system-ui, -apple-system, sans-serif" fontWeight="900" fontSize="10.5" letterSpacing="-0.4">
            <tspan fill="#002970">Pay</tspan>
            <tspan fill="#00baf2">tm</tspan>
          </text>
        </svg>
      </span>
    );
  }
  return (
    <span className="grid size-11 place-items-center rounded-2xl border border-line bg-white shadow-xs" aria-hidden="true">
      <svg viewBox="0 0 24 24" className="size-6">
        <path d="M5 4l8 8-8 8h4.2l8-8-8-8H5z" fill="#f47920" />
        <path d="M10.5 4l8 8-8 8h4.2l8-8-8-8h-4.2z" fill="#008c45" />
      </svg>
    </span>
  );
}

/** The UPI apps, each opening with the shop + amount filled in; the QR for paying from another phone. */
function UpiApps({ payments, total, note, shopName }: { payments: PaymentSettings; total: number; note: string; shopName: string }) {
  // the sheet only draws after a tap, so the browser is known here
  const [kind] = useState<PhoneKind>(() => phoneKind(typeof navigator === "undefined" ? "" : navigator.userAgent));
  const [qrOpen, setQrOpen] = useState(kind === "other");
  const [launch, setLaunch] = useState<{ name: string; state: "opening" | "missing" | "back" } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // leaving the page = the app opened; still here after a moment = it's probably not installed
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === "hidden") {
        if (timer.current) clearTimeout(timer.current);
        setLaunch((l) => (l ? { ...l, state: "back" } : l));
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const opened = (name: string) => {
    setLaunch({ name, state: "opening" });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setLaunch((l) => (l && l.state === "opening" ? { ...l, state: "missing" } : l)), 2500);
  };

  const apps = UPI_APPS.map((a) => ({ ...a, href: upiAppLink(a, kind, payments, total, note) })).filter((a) => a.href);

  return (
    <div>
      {kind !== "other" && (
        <>
          <p className="text-[13px] font-bold">Pay with your UPI app</p>
          <p className="text-[12px] font-semibold text-muted">The amount {formatINR(total)} is filled in for you — just check and enter your UPI PIN.</p>
          <div className="mt-3 grid grid-cols-4 gap-2">
            {apps.map((a) => (
              <a key={a.id} href={a.href!} onClick={() => opened(a.name)} className="flex flex-col items-center gap-1.5 rounded-2xl bg-surface px-1 py-3 active:scale-95">
                <UpiAppIcon id={a.id} />
                <span className="text-center text-[11.5px] leading-tight font-bold">{a.name}</span>
              </a>
            ))}
          </div>
          {kind === "android" && (
            <a
              href={upiLink(payments, total, note)}
              onClick={() => opened("your UPI app")}
              className="mt-2 flex h-12 items-center justify-center gap-2 rounded-full border-[1.5px] border-ink-text/10 text-[13.5px] font-bold active:scale-[0.99]"
            >
              <LayoutGrid className="size-4 text-leaf-600" /> Other UPI apps on this phone
            </a>
          )}
          <AnimatePresence>
            {launch && launch.state !== "opening" && (
              <motion.p
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                role="status"
                className={`mt-3 rounded-2xl px-3.5 py-2.5 text-[12.5px] font-bold ${launch.state === "missing" ? "bg-[#fdf5e1] text-[#7a5600]" : "bg-leaf-50 text-leaf-600"}`}
              >
                {launch.state === "missing"
                  ? `${launch.name} didn't open — it may not be on this phone. Try another app${kind === "android" ? " or “Other UPI apps”" : ""}, or scan the QR.`
                  : `Back from ${launch.name}? Once the payment shows as successful, tap “I've paid”.`}
              </motion.p>
            )}
          </AnimatePresence>
        </>
      )}

      <div className="mt-3 rounded-3xl bg-surface">
        <button
          type="button"
          aria-expanded={qrOpen}
          onClick={() => setQrOpen((o) => !o)}
          className="flex w-full items-center gap-3 px-4 py-3 text-left"
        >
          <QrCode className="size-5 shrink-0 text-leaf-600" />
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] font-bold">{kind === "other" ? "Scan with your phone's UPI app" : "Paying from another phone?"}</span>
            <span className="block truncate text-[11.5px] font-semibold text-muted">
              {payments.payeeName || shopName} · {payments.upiId}
            </span>
          </span>
          <ChevronDown className={`size-4 shrink-0 transition-transform ${qrOpen ? "rotate-180" : ""}`} />
        </button>
        <AnimatePresence initial={false}>
          {qrOpen && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
              <UpiQr payments={payments} amount={total} note={note} className="mx-auto mb-4 size-44" />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
