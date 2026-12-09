"use client";

import { useMemo, useState } from "react";
import { CalendarClock, Mail, Printer, Receipt, Sparkles, Trash2 } from "lucide-react";
import type { AdminPayment, AdminTenant } from "@/lib/admin-types";
import { monthlyValue, PLAN_LIST, PLANS, periodPrice } from "@/lib/plans";
import { METHOD_LABEL } from "./Dialogs";
import { statusPill } from "./ClientsView";
import { PLAN_COLOR, useStats } from "./OverviewView";
import {
  amountDue,
  Avatar,
  Card,
  CardTitle,
  Chips,
  dueInfo,
  Empty,
  fmtDate,
  inr,
  matches,
  Pill,
  reminderMailto,
  type ConsoleApi,
  type DueInfo,
} from "./kit";

function Summary({ items }: { items: { label: string; value: string; sub?: string; dark?: boolean }[] }) {
  return (
    <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
      {items.map((i) => (
        <div key={i.label} className={`rounded-3xl border p-4 shadow-soft ${i.dark ? "border-ink bg-ink text-white" : "border-white bg-white/95"}`}>
          <p className={`text-[12px] font-bold ${i.dark ? "text-white/60" : "text-muted"}`}>{i.label}</p>
          <b className="mt-1 block text-[24px] leading-tight font-extrabold tracking-tight">{i.value}</b>
          {i.sub && <p className={`mt-0.5 text-[11.5px] font-bold ${i.dark ? "text-white/60" : "text-muted"}`}>{i.sub}</p>}
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Subscriptions                                                        */
/* ------------------------------------------------------------------ */

export function SubscriptionsView({ api }: { api: ConsoleApi }) {
  const s = useStats(api);
  const [cycle, setCycle] = useState<"all" | "monthly" | "yearly">("all");
  const rows = api.data.tenants
    .filter((t) => (cycle === "all" ? true : t.billingCycle === cycle))
    .sort((a, b) => monthlyValue(b.plan, b.billingCycle) - monthlyValue(a.plan, a.billingCycle));
  const lifetime = api.data.tenants.reduce((sum, t) => sum + t.totalPaid, 0);
  return (
    <>
      <Summary
        items={[
          { label: "Monthly recurring revenue", value: inr(s.mrr), sub: `${s.active} paying restaurants`, dark: true },
          { label: "Annual run rate", value: inr(s.arr), sub: `${s.yearlyShare}% pay yearly` },
          { label: "Average per restaurant", value: inr(s.avgPerShop), sub: "per month" },
          { label: "Collected all time", value: inr(lifetime), sub: `${api.data.payments.length} invoices` },
        ]}
      />
      <Card className="p-4 sm:p-5">
        <CardTitle title="Subscriptions" sub={`${rows.length} clients`}>
          <Chips
            value={cycle}
            onChange={setCycle}
            options={[
              { id: "all", label: "All" },
              { id: "monthly", label: "Monthly" },
              { id: "yearly", label: "Yearly" },
            ]}
          />
        </CardTitle>
        {rows.length === 0 ? (
          <Empty icon={<Receipt className="size-5" />} title="No subscriptions" />
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse">
              <thead>
                <tr className="border-b border-line text-left text-[11px] font-extrabold tracking-[0.3px] text-muted">
                  <th className="px-2.5 pb-2">Restaurant</th>
                  <th className="px-2.5 pb-2">Plan</th>
                  <th className="px-2.5 pb-2">Price</th>
                  <th className="px-2.5 pb-2">Worth / month</th>
                  <th className="px-2.5 pb-2">Status</th>
                  <th className="px-2.5 pb-2">Paid till</th>
                  <th className="px-2.5 pb-2">Last paid</th>
                  <th className="px-2.5 pb-2 text-right">Total paid</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((t) => {
                  const d = dueInfo(t, api.now);
                  return (
                    <tr key={t.id} onClick={() => api.openClient(t.id)} className="cursor-pointer border-b border-dashed border-line text-[12.5px] font-semibold last:border-0 hover:bg-surface/60">
                      <td className="px-2.5 py-2.5">
                        <span className="flex items-center gap-2.5">
                          <Avatar name={t.name} size={30} />
                          <b className="font-extrabold">{t.name}</b>
                        </span>
                      </td>
                      <td className="px-2.5 py-2.5">
                        <span className="flex items-center gap-1.5">
                          <i className="size-2.5 rounded-[3px]" style={{ background: PLAN_COLOR[t.plan] }} />
                          {PLANS[t.plan].name}
                        </span>
                      </td>
                      <td className="px-2.5 py-2.5">
                        {inr(periodPrice(t.plan, t.billingCycle))} / {t.billingCycle === "yearly" ? "yr" : "mo"}
                      </td>
                      <td className="px-2.5 py-2.5 font-extrabold">{t.status === "active" ? inr(monthlyValue(t.plan, t.billingCycle)) : <span className="text-muted">—</span>}</td>
                      <td className="px-2.5 py-2.5">{statusPill(t)}</td>
                      <td className="px-2.5 py-2.5">
                        <Pill cls={d.cls}>{d.label}</Pill>
                      </td>
                      <td className="px-2.5 py-2.5 text-muted">{fmtDate(t.lastPaidAt)}</td>
                      <td className="px-2.5 py-2.5 text-right font-extrabold">{inr(t.totalPaid)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Payments & invoices                                                  */
/* ------------------------------------------------------------------ */

export function PaymentsView({ api }: { api: ConsoleApi }) {
  const [range, setRange] = useState<"month" | "90" | "year" | "all">("all");
  const q = api.query.trim().toLowerCase();
  const rows = useMemo(() => {
    const now = new Date(api.now);
    const from =
      range === "month"
        ? new Date(now.getFullYear(), now.getMonth(), 1).getTime()
        : range === "90"
          ? api.now - 90 * 86_400_000
          : range === "year"
            ? new Date(now.getFullYear(), 0, 1).getTime()
            : 0;
    return api.data.payments.filter(
      (p) => new Date(p.paidAt).getTime() >= from && (!q || `${p.invoiceNo} ${p.tenantName} ${p.note} ${p.method}`.toLowerCase().includes(q)),
    );
  }, [api.data.payments, api.now, range, q]);
  const total = rows.reduce((s, p) => s + p.amount, 0);
  const byMethod = Object.entries(
    rows.reduce<Record<string, number>>((m, p) => ((m[p.method] = (m[p.method] ?? 0) + p.amount), m), {}),
  ).sort((a, b) => b[1] - a[1]);

  return (
    <>
      <Summary
        items={[
          { label: "Collected in view", value: inr(total), sub: `${rows.length} invoice${rows.length === 1 ? "" : "s"}`, dark: true },
          { label: "This month", value: inr(api.data.revenue.at(-1)?.collected ?? 0) },
          { label: "Average invoice", value: inr(rows.length ? total / rows.length : 0) },
          { label: "Top method", value: byMethod[0] ? METHOD_LABEL[byMethod[0][0] as AdminPayment["method"]] : "—", sub: byMethod[0] ? inr(byMethod[0][1]) : undefined },
        ]}
      />
      <Card className="p-4 sm:p-5">
        <CardTitle title="Invoices" sub={q ? `matching “${api.query}”` : undefined}>
          <Chips
            value={range}
            onChange={setRange}
            options={[
              { id: "month", label: "This month" },
              { id: "90", label: "90 days" },
              { id: "year", label: "This year" },
              { id: "all", label: "All" },
            ]}
          />
          <button type="button" onClick={() => api.openPayment()} disabled={!api.data.tenants.length} className="flex h-9 items-center gap-1.5 rounded-full bg-leaf-500 px-3.5 text-[12px] font-extrabold text-white hover:bg-leaf-600 disabled:opacity-40">
            <Receipt className="size-3.5" /> Record payment
          </button>
        </CardTitle>
        {rows.length === 0 ? (
          <Empty icon={<Receipt className="size-5" />} title="No payments here" text="When a restaurant pays its subscription, click Record payment — it makes an invoice and moves their paid-till date." />
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse">
              <thead>
                <tr className="border-b border-line text-left text-[11px] font-extrabold tracking-[0.3px] text-muted">
                  <th className="px-2.5 pb-2">Invoice</th>
                  <th className="px-2.5 pb-2">Restaurant</th>
                  <th className="px-2.5 pb-2">Plan</th>
                  <th className="px-2.5 pb-2">Period</th>
                  <th className="px-2.5 pb-2">Paid on</th>
                  <th className="px-2.5 pb-2">Method</th>
                  <th className="px-2.5 pb-2 text-right">Amount</th>
                  <th className="px-2.5 pb-2" />
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => {
                  const t = api.data.tenants.find((x) => x.id === p.tenantId);
                  return (
                    <tr key={p.id} className="border-b border-dashed border-line text-[12.5px] font-semibold last:border-0 hover:bg-surface/60">
                      <td className="px-2.5 py-2.5 font-mono text-[12px] font-bold">{p.invoiceNo}</td>
                      <td className="px-2.5 py-2.5">
                        {t ? (
                          <button type="button" onClick={() => api.openClient(t.id)} className="font-extrabold hover:underline">
                            {p.tenantName}
                          </button>
                        ) : (
                          <span className="font-extrabold text-muted">{p.tenantName} (removed)</span>
                        )}
                        {p.note && <small className="block text-[11px] text-muted">{p.note}</small>}
                      </td>
                      <td className="px-2.5 py-2.5">
                        {PLANS[p.plan]?.name ?? p.plan} · {p.billingCycle === "yearly" ? "yr" : "mo"}
                      </td>
                      <td className="px-2.5 py-2.5 text-muted">
                        {fmtDate(p.periodStart)} → {fmtDate(p.periodEnd)}
                      </td>
                      <td className="px-2.5 py-2.5">{fmtDate(p.paidAt)}</td>
                      <td className="px-2.5 py-2.5">{METHOD_LABEL[p.method] ?? p.method}</td>
                      <td className="px-2.5 py-2.5 text-right font-extrabold">{inr(p.amount)}</td>
                      <td className="px-2.5 py-2.5">
                        <div className="flex justify-end gap-1.5">
                          <button type="button" onClick={() => printInvoice(p, t)} title="Print invoice" className="grid size-[30px] place-items-center rounded-[10px] bg-surface hover:bg-line">
                            <Printer className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Delete payment"
                            onClick={() => confirm(`Delete ${p.invoiceNo} (${inr(p.amount)})? The paid-till date is not moved back — change it on the client if needed.`) && void api.removePayment(p.id)}
                            className="grid size-[30px] place-items-center rounded-[10px] bg-[#fdecea] text-nonveg hover:bg-[#fad8d4]"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

/** Opens a clean A4-style invoice in a new window and prints it. */
function printInvoice(p: AdminPayment, t?: AdminTenant) {
  const w = window.open("", "_blank", "width=820,height=900");
  if (!w) return;
  const plan = PLANS[p.plan]?.name ?? p.plan;
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(p.invoiceNo)}</title>
<style>
  body{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#141414;margin:0;padding:48px;}
  .top{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #7fa53a;padding-bottom:18px}
  h1{margin:0;font-size:26px} .muted{color:#8b8b8b;font-size:13px;font-weight:600}
  .tag{display:inline-block;background:#e6f1d8;color:#6a8d2d;font-weight:800;font-size:12px;border-radius:999px;padding:4px 12px;margin-top:6px}
  .grid{display:flex;gap:40px;margin:26px 0} .grid b{display:block;font-size:14px;margin-top:4px}
  table{width:100%;border-collapse:collapse;margin-top:10px} th{text-align:left;font-size:12px;color:#8b8b8b;border-bottom:1px solid #ececec;padding:8px 0}
  td{padding:12px 0;border-bottom:1px dashed #ececec;font-size:14px;font-weight:600} .r{text-align:right}
  .total{display:flex;justify-content:flex-end;gap:30px;margin-top:16px;font-size:18px;font-weight:800}
  .foot{margin-top:46px;font-size:12px;color:#8b8b8b;font-weight:600}
</style></head><body>
<div class="top"><div><h1>Invoice</h1><div class="muted">${esc(p.invoiceNo)}</div><span class="tag">PAID</span></div>
<div style="text-align:right"><b style="font-size:16px">Atriowings</b><div class="muted">Restaurant QR ordering</div></div></div>
<div class="grid"><div><span class="muted">Billed to</span><b>${esc(p.tenantName)}</b>${t?.ownerName ? `<div class="muted">${esc(t.ownerName)}</div>` : ""}${t?.ownerEmail ? `<div class="muted">${esc(t.ownerEmail)}</div>` : ""}</div>
<div><span class="muted">Paid on</span><b>${fmtDate(p.paidAt)}</b></div><div><span class="muted">Method</span><b>${esc(METHOD_LABEL[p.method] ?? p.method)}</b></div></div>
<table><thead><tr><th>Description</th><th>Period</th><th class="r">Amount</th></tr></thead>
<tbody><tr><td>${esc(plan)} plan — ${p.billingCycle === "yearly" ? "yearly" : "monthly"} subscription${p.note ? `<div class="muted">${esc(p.note)}</div>` : ""}</td>
<td>${fmtDate(p.periodStart)} – ${fmtDate(p.periodEnd)}</td><td class="r">${inr(p.amount)}</td></tr></tbody></table>
<div class="total"><span>Total paid</span><span>${inr(p.amount)}</span></div>
<p class="foot">Thank you for running your restaurant with us.</p>
<script>window.onload=()=>{window.print();}</script></body></html>`);
  w.document.close();
}

/* ------------------------------------------------------------------ */
/* Renewals                                                             */
/* ------------------------------------------------------------------ */

export function RenewalsView({ api }: { api: ConsoleApi }) {
  const all = api.data.tenants.map((t) => ({ t, d: dueInfo(t, api.now) })).filter(({ t }) => matches(t, api.query));
  const groups: { title: string; sub: string; rows: typeof all }[] = [
    { title: "Overdue", sub: "paid-till date has passed", rows: all.filter((x) => x.d.kind === "overdue" || x.d.kind === "none") },
    { title: "Due this week", sub: "renews in the next 7 days", rows: all.filter((x) => x.d.kind === "due") },
    { title: "Trials ending", sub: "ended or ending within 7 days", rows: all.filter((x) => x.d.kind === "trial-ended" || x.d.kind === "trial-ending") },
    { title: "Coming up", sub: "next 30 days", rows: all.filter((x) => (x.d.kind === "paid" || x.d.kind === "trial") && (x.d.days ?? 99) <= 30) },
  ];
  const dueTotal = [...groups[0].rows, ...groups[1].rows].reduce((s, x) => s + amountDue(x.t), 0);
  return (
    <>
      <Summary
        items={[
          { label: "To collect now", value: inr(dueTotal), sub: `${groups[0].rows.length + groups[1].rows.length} clients`, dark: true },
          { label: "Overdue", value: String(groups[0].rows.length), sub: inr(groups[0].rows.reduce((s, x) => s + amountDue(x.t), 0)) },
          { label: "Trials ending", value: String(groups[2].rows.length), sub: "convert them to paid" },
          { label: "Renewing in 30 days", value: String(groups[3].rows.length), sub: inr(groups[3].rows.reduce((s, x) => s + amountDue(x.t), 0)) },
        ]}
      />
      {groups.map((g) => (
        <Card key={g.title} className="p-4 sm:p-5">
          <CardTitle title={g.title} sub={`${g.rows.length} · ${g.sub}`} />
          {g.rows.length === 0 ? (
            <p className="mt-2 text-[12.5px] font-semibold text-muted">Nobody here. 👍</p>
          ) : (
            <div className="mt-3 grid gap-2">
              {g.rows
                .sort((a, b) => (a.d.days ?? -999) - (b.d.days ?? -999))
                .map(({ t, d }) => (
                  <RenewalRow key={t.id} api={api} t={t} d={d} />
                ))}
            </div>
          )}
        </Card>
      ))}
    </>
  );
}

function RenewalRow({ api, t, d }: { api: ConsoleApi; t: AdminTenant; d: DueInfo }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-surface px-3 py-2.5">
      <button type="button" onClick={() => api.openClient(t.id)} className="flex min-w-[200px] flex-1 items-center gap-2.5 text-left">
        <Avatar name={t.name} />
        <span className="min-w-0">
          <b className="block truncate text-[13px] font-extrabold">{t.name}</b>
          <small className="text-[11.5px] font-semibold text-muted">
            {PLANS[t.plan].name} {t.billingCycle} · {inr(amountDue(t))} · {t.planExpiresAt ? fmtDate(t.planExpiresAt) : "no date"}
          </small>
        </span>
      </button>
      <Pill cls={d.cls}>{d.label}</Pill>
      <div className="flex gap-1.5">
        {t.status === "trial" && (
          <button type="button" onClick={() => void api.patchClient(t.id, { extendTrialDays: 7 }, `${t.name}: trial +7 days`)} className="flex h-9 items-center gap-1 rounded-full bg-white px-3 text-[12px] font-extrabold hover:bg-line">
            <Sparkles className="size-3.5" /> +7 days
          </button>
        )}
        {t.ownerEmail ? (
          <a href={reminderMailto(t, api.now)} className="flex h-9 items-center gap-1 rounded-full bg-white px-3 text-[12px] font-extrabold hover:bg-line">
            <Mail className="size-3.5" /> Remind
          </a>
        ) : (
          <span className="flex h-9 items-center rounded-full px-2 text-[11.5px] font-bold text-muted">No email</span>
        )}
        <button type="button" onClick={() => api.openPayment(t.id)} className="flex h-9 items-center gap-1 rounded-full bg-leaf-500 px-3.5 text-[12px] font-extrabold text-white hover:bg-leaf-600">
          <Receipt className="size-3.5" /> Paid
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Plans & pricing                                                      */
/* ------------------------------------------------------------------ */

export function PlansView({ api }: { api: ConsoleApi }) {
  const ts = api.data.tenants;
  return (
    <>
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        {PLAN_LIST.map((p) => {
          const on = ts.filter((t) => t.plan === p.id);
          const paying = on.filter((t) => t.status === "active");
          const mrr = paying.reduce((s, t) => s + monthlyValue(t.plan, t.billingCycle), 0);
          const collected = api.data.payments.filter((x) => x.plan === p.id).reduce((s, x) => s + x.amount, 0);
          const dark = p.id === "pro";
          return (
            <div key={p.id} className={`flex flex-col rounded-3xl border p-5 shadow-soft ${dark ? "border-ink bg-ink text-white" : "border-white bg-white/95"}`}>
              <span className="flex items-center gap-2">
                <i className="size-3 rounded-[4px]" style={{ background: dark ? "#7fa53a" : PLAN_COLOR[p.id] }} />
                <b className="text-[17px] font-extrabold">{p.name}</b>
                <span className={`ml-auto rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${dark ? "bg-white/12" : "bg-surface"}`}>{on.length} shops</span>
              </span>
              <p className="mt-3 text-[28px] leading-none font-extrabold tracking-tight">
                {inr(p.monthlyPrice)}
                <small className={`text-[13px] font-bold ${dark ? "text-white/60" : "text-muted"}`}> /month</small>
              </p>
              <p className={`mt-1 text-[12px] font-bold ${dark ? "text-white/60" : "text-muted"}`}>
                or {inr(p.yearlyPrice)} /year · saves {inr(p.monthlyPrice * 12 - p.yearlyPrice)}
              </p>
              <p className={`mt-3 text-[12.5px] font-semibold ${dark ? "text-white/80" : "text-ink/80"}`}>{p.summary}</p>
              <div className={`mt-auto grid grid-cols-2 gap-2 pt-4 text-[11.5px] font-bold ${dark ? "text-white/60" : "text-muted"}`}>
                <div className={`rounded-2xl px-3 py-2 ${dark ? "bg-white/8" : "bg-surface"}`}>
                  Paying
                  <b className={`block text-[16px] font-extrabold ${dark ? "text-white" : "text-ink"}`}>{paying.length}</b>
                </div>
                <div className={`rounded-2xl px-3 py-2 ${dark ? "bg-white/8" : "bg-surface"}`}>
                  MRR
                  <b className={`block text-[16px] font-extrabold ${dark ? "text-white" : "text-ink"}`}>{inr(mrr)}</b>
                </div>
                <div className={`col-span-2 rounded-2xl px-3 py-2 ${dark ? "bg-white/8" : "bg-surface"}`}>
                  Collected all time
                  <b className={`block text-[16px] font-extrabold ${dark ? "text-white" : "text-ink"}`}>{inr(collected)}</b>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <Card className="p-4 sm:p-5">
        <CardTitle title="Who is on which plan" />
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          {PLAN_LIST.map((p) => {
            const on = ts.filter((t) => t.plan === p.id);
            return (
              <div key={p.id} className="rounded-2xl bg-surface p-3">
                <b className="text-[13px] font-extrabold">{p.name}</b>
                {on.length === 0 ? (
                  <p className="mt-1 text-[12px] font-semibold text-muted">No clients</p>
                ) : (
                  <div className="mt-2 flex flex-col gap-1.5">
                    {on.map((t) => (
                      <button key={t.id} type="button" onClick={() => api.openClient(t.id)} className="flex items-center gap-2 rounded-xl bg-white px-2 py-1.5 text-left text-[12px] font-bold hover:bg-line">
                        <Avatar name={t.name} size={24} />
                        <span className="min-w-0 flex-1 truncate">{t.name}</span>
                        {statusPill(t)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <p className="mt-3 flex items-center gap-1.5 text-[11.5px] font-semibold text-muted">
          <CalendarClock className="size-3.5" /> Prices are set in the app&apos;s plan list. Changing a client&apos;s plan takes effect from their next payment.
        </p>
      </Card>
    </>
  );
}
