"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Crown, Lock, RefreshCw, Sparkles, X } from "lucide-react";
import { PLAN_LIST, planLimits, type BillingCycle, type PlanInfo, type PlanLimits, type TenantStatus } from "@/lib/plans";

interface SubscriptionData {
  plan: string;
  status: TenantStatus;
  billingCycle: BillingCycle;
  planExpiresAt: number | null;
  scheduledPlan?: string | null;
  scheduledBillingCycle?: string | null;
  scheduledStartsAt?: number | null;
  limits: PlanLimits;
  usage: {
    menuCount: number;
    tableCount: number;
    kitchenCount: number;
  };
  plans: PlanInfo[];
}

export function SubscriptionScreen() {
  const [data, setData] = useState<SubscriptionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [cycle, setCycle] = useState<BillingCycle>("monthly");
  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/counter/subscription");
      if (res.ok) {
        const json: SubscriptionData = await res.json();
        setData(json);
        setCycle(json.billingCycle ?? "monthly");
      } else {
        const err = await res.json().catch(() => null);
        setMsg({ type: "err", text: err?.error || "Could not load subscription details" });
      }
    } catch {
      setMsg({ type: "err", text: "Network error loading subscription" });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const loadRazorpaySdk = (): Promise<boolean> =>
    new Promise((resolve) => {
      if (typeof window === "undefined") return resolve(false);
      if ((window as unknown as { Razorpay?: unknown }).Razorpay) return resolve(true);
      const s = document.createElement("script");
      s.src = "https://checkout.razorpay.com/v1/checkout.js";
      s.async = true;
      s.onload = () => resolve(true);
      s.onerror = () => resolve(false);
      document.body.appendChild(s);
    });

  const handleSelectPlan = async (planId: string) => {
    setBusyPlan(planId);
    setMsg(null);
    try {
      const sdkOk = await loadRazorpaySdk();
      if (!sdkOk) {
        setMsg({ type: "err", text: "Could not load Razorpay Checkout SDK" });
        setBusyPlan(null);
        return;
      }

      const orderRes = await fetch("/api/counter/subscription/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId, billingCycle: cycle }),
      });
      const orderJson = await orderRes.json();
      if (!orderRes.ok) {
        setMsg({ type: "err", text: orderJson.error || "Failed to create payment order" });
        setBusyPlan(null);
        return;
      }

      const RazorpayCtor = (window as unknown as { Razorpay: new (opts: Record<string, unknown>) => { open: () => void } }).Razorpay;
      const rzp = new RazorpayCtor({
        key: orderJson.keyId,
        amount: orderJson.amountMinor,
        currency: orderJson.currency,
        name: orderJson.tenantName || "Atriowings",
        description: `${orderJson.planName} (${cycle})`,
        order_id: orderJson.gatewayOrderId,
        handler: async (response: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
          try {
            const verifyRes = await fetch("/api/counter/subscription/verify-payment", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                planId,
                billingCycle: cycle,
                ...response,
              }),
            });
            const verifyJson = await verifyRes.json();
            if (!verifyRes.ok) {
              setMsg({ type: "err", text: verifyJson.error || "Payment verification failed" });
            } else {
              setMsg({
                type: "ok",
                text: verifyJson.scheduled
                  ? `${orderJson.planName} scheduled! It will start on ${new Date(verifyJson.scheduledStartsAt).toLocaleDateString()}.`
                  : planId === data?.plan
                    ? "Plan renewed successfully!"
                    : `Upgraded to ${orderJson.planName} plan!`,
              });
              await load();
            }
          } catch {
            setMsg({ type: "err", text: "Network error while verifying payment" });
          } finally {
            setBusyPlan(null);
          }
        },
        modal: {
          ondismiss: () => {
            setBusyPlan(null);
          },
        },
      });
      rzp.open();
    } catch {
      setMsg({ type: "err", text: "Network error while starting payment" });
      setBusyPlan(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="p-6 md:p-8">
        <div className="h-8 w-48 animate-pulse rounded-lg bg-black/5" />
        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <div className="h-64 animate-pulse rounded-2xl bg-black/5" />
          <div className="h-64 animate-pulse rounded-2xl bg-black/5" />
        </div>
      </div>
    );
  }

  const plans = data?.plans?.length ? data.plans : PLAN_LIST;
  const currentPlanId = data?.plan ?? "standard";
  const currentPlan = plans.find((p) => p.id === currentPlanId);
  const limits = data?.limits ?? planLimits(currentPlanId);
  const usage = data?.usage;

  return (
    <div className="mx-auto max-w-5xl p-5 md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <span className="grid size-10 place-items-center rounded-xl bg-amber-100 text-amber-600">
            <Crown className="size-5" />
          </span>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-ink-text">Subscription & Plan</h1>
            <p className="text-sm text-ink-text/60">Manage your restaurant plan, renew, or upgrade to unlock all modules.</p>
          </div>
        </div>

        <div className="inline-flex rounded-xl border border-black/10 bg-white p-1 shadow-xs">
          <button
            type="button"
            onClick={() => setCycle("monthly")}
            className={`rounded-lg px-4 py-1.5 text-xs font-bold transition ${cycle === "monthly" ? "bg-ink text-white" : "text-ink-text/70 hover:text-ink-text"}`}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setCycle("yearly")}
            className={`rounded-lg px-4 py-1.5 text-xs font-bold transition ${cycle === "yearly" ? "bg-ink text-white" : "text-ink-text/70 hover:text-ink-text"}`}
          >
            Yearly <span className="ml-1 text-leaf-500">Save ~17%</span>
          </button>
        </div>
      </div>

      {msg && (
        <div
          className={`mt-5 rounded-xl border px-4 py-3 text-sm font-semibold ${
            msg.type === "ok" ? "border-leaf-500/30 bg-leaf-50 text-leaf-700" : "border-red-300 bg-red-50 text-red-700"
          }`}
        >
          {msg.text}
        </div>
      )}

      {/* Current Plan & Usage Summary */}
      {data && (
        <div className="mt-6 rounded-2xl border border-black/10 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-black/5 pb-4">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-ink-text/50">Current Plan</span>
              <div className="mt-1 flex items-center gap-2.5">
                <h2 className="text-xl font-extrabold text-ink-text">{currentPlan?.name ?? data.plan}</h2>
                <span className="rounded-full bg-leaf-100 px-2.5 py-0.5 text-xs font-bold capitalize text-leaf-700">
                  {data.status}
                </span>
                {data.scheduledPlan && data.scheduledStartsAt && (
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                    Next: {data.scheduledPlan} on {new Date(data.scheduledStartsAt).toLocaleDateString()}
                  </span>
                )}
              </div>
            </div>
            <div className="text-right">
              <span className="text-xs font-semibold text-ink-text/50">Valid until</span>
              <p className="text-sm font-bold text-ink-text">
                {data.planExpiresAt ? new Date(data.planExpiresAt).toLocaleDateString() : "Active"}
              </p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
            <div className="rounded-xl bg-surface p-3">
              <span className="text-xs font-semibold text-ink-text/60">Menu Items</span>
              <p className="mt-1 text-base font-extrabold text-ink-text">
                {usage?.menuCount ?? 0} / {limits.maxMenuItems ?? "Unlimited"}
              </p>
            </div>
            <div className="rounded-xl bg-surface p-3">
              <span className="text-xs font-semibold text-ink-text/60">Tables</span>
              <p className="mt-1 text-base font-extrabold text-ink-text">
                {usage?.tableCount ?? 0} / {limits.maxTables ?? "Unlimited"}
              </p>
            </div>
            <div className="rounded-xl bg-surface p-3">
              <span className="text-xs font-semibold text-ink-text/60">Kitchens</span>
              <p className="mt-1 text-base font-extrabold text-ink-text">
                {usage?.kitchenCount ?? 1} / {limits.maxKitchens ?? "Unlimited"}
              </p>
            </div>
            <div className="rounded-xl bg-surface p-3">
              <span className="text-xs font-semibold text-ink-text/60">Takeaway</span>
              <p className={`mt-1 flex items-center gap-1 text-sm font-bold ${limits.features.takeaway ? "text-leaf-600" : "text-ink-text/50"}`}>
                {limits.features.takeaway ? <Check className="size-4" /> : <Lock className="size-3.5" />}
                {limits.features.takeaway ? "Enabled" : "Locked"}
              </p>
            </div>
            <div className="rounded-xl bg-surface p-3">
              <span className="text-xs font-semibold text-ink-text/60">Sales Analysis</span>
              <p className={`mt-1 flex items-center gap-1 text-sm font-bold ${limits.features.reports ? "text-leaf-600" : "text-ink-text/50"}`}>
                {limits.features.reports ? <Check className="size-4" /> : <Lock className="size-3.5" />}
                {limits.features.reports ? "Enabled" : "Locked"}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Available Plans */}
      <div className="mt-6 grid gap-6 md:grid-cols-2">
        {plans.map((p) => {
          const isCurrent = p.id === currentPlanId;
          const isPremium = p.id === "premium";
          const price = cycle === "yearly" ? p.yearlyPrice : p.monthlyPrice;
          const pLimits = p.limits ?? planLimits(p.id);

          return (
            <div
              key={p.id}
              className={`relative flex flex-col justify-between rounded-2xl border p-6 transition ${
                isPremium
                  ? "border-leaf-500/40 bg-gradient-to-b from-leaf-50/40 to-white shadow-sm"
                  : "border-black/10 bg-white shadow-xs"
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-extrabold text-ink-text">{p.name}</h3>
                    {isPremium && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-700">
                        <Sparkles className="size-3" /> All Features
                      </span>
                    )}
                  </div>
                  {isCurrent && (
                    <span className="rounded-full bg-ink px-2.5 py-0.5 text-[11px] font-bold text-white">Current</span>
                  )}
                </div>

                <div className="mt-4 flex items-baseline gap-1">
                  <span className="text-3xl font-extrabold text-ink-text">₹{price.toLocaleString()}</span>
                  <span className="text-sm font-semibold text-ink-text/50">/{cycle === "yearly" ? "year" : "month"}</span>
                </div>
                <p className="mt-2 text-sm text-ink-text/70">{p.summary}</p>

                <ul className="mt-5 space-y-2.5 text-sm">
                  <li className="flex items-center gap-2 text-ink-text">
                    <Check className="size-4 shrink-0 text-leaf-600" />
                    <span>{pLimits.maxMenuItems ? `Up to ${pLimits.maxMenuItems} menu items` : "Unlimited menu items"}</span>
                  </li>
                  <li className="flex items-center gap-2 text-ink-text">
                    <Check className="size-4 shrink-0 text-leaf-600" />
                    <span>{pLimits.maxTables ? `Up to ${pLimits.maxTables} tables` : "Unlimited tables"}</span>
                  </li>
                  <li className="flex items-center gap-2 text-ink-text">
                    {pLimits.features.separateKitchen ? (
                      <Check className="size-4 shrink-0 text-leaf-600" />
                    ) : (
                      <X className="size-4 shrink-0 text-red-500" />
                    )}
                    <span>{pLimits.features.separateKitchen ? "Multiple / Separate kitchens" : "1 Kitchen only (no separate kitchen)"}</span>
                  </li>
                  <li className="flex items-center gap-2 text-ink-text">
                    {pLimits.features.takeaway ? (
                      <Check className="size-4 shrink-0 text-leaf-600" />
                    ) : (
                      <X className="size-4 shrink-0 text-red-500" />
                    )}
                    <span>Takeaway module</span>
                  </li>
                  <li className="flex items-center gap-2 text-ink-text">
                    {pLimits.features.reports ? (
                      <Check className="size-4 shrink-0 text-leaf-600" />
                    ) : (
                      <X className="size-4 shrink-0 text-red-500" />
                    )}
                    <span>Sales analysis & reports</span>
                  </li>
                </ul>
              </div>

              <button
                type="button"
                disabled={busyPlan !== null}
                onClick={() => handleSelectPlan(p.id)}
                className={`mt-6 flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold transition disabled:opacity-60 ${
                  isCurrent
                    ? "border border-black/15 bg-surface text-ink-text hover:bg-black/5"
                    : isPremium
                      ? "bg-leaf-500 text-white hover:bg-leaf-600"
                      : "bg-ink text-white hover:bg-ink/90"
                }`}
              >
                {busyPlan === p.id ? (
                  <>
                    <RefreshCw className="size-4 animate-spin" /> Processing…
                  </>
                ) : isCurrent ? (
                  <>
                    <RefreshCw className="size-4" /> Renew {p.name}
                  </>
                ) : (
                  <>
                    <Crown className="size-4" /> {isPremium ? `Upgrade to ${p.name}` : `Switch to ${p.name}`}
                  </>
                )}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
