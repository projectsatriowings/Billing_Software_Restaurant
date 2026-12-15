// SaaS subscription plans for restaurant clients. Shared by /admin, /register, and server APIs.
// Default plans are seeded into the Master DB `plans` table and can be edited/created in /admin.

export type PlanId = string;
export type TenantStatus = "active" | "trial" | "suspended";
export type BillingCycle = "monthly" | "yearly";

export interface PlanLimits {
  maxTables: number | null; // null = unlimited
  maxMenuItems: number | null; // null = unlimited
  maxKitchens: number | null; // null = unlimited (1 = single kitchen only)
  features: {
    menuAndKitchen: boolean;
    counterAndPos: boolean;
    takeaway: boolean;
    separateKitchen: boolean;
    tableGames: boolean;
    reports: boolean;
  };
}

export interface PlanInfo {
  id: PlanId;
  name: string;
  monthlyPrice: number;
  yearlyPrice: number;
  summary: string;
  badgeCls: string;
  limits?: PlanLimits;
}

export const STANDARD_LIMITS: PlanLimits = {
  maxTables: 8,
  maxMenuItems: 50,
  maxKitchens: 1,
  features: {
    menuAndKitchen: true,
    counterAndPos: true,
    takeaway: false,
    separateKitchen: false,
    tableGames: true,
    reports: false,
  },
};

export const PREMIUM_LIMITS: PlanLimits = {
  maxTables: null,
  maxMenuItems: null,
  maxKitchens: null,
  features: {
    menuAndKitchen: true,
    counterAndPos: true,
    takeaway: true,
    separateKitchen: true,
    tableGames: true,
    reports: true,
  },
};

export const PLANS: Record<string, PlanInfo> = {
  standard: {
    id: "standard",
    name: "Standard",
    monthlyPrice: 999,
    yearlyPrice: 9990,
    summary: "Up to 8 tables · 50 menu items · 1 kitchen · No Takeaway or Sales Analysis",
    badgeCls: "bg-surface text-ink-text",
    limits: STANDARD_LIMITS,
  },
  premium: {
    id: "premium",
    name: "Premium",
    monthlyPrice: 2499,
    yearlyPrice: 24990,
    summary: "Unlimited tables & menu · Separate kitchens · Takeaway & Sales Analysis",
    badgeCls: "bg-leaf-100 text-leaf-600",
    limits: PREMIUM_LIMITS,
  },
};

export const PLAN_LIST: PlanInfo[] = [PLANS.standard, PLANS.premium];

/** Free trial length for new restaurants; the app asks for a plan after this. */
export const TRIAL_DAYS = 7;

/** Look up a plan from a live DB list (or fallback to built-in defaults). */
export function planById(id: string, plans?: readonly PlanInfo[]): PlanInfo {
  return plans?.find((p) => p.id === id) ?? PLANS[id] ?? PLANS.standard;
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

export function planLimits(plan: PlanId, customLimits?: PlanLimits | null): PlanLimits {
  if (customLimits) return customLimits;
  if (plan === "standard" || plan === "starter") {
    return STANDARD_LIMITS;
  }
  return PREMIUM_LIMITS;
}
