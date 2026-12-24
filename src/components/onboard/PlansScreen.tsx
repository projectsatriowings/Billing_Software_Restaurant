"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Check, Loader2, Lock, LogOut, ShieldCheck, X } from "lucide-react";
import { addPeriod, PLAN_LIST, type BillingCycle, type PlanId, type PlanInfo } from "@/lib/plans";
import { dayText, daysLeftText, type TenantView } from "./kit";

const FEATURES: Record<PlanId, string[]> = {
  starter: ["QR menu for every table", "Orders & kitchen screen", "GST bills with your logo", "Up to 8 tables"],
  growth: ["Everything in Starter", "Counter POS & takeaway", "Table games for guests", "Up to 25 tables"],
  pro: ["Everything in Growth", "Sales reports", "Custom branding", "Unlimited tables · priority support"],
  enterprise: ["Everything in Pro", "Multiple branches", "Dedicated database", "Service-level agreement"],
};

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

interface RazorpayResponse {
  razorpay_subscription_id?: string;
  razorpay_order_id?: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}
interface RazorpayCtor {
  new (opts: Record<string, unknown>): { open: () => void; on: (ev: string, fn: (r: { error?: { description?: string } }) => void) => void };
}

let checkoutScript: Promise<void> | null = null;
function loadCheckout() {
  if ((window as unknown as { Razorpay?: RazorpayCtor }).Razorpay) return Promise.resolve();
  checkoutScript ??= new Promise<void>((ok, fail) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.async = true;
    s.onload = () => ok();
    s.onerror = () => {
      checkoutScript = null;
      fail(new Error("Couldn't reach the payment page — check the internet connection"));
    };
    document.body.appendChild(s);
  });
  return checkoutScript;
}

/**
 * Choose a plan and pay online (Razorpay). Full screen when the trial has ended (`onClose` absent);
 * a closable overlay when opened early from the trial pill.
 */
export function PlansScreen({ tenant, onPaid, onSignOut, onClose }: { tenant: TenantView; onPaid: () => void; onSignOut: () => void; onClose?: () => void }) {
  const [cycle, setCycle] = useState<BillingCycle>(tenant.billingCycle ?? "yearly");
  const [plan, setPlan] = useState<PlanId>(tenant.plan ?? "starter");
  const [plans, setPlans] = useState<PlanInfo[]>(PLAN_LIST);
  const [gateway, setGateway] = useState<{ ready: boolean; testMode: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [paid, setPaid] = useState<string | null>(null);
  const [today] = useState(() => Date.now());

  useEffect(() => {
    let alive = true;
    fetch("/api/tenants/subscribe", { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { ready: boolean; testMode: boolean }) => alive && setGateway(d))
      .catch(() => alive && setGateway({ ready: false, testMode: false }));
    fetch("/api/plans", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { plans?: PlanInfo[] } | null) => {
        if (alive && d?.plans?.length) setPlans(d.plans);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const activePlan = plans.find((p) => p.id === plan) ?? plans[0] ?? PLAN_LIST[0];
  const price = cycle === "yearly" ? activePlan.yearlyPrice : activePlan.monthlyPrice;
  const planName = activePlan.name;
  const renews = dayText(addPeriod(new Date(today), cycle).getTime());

  const pay = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/counter/subscription/create-order", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ slug: tenant.slug, planId: plan, billingCycle: cycle }),
      });
      const order = (await res.json().catch(() => null)) as {
        error?: string;
        gatewayOrderId?: string;
        amountMinor?: number;
        currency?: string;
        keyId?: string;
        planName?: string;
      } | null;
      if (!res.ok || !order?.gatewayOrderId || !order.keyId) throw new Error(order?.error ?? "Couldn't start the payment");
      await loadCheckout();
      const Razorpay = (window as unknown as { Razorpay: RazorpayCtor }).Razorpay;
      const rzp = new Razorpay({
        key: order.keyId,
        amount: order.amountMinor ?? 0,
        currency: order.currency ?? "INR",
        order_id: order.gatewayOrderId,
        name: "Atriowings",
        description: `${order.planName ?? plan} (${cycle})`,
        theme: { color: "#7fa53a" },
        modal: { ondismiss: () => setBusy(false) },
        handler: async (r: RazorpayResponse) => {
          try {
            const v = await fetch("/api/counter/subscription/verify-payment", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                slug: tenant.slug,
                planId: plan,
                billingCycle: cycle,
                razorpay_order_id: r.razorpay_order_id ?? order.gatewayOrderId,
                razorpay_payment_id: r.razorpay_payment_id,
                razorpay_signature: r.razorpay_signature,
              }),
            });
            const j = (await v.json().catch(() => null)) as { error?: string; invoiceNo?: string } | null;
            if (!v.ok) throw new Error(j?.error ?? "Couldn't confirm the payment");
            setPaid(j?.invoiceNo ?? "");
          } catch (e) {
            setError(e instanceof Error ? e.message : "Couldn't confirm the payment");
          } finally {
            setBusy(false);
          }
        },
      });
      rzp.on("payment.failed", (r) => setError(r.error?.description ?? "The payment didn't go through — please try again"));
      rzp.open();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't start the payment");
      setBusy(false);
    }
  };

  const ended = !onClose;

  if (paid !== null) {
    return (
      <div className="fixed inset-0 z-[80] grid place-items-center bg-[radial-gradient(1200px_640px_at_55%_45%,#fff_0%,var(--color-backdrop)_72%)] p-6 text-ink">
        <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="flex max-w-[460px] flex-col items-center gap-3 rounded-[32px] bg-white p-9 text-center shadow-lift">
          <span className="grid size-16 place-items-center rounded-[22px] bg-leaf-500 text-white">
            <Check className="size-8" strokeWidth={3} />
          </span>
          <h2 className="text-[24px] font-extrabold tracking-[-0.4px]">Payment received — thank you!</h2>
          <p className="text-[13.5px] font-semibold leading-normal text-muted">
            {planName} plan · {cycle === "yearly" ? "1 year" : "1 month"} is active until {renews}.{paid && ` Invoice ${paid}.`}
          </p>
          <button type="button" onClick={onPaid} className="mt-2 h-[50px] rounded-full bg-leaf-500 px-8 text-[14.5px] font-extrabold text-white hover:bg-leaf-600">
            Continue to {tenant.name}
          </button>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[80] overflow-y-auto bg-[radial-gradient(1200px_640px_at_55%_45%,#fff_0%,var(--color-backdrop)_72%)] text-ink">
      {onClose && (
        <button type="button" onClick={onClose} aria-label="Close" className="absolute right-5 top-5 grid size-11 place-items-center rounded-full bg-white shadow-soft hover:bg-surface">
          <X className="size-5" />
        </button>
      )}
      <div className="flex min-h-full flex-col items-center justify-center gap-[18px] px-6 py-9 lg:px-[60px]">
        <div className="flex flex-col items-center gap-2.5 text-center">
          <span className="grid size-16 place-items-center rounded-[22px] bg-ink text-white">
            <Lock className="size-7" />
          </span>
          {ended ? (
            <span className="rounded-full bg-[#fdecea] px-2.5 py-[3px] text-[11px] font-extrabold text-nonveg">
              Free trial ended{tenant.planExpiresAt ? ` on ${dayText(tenant.planExpiresAt)}` : ""}
            </span>
          ) : (
            tenant.trialDaysLeft !== null && <span className="rounded-full bg-[#fcf3dd] px-2.5 py-[3px] text-[11px] font-extrabold text-[#b7791f]">Free trial · {daysLeftText(tenant.trialDaysLeft)}</span>
          )}
          <h2 className="text-[30px] font-extrabold tracking-[-0.6px]">{ended ? `Choose a plan to keep ${tenant.name} running` : "Choose your plan"}</h2>
          <p className="max-w-[620px] text-[14px] font-semibold leading-normal text-muted">
            Your menu, tables, orders and bills are safe. Pick a plan and pay online — {ended ? "the counter, kitchen and QR menu unlock straight away." : "the rest of your trial isn't lost, the plan starts today."}
          </p>
          <div className="flex rounded-full bg-white p-1 shadow-soft" role="radiogroup" aria-label="Billing">
            {(["monthly", "yearly"] as const).map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={cycle === c}
                onClick={() => setCycle(c)}
                className={`rounded-full px-5 py-[9px] text-[13px] font-extrabold ${cycle === c ? "bg-ink text-white" : "text-muted hover:text-ink"}`}
              >
                {c === "monthly" ? "Monthly" : "Yearly"}
                {c === "yearly" && <em className="ml-1.5 rounded-full bg-leaf-100 px-[7px] py-0.5 text-[10.5px] not-italic text-leaf-600">2 months free</em>}
              </button>
            ))}
          </div>
        </div>

        <div className="grid w-full max-w-[1320px] gap-4 sm:grid-cols-2 xl:grid-cols-4" role="radiogroup" aria-label="Plan">
          {plans.map((p, i) => {
            const sel = p.id === plan;
            const dark = p.id === "pro";
            const pPrice = cycle === "yearly" ? p.yearlyPrice : p.monthlyPrice;
            const featureList = FEATURES[p.id] ?? (p.summary ? p.summary.split("·").map((s) => s.trim()).filter(Boolean) : ["Full restaurant access"]);
            return (
              <motion.button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={sel}
                onClick={() => setPlan(p.id)}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.05 * i }}
                className={`relative flex flex-col gap-2.5 rounded-[26px] border-2 p-[22px] text-left transition-shadow ${dark ? "bg-ink text-white" : "bg-white"} ${sel ? "border-leaf-500 shadow-[0_16px_36px_rgb(127_165_58/.22)]" : "border-transparent shadow-soft"}`}
              >
                {p.id === "growth" && <span className="absolute -top-[11px] left-[22px] rounded-full bg-leaf-500 px-2.5 py-1 text-[10.5px] font-extrabold text-white">MOST POPULAR</span>}
                <span className={`absolute right-5 top-5 size-[22px] rounded-full ${sel ? "border-[6px] border-leaf-500" : dark ? "border-2 border-white/25" : "border-2 border-line"}`} />
                <h3 className="text-[18px] font-extrabold">{p.name}</h3>
                <div className="text-[32px] font-extrabold tracking-[-1px]">
                  {rupees(pPrice)}
                  <small className={`text-[13px] font-bold tracking-normal ${dark ? "text-white/60" : "text-muted"}`}> /{cycle === "yearly" ? "year" : "month"}</small>
                </div>
                <div className={`text-[12px] font-bold ${dark ? "text-white/60" : "text-muted"}`}>
                  {cycle === "yearly" ? `${rupees(Math.round(p.yearlyPrice / 12))} a month` : `${rupees(p.yearlyPrice)} if paid yearly`}
                </div>
                <ul className="mt-1 flex flex-col gap-2">
                  {featureList.map((f) => (
                    <li key={f} className="flex gap-2 text-[12.5px] font-semibold">
                      <Check className="size-4 flex-none text-leaf-500" strokeWidth={2.5} />
                      {f}
                    </li>
                  ))}
                </ul>
              </motion.button>
            );
          })}
        </div>

        <div className="flex w-full max-w-[1320px] flex-wrap items-center gap-4 rounded-[26px] bg-white py-4 pl-6 pr-[18px] shadow-soft">
          <div>
            <b className="block text-[15px] font-extrabold">
              {planName} · {cycle} — {rupees(price)}
            </b>
            <small className="text-[12px] font-semibold text-muted">
              Paid up to {renews} · Autopay {cycle} · invoice to {tenant.email}
            </small>
          </div>
          <div className="ml-auto flex gap-1.5">
            {["UPI", "Cards", "Net banking", "Wallets"].map((m) => (
              <span key={m} className="rounded-lg bg-surface px-[9px] py-1.5 text-[11px] font-extrabold">
                {m}
              </span>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void pay()}
            disabled={busy}
            className="flex h-[50px] items-center justify-center gap-2 rounded-full bg-leaf-500 px-[26px] text-[14.5px] font-extrabold text-white shadow-[0_10px_22px_rgb(127_165_58/.35)] hover:bg-leaf-600 disabled:opacity-50"
          >
            {busy ? <Loader2 className="size-5 animate-spin" /> : <ShieldCheck className="size-[18px]" />}
            Pay {rupees(price)} securely
          </button>
        </div>
        {gateway?.ready === false && (
          <p className="max-w-[640px] rounded-[14px] bg-[#fcf3dd] px-4 py-2.5 text-center text-[12.5px] font-bold text-[#b7791f]">
            Online payments aren&apos;t switched on yet. Please contact Atriowings support to activate your plan.
          </p>
        )}
        {gateway?.testMode && <p className="text-[12px] font-bold text-[#b7791f]">Test mode — no real money is taken.</p>}
        {error && (
          <p role="alert" className="rounded-[14px] bg-[#fdecea] px-4 py-2.5 text-[12.5px] font-bold text-nonveg">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-center gap-3.5 text-[12px] font-semibold text-muted">
          <span>Payments by Razorpay</span>
          <span>·</span>
          <span>Need help? Contact Atriowings support</span>
          <span>·</span>
          <button type="button" onClick={onSignOut} className="flex items-center gap-1.5 font-extrabold text-ink hover:underline">
            <LogOut className="size-3.5" />
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}

/** Small floating reminder while the free trial runs. */
export function TrialPill({ tenant, onChoose }: { tenant: TenantView; onChoose: () => void }) {
  const [hidden, setHidden] = useState(false);
  if (hidden || tenant.status !== "trial" || tenant.trialDaysLeft === null) return null;
  const urgent = tenant.trialDaysLeft <= 2;
  return (
    <div className="fixed bottom-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1 rounded-full bg-ink py-1.5 pl-4 pr-1.5 text-[12px] font-bold text-white shadow-nav print:hidden">
      <span className={urgent ? "text-[#ffb4ab]" : "text-white/80"}>Free trial · {daysLeftText(tenant.trialDaysLeft)}</span>
      <button type="button" onClick={onChoose} className="ml-2 rounded-full bg-leaf-500 px-3 py-1.5 text-[11.5px] font-extrabold hover:bg-leaf-600">
        Choose a plan
      </button>
      <button type="button" onClick={() => setHidden(true)} aria-label="Hide" className="grid size-7 place-items-center rounded-full text-white/60 hover:bg-white/10 hover:text-white">
        <X className="size-3.5" />
      </button>
    </div>
  );
}
