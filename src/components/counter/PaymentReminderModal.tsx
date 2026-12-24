"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, CalendarClock, Check, Crown, Loader2, ShieldCheck, Sparkles, X } from "lucide-react";
import { PLAN_LIST, planById, type BillingCycle, type PlanInfo, type TenantStatus } from "@/lib/plans";

interface SubSnapshot {
  plan: string;
  status: TenantStatus;
  billingCycle: BillingCycle;
  planExpiresAt: number | null;
  expired?: boolean;
  paymentReminderAt?: number | null;
  paymentReminderMsg?: string;
  tenantName?: string;
  ownerEmail?: string;
  razorpayReady?: boolean;
  plans?: PlanInfo[];
}

interface RazorpayResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayCtor {
  new (opts: Record<string, unknown>): { open: () => void };
}

const DAY = 86_400_000;
const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const fmtDate = (ms: number | null) =>
  ms ? new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "";

type ReminderKind = "overdue" | "due" | "trial-ended" | "trial-ending" | "manual";

function classify(d: SubSnapshot, now: number): { kind: ReminderKind; days: number | null; blocking: boolean } | null {
  if (d.status === "suspended") return null;
  const days = d.planExpiresAt !== null ? Math.ceil((d.planExpiresAt - now) / DAY) : null;
  if (d.status === "trial") {
    if (days !== null && days < 0) return { kind: "trial-ended", days, blocking: true };
    if (days !== null && days <= 7) return { kind: "trial-ending", days, blocking: false };
    if (d.paymentReminderAt) return { kind: "manual", days, blocking: false };
    return null;
  }
  if (days !== null && days < 0) return { kind: "overdue", days, blocking: true };
  if (days !== null && days <= 7) return { kind: "due", days, blocking: false };
  if (d.paymentReminderAt) return { kind: "manual", days, blocking: false };
  return null;
}

function dismissKey(d: SubSnapshot, kind: ReminderKind): string {
  const r = d.paymentReminderAt ?? 0;
  return `abc_pay_remind_dismiss:${d.tenantName ?? ""}:${kind}:${r}:${d.planExpiresAt ?? 0}`;
}

function loadRazorpaySdk(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === "undefined") return resolve(false);
    if ((window as unknown as { Razorpay?: unknown }).Razorpay) return resolve(true);
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.async = true;
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

export function PaymentReminderModal() {
  const pathname = usePathname();
  const [data, setData] = useState<SubSnapshot | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [dismissedFor, setDismissedFor] = useState<string | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<string | null>(null);
  const [cycle, setCycle] = useState<BillingCycle>("monthly");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const load = useCallback(
    () =>
      fetch("/api/counter/subscription", { cache: "no-store" })
        .then(async (res) => {
          if (!res.ok) return;
          const json = (await res.json()) as SubSnapshot;
          setData(json);
          setNow(Date.now());
          setSelectedPlan((prev) => prev ?? json.plan);
          setCycle((prev) => prev || json.billingCycle || "monthly");
        })
        .catch(() => {
          /* ignore transient fetch errors */
        }),
    [],
  );

  useEffect(() => {
    let alive = true;
    const run = () =>
      fetch("/api/counter/subscription", { cache: "no-store" })
        .then(async (res) => {
          if (!res.ok || !alive) return;
          const json = (await res.json()) as SubSnapshot;
          if (!alive) return;
          setData(json);
          setNow(Date.now());
          setSelectedPlan((prev) => prev ?? json.plan);
          setCycle((prev) => prev || json.billingCycle || "monthly");
        })
        .catch(() => {});
    void run();
    const timer = setInterval(() => void run(), 60_000);
    const onUpdated = () => void run();
    window.addEventListener("subscription-updated", onUpdated);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener("subscription-updated", onUpdated);
    };
  }, []);

  // Don't pop up over the dedicated subscription page or while still loading
  if (!data || pathname === "/counter/subscription" || pathname.endsWith("/counter/subscription")) return null;

  const info = classify(data, now);
  if (!info && !success) return null;

  const key = info ? dismissKey(data, info.kind) : "";
  const alreadyDismissed =
    !success &&
    info &&
    !info.blocking &&
    (dismissedFor === key || (typeof window !== "undefined" && sessionStorage.getItem(key) === "1"));

  if (alreadyDismissed) return null;

  const plans = data.plans?.length ? data.plans : PLAN_LIST;
  const activePlanId = selectedPlan ?? data.plan;
  const chosenPlan = planById(activePlanId, plans);
  const amount = cycle === "yearly" ? chosenPlan.yearlyPrice : chosenPlan.monthlyPrice;
  const isUpgrade = chosenPlan.id !== data.plan;

  const dismiss = () => {
    if (info?.blocking) return;
    if (typeof window !== "undefined" && key) sessionStorage.setItem(key, "1");
    setDismissedFor(key);
    setError(null);
  };

  const payWithRazorpay = async () => {
    setBusy(true);
    setError(null);
    try {
      const sdkOk = await loadRazorpaySdk();
      if (!sdkOk) {
        setError("Could not load Razorpay Checkout. Check your internet connection.");
        setBusy(false);
        return;
      }

      const orderRes = await fetch("/api/counter/subscription/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId: chosenPlan.id, billingCycle: cycle }),
      });
      const orderJson = await orderRes.json().catch(() => null);
      if (!orderRes.ok || !orderJson?.gatewayOrderId) {
        setError(orderJson?.error || "Could not start Razorpay payment.");
        setBusy(false);
        return;
      }

      const RazorpayCtor = (window as unknown as { Razorpay: RazorpayCtor }).Razorpay;
      const rzp = new RazorpayCtor({
        key: orderJson.keyId,
        amount: orderJson.amountMinor,
        currency: orderJson.currency,
        name: data.tenantName || "Atriowings",
        description: `${orderJson.planName} (${cycle})`,
        order_id: orderJson.gatewayOrderId,
        prefill: { name: data.tenantName || "", email: data.ownerEmail || "" },
        theme: { color: "#7fa53a" },
        modal: {
          ondismiss: () => setBusy(false),
        },
        handler: async (response: RazorpayResponse) => {
          try {
            const verifyRes = await fetch("/api/counter/subscription/verify-payment", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                planId: chosenPlan.id,
                billingCycle: cycle,
                immediate: true,
                ...response,
              }),
            });
            const verifyJson = await verifyRes.json().catch(() => null);
            if (!verifyRes.ok) {
              setError(verifyJson?.error || "Payment verification failed.");
            } else {
              const label =
                verifyJson?.action === "upgraded to"
                  ? `Payment verified! Upgraded to ${orderJson.planName} (${cycle}).`
                  : verifyJson?.action === "activated"
                    ? `Payment verified! ${orderJson.planName} plan is now active.`
                    : `Payment verified! ${orderJson.planName} plan renewed.`;
              setSuccess(label);
              window.dispatchEvent(new Event("subscription-updated"));
              await load();
            }
          } catch {
            setError("Network error while verifying payment.");
          } finally {
            setBusy(false);
          }
        },
      });
      rzp.open();
    } catch {
      setError("Network error while starting payment.");
      setBusy(false);
    }
  };

  const badge = (() => {
    switch (info?.kind) {
      case "overdue":
        return {
          text: `Overdue by ${Math.max(1, -(info.days ?? 0))} day${Math.abs(info.days ?? 0) === 1 ? "" : "s"}`,
          title: "Subscription payment overdue",
          sub: `Your paid-till date (${fmtDate(data.planExpiresAt)}) has passed. Complete payment now to keep orders, billing and QR menus running.`,
          pillCls: "bg-[#fdecea] text-nonveg",
          iconBg: "bg-[#fdecea] text-nonveg ring-[#fdecea]/60",
          Icon: AlertTriangle,
        };
      case "trial-ended":
        return {
          text: "Free trial ended",
          title: "Your free trial has ended",
          sub: `Your trial ended on ${fmtDate(data.planExpiresAt)}. Pick a plan and finish payment to reactivate your restaurant immediately.`,
          pillCls: "bg-[#fdecea] text-nonveg",
          iconBg: "bg-[#fdecea] text-nonveg ring-[#fdecea]/60",
          Icon: AlertTriangle,
        };
      case "trial-ending":
        return {
          text: info.days === 0 ? "Trial ends today" : `Trial ends in ${info.days} day${info.days === 1 ? "" : "s"}`,
          title: "Free trial ending soon",
          sub: `Upgrade before ${fmtDate(data.planExpiresAt)} so your tables, counter and kitchen keep running without interruption.`,
          pillCls: "bg-[#fcf3dd] text-[#b7791f]",
          iconBg: "bg-[#fcf3dd] text-[#b7791f] ring-[#fcf3dd]/60",
          Icon: Sparkles,
        };
      case "due":
        return {
          text: info.days === 0 ? "Due today" : `Due in ${info.days} day${info.days === 1 ? "" : "s"}`,
          title: "Renewal due this week",
          sub: `Your subscription renews on ${fmtDate(data.planExpiresAt)}. Renew or upgrade now via Razorpay.`,
          pillCls: "bg-[#fcf3dd] text-[#b7791f]",
          iconBg: "bg-[#fcf3dd] text-[#b7791f] ring-[#fcf3dd]/60",
          Icon: CalendarClock,
        };
      default:
        return {
          text: "Payment reminder",
          title: "Complete your subscription payment",
          sub: `Finish payment via Razorpay and your plan activates or upgrades automatically once verified.`,
          pillCls: "bg-leaf-100 text-leaf-600",
          iconBg: "bg-leaf-100 text-leaf-600 ring-leaf-100/60",
          Icon: Crown,
        };
    }
  })();

  const Icon = badge.Icon;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        role="dialog"
        aria-modal="true"
        aria-label={success ? "Payment verified" : badge.title}
        className="fixed inset-0 z-[80] grid place-items-center bg-scrim/50 p-4 backdrop-blur-[2px]"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 8 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="relative max-h-[92dvh] w-full max-w-[500px] overflow-x-hidden overflow-y-auto rounded-[28px] bg-white p-6 shadow-lift"
        >
          {success ? (
            <div className="py-4 text-center">
              <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-leaf-100 text-leaf-600 ring-6 ring-leaf-100/50">
                <Check className="size-7" strokeWidth={2.5} />
              </div>
              <h2 className="mt-4 text-[21px] font-extrabold text-ink-text">Payment verified!</h2>
              <p className="mt-1.5 text-[13.5px] font-semibold text-muted">{success}</p>
              <button
                type="button"
                onClick={() => {
                  setSuccess(null);
                  setDismissedFor(null);
                }}
                className="mt-6 h-11 w-full rounded-full bg-ink text-[13.5px] font-extrabold text-white hover:bg-ink-soft"
              >
                Continue to Counter
              </button>
            </div>
          ) : (
            <>
              {!info?.blocking && (
                <button
                  type="button"
                  aria-label="Remind me later"
                  onClick={dismiss}
                  className="absolute top-4 right-4 grid size-9 place-items-center rounded-full bg-surface text-muted hover:bg-line hover:text-ink-text"
                >
                  <X className="size-4" />
                </button>
              )}

              <div className="flex flex-col items-center text-center">
                <div className={`grid size-14 place-items-center rounded-2xl ring-6 ${badge.iconBg}`}>
                  <Icon className="size-6" />
                </div>
                <span className={`mt-3 rounded-full px-3 py-0.5 text-[11px] font-extrabold ${badge.pillCls}`}>
                  {badge.text}
                </span>
                <h2 className="mt-2.5 text-[20px] font-extrabold tracking-tight text-ink-text">{badge.title}</h2>
                <p className="mt-1 text-[13px] font-medium leading-relaxed text-muted">{badge.sub}</p>
              </div>

              {data.paymentReminderMsg && (
                <div className="mt-4 rounded-2xl border border-black/10 bg-surface px-3.5 py-2.5 text-[12.5px] font-semibold text-ink-text">
                  <span className="block text-[10.5px] font-extrabold uppercase tracking-wide text-muted">
                    Message from Super Admin
                  </span>
                  <p className="mt-0.5">{data.paymentReminderMsg}</p>
                </div>
              )}

              <div className="mt-4 flex items-center justify-between">
                <span className="text-[12px] font-bold text-muted">Choose plan</span>
                <div className="flex rounded-full bg-surface p-[3px]">
                  {(["monthly", "yearly"] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCycle(c)}
                      className={`rounded-full px-3 py-1 text-[11.5px] font-bold capitalize transition ${
                        cycle === c ? "bg-white text-ink shadow-[0_2px_6px_rgb(0_0_0/0.08)]" : "text-muted hover:text-ink"
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-2.5 grid grid-cols-1 gap-2.5">
                {plans.map((p) => {
                  const active = chosenPlan.id === p.id;
                  const price = cycle === "yearly" ? p.yearlyPrice : p.monthlyPrice;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelectedPlan(p.id)}
                      className={`flex w-full min-w-0 items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition ${
                        active ? "border-leaf-500 bg-leaf-50 ring-1 ring-leaf-500/20" : "border-black/10 bg-surface/60 hover:bg-surface"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <b className="text-[14px] font-extrabold text-ink-text">{p.name}</b>
                          {p.id === data.plan && (
                            <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-extrabold text-muted ring-1 ring-black/5">
                              Current
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[11.5px] leading-snug font-semibold text-muted">{p.summary}</p>
                      </div>
                      <div className="shrink-0 pl-2 text-right">
                        <b className="text-[15px] font-extrabold text-ink-text whitespace-nowrap">{inr(price)}</b>
                        <small className="block text-[10.5px] font-semibold text-muted whitespace-nowrap">
                          /{cycle === "yearly" ? "yr" : "mo"}
                        </small>
                      </div>
                    </button>
                  );
                })}
              </div>

              {error && (
                <p className="mt-3 rounded-2xl bg-[#fdecea] px-3.5 py-2.5 text-[12px] font-bold text-nonveg">
                  {error}
                </p>
              )}

              <button
                type="button"
                disabled={busy}
                onClick={() => void payWithRazorpay()}
                className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-leaf-500 px-5 text-[14px] font-extrabold text-white transition hover:bg-leaf-600 disabled:opacity-50"
              >
                {busy ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}
                {busy
                  ? "Opening Razorpay…"
                  : isUpgrade
                    ? `Upgrade & Pay ${inr(amount)}`
                    : `Pay ${inr(amount)} with Razorpay`}
              </button>

              <div className={`mt-3 flex items-center gap-2 text-[12px] font-bold ${info?.blocking ? "justify-center" : "justify-between"}`}>
                <Link
                  href="/counter/subscription"
                  onClick={dismiss}
                  className="text-muted underline-offset-2 hover:text-ink hover:underline"
                >
                  View plans &amp; billing
                </Link>
                {!info?.blocking && (
                  <button
                    type="button"
                    onClick={dismiss}
                    className="rounded-full px-3 py-1 text-muted hover:bg-surface hover:text-ink"
                  >
                    Remind me later
                  </button>
                )}
              </div>
              <p className="mt-2.5 text-center text-[11px] font-semibold text-muted">
                Verified automatically via Razorpay — plan activates or upgrades instantly.
              </p>
            </>
          )}
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
