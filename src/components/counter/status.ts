// How each table state looks on the counter screen.

import type { CounterView, FloorStatus } from "@/lib/api-types";
import { formatINR } from "@/lib/order";

export const STATUS: Record<FloorStatus, { label: string; short: string; color: string }> = {
  free: { label: "Free", short: "Free", color: "#b9b9b3" },
  seated: { label: "Looking at the menu", short: "Seated", color: "#0ea5e9" },
  ordered: { label: "Order placed", short: "Ordered", color: "#3d7cc0" },
  cooking: { label: "Food cooking", short: "Cooking", color: "#e0a43a" },
  ready: { label: "Food ready", short: "Food ready", color: "#14a3a3" },
  eating: { label: "Eating", short: "Eating", color: "#7fa53a" },
  bill: { label: "Wants the bill", short: "Bill", color: "#f26b3a" },
  cleaning: { label: "Needs cleaning", short: "Cleaning", color: "#7c5ce0" },
};

export const REQUEST_LABEL: Record<string, string> = {
  waiter: "Calling the waiter",
  water: "Wants water",
  plates: "Wants plates",
  cutlery: "Wants cutlery",
  tissues: "Wants tissues",
  chutney: "Wants more chutney",
  clean: "Wants the table wiped",
  // real payments: the guest tells the counter how they're paying
  "pay-upi": "Says they paid by UPI — check your UPI app, then collect",
  "pay-card": "Wants to pay by card — take the card machine",
  "pay-cash": "Wants to pay cash",
};
export const requestLabel = (kind: string) => REQUEST_LABEL[kind] ?? `Wants ${kind}`;

/** "Says they paid by UPI" → "says they paid by UPI" (keeps UPI in capitals). */
const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

export const rupees = (n: number) => formatINR(n, { whole: true });

export function ago(ms: number) {
  const m = Math.floor(Math.max(0, ms) / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min`;
  if (m < 24 * 60) return `${Math.floor(m / 60)} h ${m % 60} min`;
  const d = Math.floor(m / 1440);
  return `${d} ${d === 1 ? "day" : "days"}`;
}

/** One thing someone at the counter should do now. */
export interface Attention {
  key: string;
  table: number;
  at: number;
  kind: "bill" | "request" | "ready" | "cleaning";
  title: string;
  detail: string;
  /** request time (for request-done) or round id (for picked) */
  ref?: number | string;
  /** takeaway token (table is 0) */
  token?: number;
  /** bill only: how the guest said they're paying (from their "I'm paying by …" request) */
  pay?: string;
}

/** Short words for the guest's chosen way to pay, on the counter's bill chip. */
export const PAY_CLAIM: Record<string, string> = {
  cash: "Paying cash",
  card: "Paying by card",
  upi: "Says paid by UPI",
};

export function attentionOf(v: CounterView | null, now: number): Attention[] {
  if (!v) return [];
  const out: Attention[] = [];
  for (const t of v.tables) {
    // The guest's "I'm paying by …" belongs to the bill: one Settle chip, never a separate "Done"
    // (marking it done would send the guest back to "Pay now" while the waiter is still collecting).
    const claim = t.paidAt ? undefined : t.requests.findLast((r) => r.kind.startsWith("pay-"));
    const pay = claim?.kind.slice(4);
    if ((t.status === "bill" && t.billRequestedAt) || claim) {
      const at = t.billRequestedAt ?? claim!.at;
      const what = pay ? (PAY_CLAIM[pay] ?? `Paying by ${pay}`).toLowerCase() : "wants the bill";
      out.push({ key: `bill-${t.table}-${at}-${pay ?? ""}`, table: t.table, at, kind: "bill", pay, title: `Table ${t.table} ${what}`, detail: `${rupees(t.total)} · waiting ${ago(now - at)}` });
    }
    for (const r of t.requests) {
      if (r.kind.startsWith("pay-")) continue;
      out.push({ key: `req-${t.table}-${r.at}`, table: t.table, at: r.at, kind: "request", title: `Table ${t.table}: ${lowerFirst(requestLabel(r.kind))}`, detail: ago(now - r.at), ref: r.at });
    }
    for (const id of t.readyRounds) {
      // each kitchen section's part comes out on its own: say which dishes are waiting, and where
      const parts = (t.readyParts ?? []).filter((p) => p.roundId === id);
      const detail = parts.length ? parts.map((p) => `${p.dishes.join(", ")} at ${p.station}`).join(" · ") : "Waiting at the pass";
      out.push({ key: `ready-${id}-${parts.map((p) => p.station).join("+")}`, table: t.table, at: t.since, kind: "ready", title: `Table ${t.table} food is ready`, detail, ref: id });
    }
    if (t.status === "cleaning" && t.paidAt) {
      out.push({ key: `clean-${t.table}-${t.paidAt}`, table: t.table, at: t.paidAt, kind: "cleaning", title: `Table ${t.table} needs cleaning`, detail: `Paid ${ago(now - t.paidAt)} ago` });
    }
  }
  for (const o of v.takeaway ?? []) {
    if (o.status !== "ready") continue;
    out.push({ key: `ready-${o.roundId}`, table: 0, token: o.token, at: o.readyAt ?? o.placedAt, kind: "ready", title: `Takeaway #${o.token} is ready`, detail: o.name ? `For ${o.name} · hand it over` : "Hand it to the customer", ref: o.roundId });
  }
  return out.sort((a, b) => a.at - b.at);
}
