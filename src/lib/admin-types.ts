// Shapes the Super Admin console gets from /api/admin/*. Shared by the server and the screens.

import type { BillingCycle, PlanId, PlanInfo, TenantStatus } from "./plans";

export interface AdminTenant {
  id: string;
  slug: string;
  name: string;
  ownerName: string;
  ownerEmail: string;
  staffPin: string;
  plan: PlanId;
  status: TenantStatus;
  billingCycle: BillingCycle;
  /** paid up to (active) or trial end (trial); null = no billing date set */
  planExpiresAt: string | null;
  notes: string;
  neonDbName: string | null;
  createdAt: string;
  /** signs in with email + password (false = still on the old staff PIN) */
  hasLogin: boolean;
  lastPaidAt: string | null;
  totalPaid: number;
  autopay?: boolean;
  razorpaySubId?: string | null;
  /** when Super Admin last sent an in-app payment reminder popup */
  paymentReminderAt?: string | null;
  /** optional message shown inside the restaurant's payment reminder popup */
  paymentReminderMsg?: string;
}

export type SubscriptionMethod = "upi" | "bank" | "card" | "cash" | "online" | "other";

/** A subscription payment the restaurant made to the platform (one invoice). */
export interface AdminPayment {
  id: string;
  tenantId: string | null;
  tenantName: string;
  invoiceNo: string;
  amount: number;
  method: SubscriptionMethod;
  plan: PlanId;
  billingCycle: BillingCycle;
  periodStart: string;
  periodEnd: string;
  note: string;
  paidAt: string;
}

export type AdminEventKind = "signup" | "created" | "payment" | "plan" | "status" | "trial" | "reminder" | "edit" | "deleted";

export interface AdminEvent {
  id: string;
  at: string;
  tenantId: string | null;
  tenantName: string;
  kind: AdminEventKind;
  message: string;
}

export interface RevenueMonth {
  /** "2026-12" */
  month: string;
  collected: number;
  newClients: number;
  churned: number;
}

export interface AdminOverview {
  now: number;
  tenants: AdminTenant[];
  payments: AdminPayment[];
  events: AdminEvent[];
  revenue: RevenueMonth[];
  plans?: PlanInfo[];
}

/** How a restaurant is using the app, read from its own database. */
export interface TenantUsage {
  ok: boolean;
  error?: string;
  latencyMs: number | null;
  ordersToday: number;
  /** orders per day, oldest first, last = today */
  orders7d: number[];
  salesToday: number;
  lastOrderAt: string | null;
  tables: number;
}

export interface AdminHealth {
  masterOk: boolean;
  masterMs: number | null;
  neon: "ok" | "error" | "not-set";
  neonError?: string;
  /** which settings are present on the server (never their values) */
  env: { key: string; ok: boolean; note: string }[];
}

export interface AdminUsageView {
  now: number;
  usage: Record<string, TenantUsage>;
  health: AdminHealth;
}
