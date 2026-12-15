"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Crown, Lock } from "lucide-react";
import type { PlanLimits } from "@/lib/plans";

export function PlanGate({
  feature,
  title,
  children,
}: {
  feature: keyof PlanLimits["features"];
  title: string;
  children: React.ReactNode;
}) {
  const [allowed, setAllowed] = useState<boolean | null>(null);

  useEffect(() => {
    fetch("/api/counter/subscription")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d?.limits?.features) {
          setAllowed(true);
          return;
        }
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

  if (!allowed) {
    return (
      <div className="mx-auto max-w-lg p-8 text-center">
        <div className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-amber-100 text-amber-600">
          <Lock className="size-7" />
        </div>
        <h2 className="text-xl font-extrabold text-ink-text">{title} is a Premium Feature</h2>
        <p className="mt-2 text-sm text-ink-text/70">
          Your current plan does not include {title.toLowerCase()}. Upgrade to Premium to unlock this module.
        </p>
        <Link
          href="/counter/subscription"
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-leaf-500 px-5 py-3 text-sm font-bold text-white hover:bg-leaf-600"
        >
          <Crown className="size-4" /> Upgrade Plan
        </Link>
      </div>
    );
  }

  return <>{children}</>;
}
