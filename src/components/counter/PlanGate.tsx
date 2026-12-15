"use client";

import { Fragment, useEffect, useState } from "react";
import Link from "next/link";
import { BellRing, Check, ChefHat, Crown, Lock } from "lucide-react";
import { PLAN_LIST, type PlanInfo, type PlanLimits, type TenantStatus } from "@/lib/plans";
import { mascotSrc, type MascotState } from "@/components/mascot/mascot";

type Feature = keyof PlanLimits["features"];

interface GateData {
  status?: TenantStatus;
  planExpiresAt?: number | null;
  plans?: PlanInfo[];
  limits?: PlanLimits;
}

export function PlanGate({
  feature,
  title,
  children,
}: {
  feature: Feature;
  title: string;
  children: React.ReactNode;
}) {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [data, setData] = useState<GateData | null>(null);

  useEffect(() => {
    fetch("/api/counter/subscription")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d?.limits?.features) {
          setAllowed(true);
          return;
        }
        setData(d);
        setAllowed(Boolean(d.limits.features[feature]));
      })
      .catch(() => setAllowed(true));
  }, [feature]);

  if (allowed === null) {
    return (
      <div className="p-8">
        <div className="h-40 animate-pulse rounded-2xl bg-black/5" />
      </div>
    );
  }

  if (!allowed) return <LockedFeature feature={feature} title={title} data={data} />;

  return <>{children}</>;
}

/* ---------- the locked screen ---------- */

interface Pitch {
  clip: MascotState;
  bubble: string;
  headline: string;
  sub: string;
  steps: { title: string; body: React.ReactNode }[];
}

const PITCH: Partial<Record<Feature, Pitch>> = {
  takeaway: {
    clip: "serving",
    bubble: "Parcel orders? I’ll pack them hot — just switch on Premium!",
    headline: "Takeaway is part of Premium",
    sub: "Sell parcels from the same counter. Your menu, tables and kitchen stay exactly as they are.",
    steps: [
      { title: "Bill the parcel", body: <ParcelBill /> },
      { title: "Kitchen cooks it", body: <ParcelToken /> },
      { title: "Call the token", body: <ParcelReady /> },
    ],
  },
  reports: {
    clip: "tasting",
    bubble: "I keep count of every sale — switch on Premium to see it all!",
    headline: "Sales reports are part of Premium",
    sub: "See how the day went — sales, payments and your best sellers. Export it any time.",
    steps: [
      { title: "Day sales", body: <DaySales /> },
      { title: "Payment-wise summary", body: <PaymentSplit /> },
      { title: "Top sellers", body: <TopSellers /> },
    ],
  },
};

function LockedFeature({ feature, title, data }: { feature: Feature; title: string; data: GateData | null }) {
  const [now] = useState(() => Date.now());
  const [chefOn, setChefOn] = useState(false); // the chef-hat icon stands in until the clip plays
  const pitch = PITCH[feature];
  const premium = (data?.plans?.length ? data.plans : PLAN_LIST).find((p) => p.id === "premium");
  const trialDays =
    data?.status === "trial" && data.planExpiresAt ? Math.max(0, Math.ceil((data.planExpiresAt - now) / 86_400_000)) : null;
  const perks = ["Takeaway", "Sales reports", "Separate kitchens", "Unlimited tables & menu"];

  return (
    <main className="flex min-w-0 flex-1 flex-col items-center justify-center overflow-y-auto px-4 pt-8 pb-24 sm:px-7 sm:pb-8">
      {/* chef + speech bubble */}
      <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start sm:gap-4">
        <div className="relative size-44 shrink-0 overflow-hidden rounded-full bg-[radial-gradient(circle_at_50%_40%,#fff,var(--color-leaf-100)_70%)] shadow-soft sm:size-56">
          {!chefOn && <ChefHat className="absolute top-1/2 left-1/2 size-16 -translate-1/2 text-leaf-500/40" aria-hidden />}
          <video
            className="absolute inset-0 mt-2 h-full w-full object-cover mix-blend-multiply"
            src={mascotSrc(pitch?.clip ?? "idle")}
            autoPlay
            loop
            muted
            playsInline
            disablePictureInPicture
            aria-hidden="true"
            onPlaying={() => setChefOn(true)}
          />
        </div>
        <p className="max-w-64 rounded-[22px] bg-white px-4.5 py-3.5 text-center text-[14.5px] font-bold shadow-soft sm:mt-10 sm:rounded-bl-md sm:text-left">
          {pitch?.bubble ?? `${title} comes with Premium — switch it on any time!`}
        </p>
      </div>

      <span className="mt-6 flex h-7.5 items-center gap-1.5 rounded-full bg-leaf-100 px-3.5 text-[12.5px] font-extrabold text-leaf-600">
        <Lock className="size-3.5" /> Premium feature
      </span>
      <h1 className="mt-3 text-center text-[30px] leading-tight font-extrabold tracking-tight sm:text-[38px]">
        {pitch?.headline ?? `${title} is part of Premium`}
      </h1>
      <p className="mt-2 max-w-190 text-center text-[15px] font-medium text-muted">
        {pitch?.sub ?? `Your current plan does not include ${title.toLowerCase()}. Upgrade to Premium to unlock it.`}
      </p>

      {/* how it works */}
      {pitch && (
        <div className="mt-8 grid w-full max-w-270 gap-3 md:grid-cols-[1fr_auto_1fr_auto_1fr] md:gap-0">
          {pitch.steps.map((s, i) => (
            <Fragment key={s.title}>
              {i > 0 && <StepArrow />}
              <section className="rounded-3xl border border-white bg-white/95 p-5 shadow-soft">
                <div className="flex items-center gap-2.5">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-ink text-[13px] font-extrabold text-white">{i + 1}</span>
                  <h2 className="text-[15.5px] font-extrabold">{s.title}</h2>
                </div>
                <div className="mt-3.5">{s.body}</div>
              </section>
            </Fragment>
          ))}
        </div>
      )}

      {/* price + upgrade */}
      <section className="mt-5 flex w-full max-w-270 flex-col gap-5 rounded-3xl border border-white bg-white/95 p-5 shadow-soft md:flex-row md:items-center md:pl-7">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-[17px] font-extrabold">Premium</span>
            {premium && (
              <>
                <span className="text-[26px] font-extrabold tracking-tight">₹{premium.monthlyPrice.toLocaleString("en-IN")}</span>
                <span className="text-[13px] font-bold text-muted">/ month</span>
              </>
            )}
          </p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {perks.map((p) => (
              <span key={p} className="flex h-6.5 items-center gap-1 rounded-full bg-leaf-50 px-2.5 text-[12px] font-extrabold text-leaf-600">
                <Check className="size-3.5" strokeWidth={3} /> {p}
              </span>
            ))}
          </div>
        </div>
        <div className="flex flex-col items-center gap-2">
          <div className="flex w-full flex-wrap gap-2.5">
            <Link
              href="/counter/subscription"
              className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-leaf-500 px-6 text-[14.5px] font-extrabold whitespace-nowrap text-white shadow-soft transition hover:bg-leaf-600"
            >
              <Crown className="size-4" /> Upgrade to Premium
            </Link>
            <Link
              href="/counter/subscription#plans"
              className="flex h-12 flex-1 items-center justify-center rounded-full bg-surface px-6 text-[14.5px] font-extrabold whitespace-nowrap transition hover:bg-black/6"
            >
              Compare plans
            </Link>
          </div>
          {trialDays !== null && (
            <p className="text-[12px] font-bold text-muted">
              Free trial · {trialDays} day{trialDays === 1 ? "" : "s"} left
            </p>
          )}
        </div>
      </section>
    </main>
  );
}

function StepArrow() {
  return (
    <svg viewBox="0 0 46 20" className="hidden w-11.5 self-center text-leaf-500 md:block" aria-hidden>
      <path d="M4 10h34m-6-6 6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="4 5" />
    </svg>
  );
}

/* ---------- small sample pictures inside the steps (illustrations, not the shop's data) ---------- */

const box = "rounded-2xl bg-surface px-3.5 py-3 text-[13px] font-semibold";

function ParcelBill() {
  return (
    <div className={box}>
      <div className="flex justify-between">
        <span>2 × Chicken Biryani</span>
        <b>₹500</b>
      </div>
      <div className="mt-1.5 flex justify-between">
        <span>1 × Lime soda</span>
        <b>₹40</b>
      </div>
      <div className="mt-2.5 flex items-center justify-between border-t border-dashed border-black/15 pt-2.5">
        <span className="rounded-full bg-leaf-500 px-2.5 py-0.5 text-[11px] font-extrabold text-white">Paid · UPI</span>
        <b>₹540</b>
      </div>
    </div>
  );
}

function ParcelToken() {
  return (
    <div className={box}>
      <div className="flex items-center justify-between">
        <span className="rounded-full bg-ink px-2.5 py-0.5 text-[12px] font-extrabold text-white">Token 14</span>
        <span className="rounded-full bg-butter px-2.5 py-0.5 text-[11px] font-extrabold">Cooking</span>
      </div>
      <p className="mt-2.5">2 × Chicken Biryani</p>
      <p className="mt-1 text-muted">1 × Lime soda · Parcel</p>
    </div>
  );
}

function ParcelReady() {
  return (
    <div className="flex items-center justify-between rounded-2xl bg-linear-to-br from-leaf-500 to-leaf-600 px-4 py-3 text-white">
      <div>
        <p className="text-[12px] font-bold opacity-80">Ready to collect</p>
        <p className="text-[38px] leading-tight font-extrabold">14</p>
      </div>
      <BellRing className="size-8 opacity-90" />
    </div>
  );
}

function DaySales() {
  return (
    <div className={box}>
      <p className="text-[12px] font-bold text-muted">Today</p>
      <p className="text-[26px] leading-tight font-extrabold">₹18,450</p>
      <div className="mt-2 flex items-end gap-1" aria-hidden>
        {[30, 45, 38, 60, 52, 75, 90].map((h, i) => (
          <span key={i} className="flex-1 rounded-t bg-leaf-300" style={{ height: `${h * 0.36}px` }} />
        ))}
      </div>
    </div>
  );
}

function PaymentSplit() {
  return (
    <div className={`${box} space-y-2`}>
      {[
        ["UPI", 62],
        ["Cash", 26],
        ["Card", 12],
      ].map(([m, pct]) => (
        <div key={m}>
          <div className="flex justify-between text-[12px]">
            <b>{m}</b>
            <span className="text-muted">{pct}%</span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-white">
            <div className="h-full rounded-full bg-leaf-500" style={{ width: `${pct}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function TopSellers() {
  return (
    <div className={`${box} space-y-2`}>
      {[
        ["Chicken Biryani", 42],
        ["Masala Dosa", 31],
        ["Filter Coffee", 27],
      ].map(([name, n], i) => (
        <div key={name} className="flex items-center gap-2.5">
          <span className={`grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-extrabold ${i === 0 ? "bg-leaf-500 text-white" : "bg-white"}`}>
            {i + 1}
          </span>
          <span className="flex-1 truncate">{name}</span>
          <b>×{n}</b>
        </div>
      ))}
    </div>
  );
}
