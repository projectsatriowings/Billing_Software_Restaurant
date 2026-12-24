"use client";

// Small building blocks shared by the Super Admin console screens.

import { useEffect } from "react";
import { X } from "lucide-react";
import type { AdminEvent, AdminTenant } from "@/lib/admin-types";
import { periodPrice, type PlanInfo } from "@/lib/plans";

export const DAY = 86_400_000;

export const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

/** ₹1.2L / ₹45.3K style for chart axes and big numbers. */
export const inrShort = (n: number) =>
  n >= 10_000_000
    ? `₹${(n / 10_000_000).toFixed(1).replace(/\.0$/, "")}Cr`
    : n >= 100_000
      ? `₹${(n / 100_000).toFixed(1).replace(/\.0$/, "")}L`
      : n >= 1000
        ? `₹${(n / 1000).toFixed(1).replace(/\.0$/, "")}K`
        : `₹${Math.round(n)}`;

export const fmtDate = (iso: string | number | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—";

export const fmtDateShort = (iso: string | number | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "—";

export function ago(iso: string | null | undefined, now: number) {
  if (!iso) return "—";
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
  const d = Math.floor(s / 86_400);
  return d === 1 ? "yesterday" : d < 30 ? `${d} days ago` : fmtDate(iso);
}

/** "2026-12-31" in the admin's own time zone (for <input type="date">). */
export function localDay(iso: string | number | null | undefined) {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export const toSlug = (s: string) =>
  s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

export type DueKind = "suspended" | "none" | "overdue" | "due" | "trial-ended" | "trial-ending" | "trial" | "paid";

export interface DueInfo {
  kind: DueKind;
  /** days until the date (negative = past) */
  days: number | null;
  label: string;
  cls: string;
  /** needs the admin's attention (shows in Renewals and the bell) */
  attention: boolean;
}

export const PILL = {
  red: "bg-[#fdecea] text-nonveg",
  amber: "bg-[#fcf3dd] text-[#b7791f]",
  green: "bg-leaf-100 text-leaf-600",
  blue: "bg-[#e8f0f9] text-[#3d7cc0]",
  grey: "bg-surface text-ink",
  black: "bg-ink text-white",
} as const;

const inDays = (d: number) => (d === 0 ? "today" : d === 1 ? "tomorrow" : `in ${d} days`);

/** Where a client stands with billing: paid up, due soon, overdue, trial ending… */
export function dueInfo(t: AdminTenant, now: number): DueInfo {
  if (t.status === "suspended") return { kind: "suspended", days: null, label: "Suspended", cls: PILL.red, attention: false };
  if (!t.planExpiresAt) return { kind: "none", days: null, label: "No date set", cls: PILL.grey, attention: t.status === "active" };
  const days = Math.ceil((new Date(t.planExpiresAt).getTime() - now) / DAY);
  if (t.status === "trial") {
    if (days < 0) return { kind: "trial-ended", days, label: `Trial ended ${-days}d ago`, cls: PILL.red, attention: true };
    if (days <= 7) return { kind: "trial-ending", days, label: `Trial ends ${inDays(days)}`, cls: PILL.amber, attention: true };
    return { kind: "trial", days, label: `Trial · ${days} days left`, cls: PILL.blue, attention: false };
  }
  if (days < 0) return { kind: "overdue", days, label: `Overdue ${-days}d`, cls: PILL.red, attention: true };
  if (days <= 7) return { kind: "due", days, label: `Due ${inDays(days)}`, cls: PILL.amber, attention: true };
  return { kind: "paid", days, label: `Paid till ${fmtDateShort(t.planExpiresAt)}`, cls: PILL.green, attention: false };
}

export const amountDue = (t: AdminTenant, plans?: readonly PlanInfo[]) => periodPrice(t.plan, t.billingCycle, plans);

const AVATAR = ["#7fa53a", "#141414", "#6a8d2d", "#2a2a2a", "#9cbf5c", "#4b4b4b"];

export function Avatar({ name, size = 34 }: { name: string; size?: number }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return (
    <span
      className="grid shrink-0 place-items-center rounded-[11px] font-extrabold text-white"
      style={{ width: size, height: size, background: AVATAR[h % AVATAR.length], fontSize: size * 0.38 }}
    >
      {initials || "?"}
    </span>
  );
}

export function Card({ className = "", children }: { className?: string; children: React.ReactNode }) {
  return <section className={`rounded-3xl border border-white bg-white/95 shadow-soft ${className}`}>{children}</section>;
}

export function Pill({ cls, children }: { cls: string; children: React.ReactNode }) {
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-extrabold whitespace-nowrap ${cls}`}>{children}</span>;
}

export function CardTitle({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="text-[15.5px] font-extrabold">{title}</h2>
      {sub && <small className="text-[11.5px] font-semibold text-muted">{sub}</small>}
      {children && <div className="ml-auto flex items-center gap-2">{children}</div>}
    </div>
  );
}

/** Tiny 7-day line chart. */
export function Spark({ data, w = 84, h = 26 }: { data: number[]; w?: number; h?: number }) {
  const max = Math.max(1, ...data);
  const pts = data.map((v, i) => [(i / Math.max(1, data.length - 1)) * (w - 4) + 2, h - 3 - (v / max) * (h - 6)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const flat = data.every((v) => v === 0);
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden>
      <path d={`${line} L${w - 2},${h} L2,${h} Z`} fill={flat ? "transparent" : "#e6f1d8"} />
      <path d={line} fill="none" stroke={flat ? "#d0d0cc" : "#7fa53a"} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-full bg-surface p-[3px]">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          className={`rounded-full px-3 py-1 text-[11.5px] font-bold transition ${value === o.id ? "bg-white text-ink shadow-[0_2px_6px_rgb(0_0_0/0.08)]" : "text-muted hover:text-ink"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Chips<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          className={`rounded-full px-3 py-1.5 text-[11.5px] font-bold transition ${value === o.id ? "bg-ink text-white" : "bg-surface text-muted hover:text-ink"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Modal({ title, sub, onClose, width = 480, children }: { title: string; sub?: React.ReactNode; onClose: () => void; width?: number; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-ink/45 p-4 backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className="relative max-h-[92dvh] w-full overflow-y-auto rounded-3xl bg-white p-6 shadow-lift" style={{ maxWidth: width }}>
        <button type="button" onClick={onClose} aria-label="Close" className="absolute top-4 right-4 grid size-9 place-items-center rounded-full bg-surface hover:bg-line">
          <X className="size-4" />
        </button>
        <h2 className="pr-10 text-[20px] font-extrabold">{title}</h2>
        {sub && <div className="mt-0.5 text-[12.5px] font-semibold text-muted">{sub}</div>}
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}

export const field = "mt-1 h-11 w-full rounded-2xl bg-surface px-3.5 text-[13.5px] font-bold outline-none focus:bg-white focus:ring-2 focus:ring-ink";

export function Field({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="text-[12px] font-bold text-muted">{label}</span>
      {children}
    </label>
  );
}

export function Empty({ icon, title, text }: { icon: React.ReactNode; title: string; text?: string }) {
  return (
    <div className="grid place-items-center px-6 py-12 text-center">
      <span className="grid size-12 place-items-center rounded-2xl bg-surface text-muted">{icon}</span>
      <p className="mt-3 text-[15px] font-extrabold">{title}</p>
      {text && <p className="mt-1 max-w-[380px] text-[12.5px] font-semibold text-muted">{text}</p>}
    </div>
  );
}

export const EVENT_STYLE: Record<AdminEvent["kind"], { cls: string; label: string }> = {
  signup: { cls: PILL.green, label: "Sign-up" },
  created: { cls: PILL.green, label: "Created" },
  payment: { cls: PILL.black, label: "Payment" },
  plan: { cls: PILL.blue, label: "Plan" },
  status: { cls: PILL.amber, label: "Status" },
  trial: { cls: PILL.blue, label: "Trial" },
  reminder: { cls: PILL.amber, label: "Reminder" },
  edit: { cls: PILL.grey, label: "Edit" },
  deleted: { cls: PILL.red, label: "Removed" },
};

/** Download rows as a CSV file. */
export function downloadCsv(name: string, rows: (string | number | null | undefined)[][]) {
  const esc = (v: string | number | null | undefined) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const blob = new Blob(["﻿" + rows.map((r) => r.map(esc).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** mailto: link for a renewal / trial reminder — opens the admin's own mail app, nothing is sent automatically. */
export function reminderMailto(t: AdminTenant, now: number) {
  const d = dueInfo(t, now);
  const trial = t.status === "trial";
  const subject = trial ? `Your free trial for ${t.name} ${d.kind === "trial-ended" ? "has ended" : "is ending soon"}` : `Subscription renewal for ${t.name}`;
  const body = trial
    ? `Hi ${t.ownerName || "there"},\n\nYour free trial ${d.kind === "trial-ended" ? "ended on" : "ends on"} ${fmtDate(t.planExpiresAt)}. To keep taking QR orders without a break, please choose a plan and pay ${inr(amountDue(t))} (${t.billingCycle}).\n\nThank you!`
    : `Hi ${t.ownerName || "there"},\n\nYour subscription ${d.kind === "overdue" ? "was due on" : "is due on"} ${fmtDate(t.planExpiresAt)}. Amount: ${inr(amountDue(t))} (${t.billingCycle} plan).\n\nPlease pay to keep your restaurant's QR ordering running.\n\nThank you!`;
  return `mailto:${encodeURIComponent(t.ownerEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/* ------------------------------------------------------------------ */
/* What every console screen gets from the shell                       */
/* ------------------------------------------------------------------ */

export type ViewId = "overview" | "clients" | "subscriptions" | "payments" | "renewals" | "plans" | "databases" | "activity" | "settings";

export interface ConsoleApi {
  data: import("@/lib/admin-types").AdminOverview;
  usage: import("@/lib/admin-types").AdminUsageView | null;
  usageLoading: boolean;
  now: number;
  /** text typed in the header search */
  query: string;
  go: (v: ViewId) => void;
  openClient: (id: string) => void;
  openPayment: (tenantId?: string) => void;
  openRemind: (tenantId: string) => void;
  openAdd: () => void;
  refreshUsage: () => void;
  reload: () => void;
  patchClient: (id: string, patch: Record<string, unknown>, msg: string) => Promise<boolean>;
  removePayment: (id: string) => Promise<void>;
  notify: (msg: string) => void;
}

export const matches = (t: AdminTenant, q: string) =>
  !q.trim() || `${t.name} ${t.slug} ${t.ownerName} ${t.ownerEmail} ${t.neonDbName ?? ""}`.toLowerCase().includes(q.trim().toLowerCase());
