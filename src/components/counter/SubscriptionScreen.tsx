"use client";

import { useCallback, useEffect, useState } from "react";
import { BarChart3, Check, ChefHat, Crown, Info, Lock, QrCode, RefreshCw, ShoppingBag, Sparkles, UtensilsCrossed } from "lucide-react";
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
  const [now] = useState(() => Date.now());

  // `loading` starts true and the spinner only shows before the first data arrives, so a reload needn't set it
  // again; every state update happens after the fetch answers (never synchronously inside the effect)
  const load = useCallback(
    () =>
      fetch("/api/counter/subscription")
        .then(async (res) => {
          if (res.ok) {
            const json: SubscriptionData = await res.json();
            setData(json);
            setCycle(json.billingCycle ?? "monthly");
          } else {
            const err = await res.json().catch(() => null);
            setMsg({ type: "err", text: err?.error || "Could not load subscription details" });
          }
        })
        .catch(() => setMsg({ type: "err", text: "Network error loading subscription" }))
        .finally(() => setLoading(false)),
    [],
  );

  useEffect(() => {
    load();
  }, [load]);

  // "Compare plans" on a locked page links to #plans; the cards only exist once the data is in
  const loaded = data !== null;
  useEffect(() => {
    if (loaded && window.location.hash === "#plans") document.getElementById("plans")?.scrollIntoView({ block: "start" });
  }, [loaded]);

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
              window.dispatchEvent(new Event("subscription-updated"));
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
      <main className="flex min-w-0 flex-1 flex-col gap-4 px-4 py-5 sm:px-7">
        <div className="h-8 w-48 animate-pulse rounded-full bg-black/5" />
        <div className="grid gap-4 lg:grid-cols-[minmax(0,560px)_1fr]">
          <div className="h-64 animate-pulse rounded-3xl bg-black/5" />
          <div className="h-64 animate-pulse rounded-3xl bg-black/5" />
        </div>
      </main>
    );
  }

  const plans = data?.plans?.length ? data.plans : PLAN_LIST;
  const currentPlanId = data?.plan ?? "standard";
  const currentPlan = plans.find((p) => p.id === currentPlanId);
  const limits = data?.limits ?? planLimits(currentPlanId);
  const usage = data?.usage;

  // time left in the paid period (a month or a year), for the bar on the plan card
  const periodDays = data?.billingCycle === "yearly" ? 365 : 30;
  const daysLeft = data?.planExpiresAt ? Math.max(0, Math.ceil((data.planExpiresAt - now) / 86_400_000)) : null;
  const periodPct = daysLeft === null ? 100 : Math.min(100, Math.round((daysLeft / periodDays) * 100));
  const currentPrice = currentPlan ? (data?.billingCycle === "yearly" ? currentPlan.yearlyPrice : currentPlan.monthlyPrice) : null;
  const active = data?.status === "active";
  // a free trial (or an old plan id) has no paid plan to renew yet, so the card asks them to pick one instead
  const onTrial = data?.status === "trial" || !currentPlan;
  const planTitle = data?.status === "trial" ? "Free trial" : (currentPlan?.name ?? data?.plan ?? "");
  const showPlans = () => document.getElementById("plans")?.scrollIntoView({ behavior: "smooth", block: "start" });

  return (
    <main className="flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-5 sm:px-7">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[24px] leading-tight font-extrabold tracking-tight">Subscription</h1>
          <p className="mt-1 text-[13.5px] font-medium text-muted">Your Atriowings plan, what you&rsquo;re using, and renewals</p>
        </div>
        <div className="flex items-center gap-1 rounded-full bg-white p-1.5 shadow-soft">
          {(["monthly", "yearly"] as const).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCycle(c)}
              className={`flex h-9 items-center gap-2 rounded-full px-5 text-[13px] font-extrabold transition ${cycle === c ? "bg-ink text-white" : "text-ink-text hover:bg-surface"}`}
            >
              {c === "monthly" ? "Monthly" : "Yearly"}
              {c === "yearly" && <span className={`rounded-full px-2 py-0.5 text-[11px] ${cycle === c ? "bg-white/15 text-leaf-250" : "bg-leaf-100 text-leaf-600"}`}>Save ~17%</span>}
            </button>
          ))}
        </div>
      </header>

      {msg && (
        <div
          role={msg.type === "err" ? "alert" : "status"}
          className={`flex shrink-0 items-center gap-3 rounded-full py-1.5 pr-1.5 pl-4 text-[13.5px] font-bold ${msg.type === "ok" ? "bg-leaf-100 text-leaf-600" : "bg-butter text-ink-text"}`}
        >
          {msg.type === "ok" ? <Check className="size-5 shrink-0" /> : <Info className="size-5 shrink-0 text-amber-700" />}
          <span className="min-w-0 flex-1 py-1.5">{msg.text}</span>
          <button type="button" onClick={() => setMsg(null)} className="h-8 shrink-0 rounded-full bg-white px-3.5 text-[12px] font-extrabold hover:bg-surface">
            Dismiss
          </button>
        </div>
      )}

      {data && (
        <div className="grid shrink-0 gap-4 lg:grid-cols-[minmax(0,560px)_1fr]">
          {/* Your plan */}
          <section className="relative flex flex-col overflow-hidden rounded-3xl bg-linear-to-br from-ink-top to-ink p-6 text-white shadow-soft sm:p-7">
            <div className="pointer-events-none absolute -top-16 -right-16 size-64 rounded-full bg-[radial-gradient(circle,rgb(159_211_90/0.28),transparent_70%)]" />
            <div className="relative flex items-center gap-3">
              <span className="grid size-12 shrink-0 place-items-center rounded-full bg-leaf-400/20 text-leaf-400">
                <Crown className="size-5" />
              </span>
              <div className="min-w-0">
                <p className="text-[12px] font-extrabold tracking-[0.08em] text-leaf-250 uppercase">Your plan</p>
                <div className="mt-0.5 flex flex-wrap items-center gap-2.5">
                  <h2 className="text-[32px] leading-none font-extrabold tracking-tight">{planTitle}</h2>
                  <span className={`flex h-6.5 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-extrabold capitalize ${active ? "bg-leaf-500" : "bg-butter text-ink-text"}`}>
                    <span className={`size-1.5 rounded-full ${active ? "bg-white" : "bg-ink"}`} />
                    {data.status}
                  </span>
                </div>
              </div>
            </div>

            <div className="relative mt-6 flex flex-wrap gap-x-7 gap-y-3">
              {!onTrial && <Stat label="Billing" value={`${data.billingCycle === "yearly" ? "Yearly" : "Monthly"}${currentPrice !== null ? ` · ₹${currentPrice.toLocaleString("en-IN")}` : ""}`} />}
              <Stat
                label={onTrial ? "Trial ends" : "Valid until"}
                value={
                  data.planExpiresAt
                    ? new Date(data.planExpiresAt).toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })
                    : "No end date"
                }
              />
              {daysLeft !== null && <Stat label="Time left" value={`${daysLeft} day${daysLeft === 1 ? "" : "s"}`} accent />}
            </div>
            <div className="relative mt-4 h-2 overflow-hidden rounded-full bg-white/12">
              <div className="h-full rounded-full bg-linear-to-r from-leaf-450 to-leaf-400" style={{ width: `${periodPct}%` }} />
            </div>
            {data.scheduledPlan && data.scheduledStartsAt && (
              <p className="relative mt-3 text-[12.5px] font-bold text-leaf-250">
                Next: {plans.find((p) => p.id === data.scheduledPlan)?.name ?? data.scheduledPlan} from{" "}
                {new Date(data.scheduledStartsAt).toLocaleDateString("en-IN", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}
              </p>
            )}

            <div className="relative mt-auto flex flex-wrap gap-2.5 pt-5">
              {onTrial ? (
                <button
                  type="button"
                  onClick={showPlans}
                  className="flex h-12 min-w-48 flex-1 items-center justify-center gap-2 rounded-full bg-leaf-500 px-5 text-[14px] font-extrabold text-white transition hover:bg-leaf-600"
                >
                  <Crown className="size-4" /> Choose a plan
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busyPlan !== null}
                  onClick={() => handleSelectPlan(currentPlanId)}
                  className="flex h-12 min-w-48 flex-1 items-center justify-center gap-2 rounded-full bg-leaf-500 px-5 text-[14px] font-extrabold text-white transition hover:bg-leaf-600 disabled:opacity-60"
                >
                  <RefreshCw className={`size-4 ${busyPlan === currentPlanId ? "animate-spin" : ""}`} />
                  {busyPlan === currentPlanId ? "Processing…" : `Renew ${currentPlan?.name ?? ""}`}
                </button>
              )}
              {!onTrial && (
                <button
                  type="button"
                  onClick={showPlans}
                  className="flex h-12 items-center justify-center rounded-full bg-white/10 px-5 text-[14px] font-extrabold text-white transition hover:bg-white/15"
                >
                  Compare plans
                </button>
              )}
            </div>
          </section>

          {/* What you're using */}
          <section className="rounded-3xl border border-white bg-white/95 p-5 shadow-soft sm:p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-[16px] font-extrabold">What you&rsquo;re using</h2>
              <span className="text-[12px] font-semibold text-muted">Updates as you add menu, tables and kitchens</span>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <UsageMeter icon={<UtensilsCrossed className="size-4.5" />} tone="bg-leaf-100 text-leaf-600" label="Menu items" used={usage?.menuCount ?? 0} max={limits.maxMenuItems} />
              <UsageMeter icon={<QrCode className="size-4.5" />} tone="bg-sky text-sky-700" label="Tables" used={usage?.tableCount ?? 0} max={limits.maxTables} />
              <UsageMeter icon={<ChefHat className="size-4.5" />} tone="bg-peach text-spice" label="Kitchens" used={usage?.kitchenCount ?? 1} max={limits.maxKitchens} />
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <FeatureRow icon={<ShoppingBag className="size-4.5" />} label="Takeaway" on={limits.features.takeaway} />
              <FeatureRow icon={<BarChart3 className="size-4.5" />} label="Sales analysis" on={limits.features.reports} />
            </div>
          </section>
        </div>
      )}

      {/* Plans */}
      <div id="plans" className="mt-1 flex shrink-0 scroll-mt-4 flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[18px] font-extrabold">Plans</h2>
        <span className="text-[12.5px] font-semibold text-muted">Pay securely through Razorpay · UPI, card or net banking</span>
      </div>
      <div className="grid shrink-0 gap-4 pb-2 md:grid-cols-2">
        {plans.map((p) => {
          const isCurrent = p.id === currentPlanId;
          const isPremium = p.id === "premium";
          const price = cycle === "yearly" ? p.yearlyPrice : p.monthlyPrice;
          const pLimits = p.limits ?? planLimits(p.id);
          const features: [boolean, string][] = [
            [true, pLimits.maxMenuItems ? `Up to ${pLimits.maxMenuItems} menu items` : "Unlimited menu items"],
            [true, pLimits.maxTables ? `Up to ${pLimits.maxTables} tables` : "Unlimited tables"],
            [pLimits.features.separateKitchen, pLimits.features.separateKitchen ? "Separate kitchens" : "1 kitchen only"],
            [pLimits.features.takeaway, pLimits.features.takeaway ? "Takeaway module" : "No takeaway"],
            [pLimits.features.reports, pLimits.features.reports ? "Sales analysis & reports" : "No sales analysis"],
          ];

          return (
            <section
              key={p.id}
              className={`relative flex flex-col rounded-3xl p-6 sm:p-7 ${
                isCurrent ? "border-2 border-leaf-500 bg-linear-to-br from-leaf-50 to-white to-55% shadow-[0_14px_34px_rgb(127_165_58/0.18)]" : "border border-white bg-white/95 shadow-soft"
              }`}
            >
              {isCurrent && <span className="absolute -top-3.5 left-6 flex h-6.5 items-center rounded-full bg-ink px-3 text-[12px] font-extrabold text-white">Your plan</span>}
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-[19px] font-extrabold">{p.name}</h3>
                {isPremium ? (
                  <span className="flex h-6.5 items-center gap-1 rounded-full bg-leaf-100 px-2.5 text-[12px] font-extrabold text-leaf-600">
                    <Sparkles className="size-3.5" /> All features
                  </span>
                ) : (
                  <span className="text-[12.5px] font-bold text-muted">For small shops</span>
                )}
              </div>
              <p className="mt-2.5 flex items-baseline gap-1">
                <span className="text-[40px] leading-none font-extrabold tracking-tight">₹{price.toLocaleString("en-IN")}</span>
                <span className="text-[14px] font-bold text-muted">/ {cycle === "yearly" ? "year" : "month"}</span>
              </p>
              <p className="mt-2 text-[13px] font-medium text-muted">{p.summary}</p>

              <ul className="mt-4 grid gap-x-4 gap-y-2.5 text-[13.5px] font-semibold sm:grid-cols-2">
                {features.map(([on, text]) => (
                  <li key={text} className={`flex items-center gap-2.5 ${on ? "" : "text-muted"}`}>
                    <span className={`grid size-5.5 shrink-0 place-items-center rounded-full ${on ? (isCurrent ? "bg-leaf-500 text-white" : "bg-leaf-100 text-leaf-600") : "bg-surface"}`}>
                      {on ? <Check className="size-3.5" strokeWidth={3} /> : <Lock className="size-3" />}
                    </span>
                    {text}
                  </li>
                ))}
              </ul>

              <div className="flex-1" />
              <button
                type="button"
                disabled={busyPlan !== null}
                onClick={() => handleSelectPlan(p.id)}
                className={`mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-full px-4 text-[14px] font-extrabold transition disabled:opacity-60 ${
                  isCurrent ? "border-[1.5px] border-leaf-200 bg-white text-ink-text hover:bg-leaf-50" : isPremium ? "bg-leaf-500 text-white hover:bg-leaf-600" : "bg-ink text-white hover:bg-ink-soft"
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
            </section>
          );
        })}
      </div>
    </main>
  );
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div>
      <p className="text-[12px] font-semibold text-white/55">{label}</p>
      <p className={`text-[17px] font-extrabold ${accent ? "text-leaf-400" : ""}`}>{value}</p>
    </div>
  );
}

function UsageMeter({ icon, tone, label, used, max }: { icon: React.ReactNode; tone: string; label: string; used: number; max: number | null }) {
  const pct = max ? Math.min(100, Math.round((used / max) * 100)) : 100;
  // a cap of 1 (one kitchen) is the normal set-up, not something running out
  const full = max !== null && max > 1 && used >= max;
  return (
    <div className="rounded-2xl bg-surface p-4">
      <div className="flex items-center gap-2.5">
        <span className={`grid size-9 shrink-0 place-items-center rounded-full ${tone}`}>{icon}</span>
        <span className="text-[13.5px] font-extrabold">{label}</span>
      </div>
      <p className="mt-3 text-[22px] leading-none font-extrabold">
        {used} <span className="text-[14px] font-bold text-muted">/ {max ?? "Unlimited"}</span>
      </p>
      <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-black/6">
        <div
          className={`h-full rounded-full ${
            max === null ? "bg-[repeating-linear-gradient(90deg,var(--color-leaf-200)_0_8px,var(--color-leaf-100)_8px_16px)]" : max > 1 && pct >= 80 ? "bg-amber-500" : "bg-leaf-500"
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
      {full && <p className="mt-2 text-[11.5px] font-bold text-amber-700">Plan limit reached · Premium has no limit</p>}
    </div>
  );
}

function FeatureRow({ icon, label, on }: { icon: React.ReactNode; label: string; on: boolean }) {
  return (
    <div className={`flex items-center gap-2.5 rounded-2xl px-4 py-3.5 ${on ? "bg-leaf-50" : "bg-surface"}`}>
      <span className={`grid size-9 shrink-0 place-items-center rounded-full bg-white ${on ? "text-leaf-600" : "text-muted"}`}>{icon}</span>
      <span className="flex-1 text-[13.5px] font-extrabold">{label}</span>
      {on ? (
        <span className="flex h-7 items-center gap-1 rounded-full bg-leaf-500 px-3 text-[12px] font-extrabold text-white">
          <Check className="size-3.5" strokeWidth={3} /> Included
        </span>
      ) : (
        <span className="flex h-7 items-center gap-1 rounded-full bg-white px-3 text-[12px] font-extrabold text-muted">
          <Lock className="size-3" /> Premium only
        </span>
      )}
    </div>
  );
}
