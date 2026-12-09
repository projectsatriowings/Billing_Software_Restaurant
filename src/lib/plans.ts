// SaaS subscription plans for restaurant clients. Shared by /admin, /register, and server APIs.

export type PlanId = "starter" | "growth" | "pro" | "enterprise";
export type TenantStatus = "active" | "trial" | "suspended";
export type BillingCycle = "monthly" | "yearly";

export interface PlanInfo {
  id: PlanId;
  name: string;
  monthlyPrice: number;
  yearlyPrice: number;
  summary: string;
  badgeCls: string;
}

export const PLANS: Record<PlanId, PlanInfo> = {
  starter: {
    id: "starter",
    name: "Starter",
    monthlyPrice: 999,
    yearlyPrice: 9990,
    summary: "Up to 8 tables · QR Menu, Orders & Kitchen",
    badgeCls: "bg-surface text-ink",
  },
  growth: {
    id: "growth",
    name: "Growth",
    monthlyPrice: 2499,
    yearlyPrice: 24990,
    summary: "Up to 25 tables · Counter, POS, Takeaway & Games",
    badgeCls: "bg-sky text-ink",
  },
  pro: {
    id: "pro",
    name: "Pro",
    monthlyPrice: 4999,
    yearlyPrice: 49990,
    summary: "Unlimited tables · Reports, Custom Branding & Support",
    badgeCls: "bg-leaf-100 text-leaf-600",
  },
  enterprise: {
    id: "enterprise",
    name: "Enterprise",
    monthlyPrice: 9999,
    yearlyPrice: 99990,
    summary: "Multi-branch · Dedicated Neon DB & SLA",
    badgeCls: "bg-butter text-ink",
  },
};

export const PLAN_LIST: PlanInfo[] = [PLANS.starter, PLANS.growth, PLANS.pro, PLANS.enterprise];

/** Free trial length for new restaurants; the app asks for a plan after this. */
export const TRIAL_DAYS = 7;

/** What one billing period of a plan costs. */
export const periodPrice = (plan: PlanId, cycle: BillingCycle) => (cycle === "yearly" ? PLANS[plan].yearlyPrice : PLANS[plan].monthlyPrice);

/** The same plan's cost spread over one month (yearly plans count as a twelfth). */
export const monthlyValue = (plan: PlanId, cycle: BillingCycle) =>
  cycle === "yearly" ? Math.round(PLANS[plan].yearlyPrice / 12) : PLANS[plan].monthlyPrice;

/** Adds one billing period (a month or a year) to a date. */
export function addPeriod(from: Date, cycle: BillingCycle): Date {
  const d = new Date(from);
  if (cycle === "yearly") d.setFullYear(d.getFullYear() + 1);
  else d.setMonth(d.getMonth() + 1);
  return d;
}

export const STATUS_META: Record<TenantStatus, { label: string; cls: string }> = {
  active: { label: "Active", cls: "bg-leaf-100 text-leaf-600" },
  trial: { label: "Trial", cls: "bg-butter text-ink" },
  suspended: { label: "Suspended", cls: "bg-[#fdecea] text-nonveg" },
};
