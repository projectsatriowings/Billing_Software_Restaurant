// SaaS subscription plans for restaurant clients. Shared by /admin, /register, and server APIs.
// Default plans are seeded into the Master DB `plans` table and can be edited/created in /admin.

export type PlanId = string;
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

export const PLANS: Record<string, PlanInfo> = {
  starter: {
    id: "starter",
    name: "Starter",
    monthlyPrice: 999,
    yearlyPrice: 9990,
    summary: "Up to 8 tables · QR Menu, Orders & Kitchen",
    badgeCls: "bg-surface text-ink-text",
  },
  growth: {
    id: "growth",
    name: "Growth",
    monthlyPrice: 2499,
    yearlyPrice: 24990,
    summary: "Up to 25 tables · Counter, POS, Takeaway & Games",
    badgeCls: "bg-sky text-ink-text",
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
    badgeCls: "bg-butter text-ink-text",
  },
};

export const PLAN_LIST: PlanInfo[] = [PLANS.starter, PLANS.growth, PLANS.pro, PLANS.enterprise];

/** Free trial length for new restaurants; the app asks for a plan after this. */
export const TRIAL_DAYS = 7;

/** Look up a plan from a live DB list (or fallback to built-in defaults). */
export function planById(id: string, plans?: readonly PlanInfo[]): PlanInfo {
  return plans?.find((p) => p.id === id) ?? PLANS[id] ?? PLANS.starter;
}

/** What one billing period of a plan costs. */
export const periodPrice = (plan: PlanId, cycle: BillingCycle, plans?: readonly PlanInfo[]) => {
  const p = planById(plan, plans);
  return cycle === "yearly" ? p.yearlyPrice : p.monthlyPrice;
};

/** The same plan's cost spread over one month (yearly plans count as a twelfth). */
export const monthlyValue = (plan: PlanId, cycle: BillingCycle, plans?: readonly PlanInfo[]) => {
  const p = planById(plan, plans);
  return cycle === "yearly" ? Math.round(p.yearlyPrice / 12) : p.monthlyPrice;
};

/** Adds one billing period (a month or a year) to a date. */
export function addPeriod(from: Date, cycle: BillingCycle): Date {
  const d = new Date(from);
  if (cycle === "yearly") d.setFullYear(d.getFullYear() + 1);
  else d.setMonth(d.getMonth() + 1);
  return d;
}

export const STATUS_META: Record<TenantStatus, { label: string; cls: string }> = {
  active: { label: "Active", cls: "bg-leaf-100 text-leaf-600" },
  trial: { label: "Trial", cls: "bg-butter text-ink-text" },
  suspended: { label: "Suspended", cls: "bg-[#fdecea] text-nonveg" },
};

export interface PlanLimits {
  maxTables: number | null; // null = unlimited
  features: {
    menuAndKitchen: boolean;
    counterAndPos: boolean;
    takeaway: boolean;
    tableGames: boolean;
    reports: boolean;
  };
}

export function planLimits(plan: PlanId): PlanLimits {
  if (plan === "starter") {
    return {
      maxTables: 8,
      features: { menuAndKitchen: true, counterAndPos: false, takeaway: false, tableGames: false, reports: false },
    };
  }
  if (plan === "growth") {
    return {
      maxTables: 25,
      features: { menuAndKitchen: true, counterAndPos: true, takeaway: true, tableGames: true, reports: false },
    };
  }
  return {
    maxTables: null,
    features: { menuAndKitchen: true, counterAndPos: true, takeaway: true, tableGames: true, reports: true },
  };
}
