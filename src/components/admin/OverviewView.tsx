"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, CalendarClock, ChevronRight, ExternalLink, IndianRupee, Mail, Receipt, Sparkles, Store } from "lucide-react";
import { monthlyValue, planById, planLimits, PLAN_LIST, type PlanId } from "@/lib/plans";
import {
  ago,
  amountDue,
  Avatar,
  Card,
  CardTitle,
  Chips,
  dueInfo,
  Empty,
  EVENT_STYLE,
  inr,
  inrShort,
  Pill,
  PILL,
  Segmented,
  type ConsoleApi,
} from "./kit";

export const PLAN_COLOR: Record<PlanId, string> = { starter: "#d3e8bb", growth: "#7fa53a", pro: "#141414", enterprise: "#9a9a96" };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const monthName = (key: string) => MONTHS[Number(key.slice(5, 7)) - 1] ?? key;

export function useStats(api: ConsoleApi) {
  const { data, usage, now } = api;
  return useMemo(() => {
    const ts = data.tenants;
    const active = ts.filter((t) => t.status === "active");
    const trial = ts.filter((t) => t.status === "trial");
    const mrr = active.reduce((s, t) => s + monthlyValue(t.plan, t.billingCycle), 0);
    const monthStart = new Date(now);
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);
    const newThisMonth = ts.filter((t) => new Date(t.createdAt).getTime() >= monthStart.getTime()).length;
    const trialEnding = trial.filter((t) => {
      const d = dueInfo(t, now);
      return d.kind === "trial-ending" || d.kind === "trial-ended";
    }).length;
    const overdue = active.filter((t) => dueInfo(t, now).kind === "overdue");
    const u = usage ? Object.values(usage.usage) : [];
    const ordersToday = u.reduce((s, x) => s + x.ordersToday, 0);
    const salesToday = u.reduce((s, x) => s + x.salesToday, 0);
    const yearly = active.filter((t) => t.billingCycle === "yearly").length;
    return {
      mrr,
      arr: mrr * 12,
      active: active.length,
      trial: trial.length,
      suspended: ts.filter((t) => t.status === "suspended").length,
      newThisMonth,
      trialEnding,
      overdueCount: overdue.length,
      overdueAmount: overdue.reduce((s, t) => s + amountDue(t), 0),
      ordersToday,
      salesToday,
      yearlyShare: active.length ? Math.round((yearly / active.length) * 100) : 0,
      avgPerShop: active.length ? Math.round(mrr / active.length) : 0,
      collectedThisMonth: data.revenue.at(-1)?.collected ?? 0,
    };
  }, [data, usage, now]);
}

export function OverviewView({ api }: { api: ConsoleApi }) {
  const s = useStats(api);
  return (
    <>
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-[1.25fr_1fr_1fr_1fr_1fr]">
        <Kpi dark icon={<IndianRupee className="size-[18px]" />} label="Monthly recurring revenue" value={inr(s.mrr)} sub={<>ARR {inrShort(s.arr)} · {inr(s.collectedThisMonth)} collected this month</>} />
        <Kpi
          icon={<Store className="size-[18px]" />}
          label="Active restaurants"
          value={String(s.active)}
          sub={s.newThisMonth > 0 ? <><span className="rounded-full bg-leaf-100 px-2 py-0.5 font-extrabold text-leaf-600">+{s.newThisMonth}</span> joined this month</> : "No new sign-ups this month"}
          onClick={() => api.go("clients")}
        />
        <Kpi
          icon={<Sparkles className="size-[18px]" />}
          label="On free trial"
          value={String(s.trial)}
          sub={s.trialEnding > 0 ? <><span className="rounded-full bg-[#fcf3dd] px-2 py-0.5 font-extrabold text-[#b7791f]">{s.trialEnding}</span> ending this week</> : "None ending this week"}
          onClick={() => api.go("renewals")}
        />
        <Kpi
          icon={<AlertTriangle className="size-[18px]" />}
          label="Payments overdue"
          value={inr(s.overdueAmount)}
          sub={s.overdueCount > 0 ? <><span className="rounded-full bg-[#fdecea] px-2 py-0.5 font-extrabold text-nonveg">{s.overdueCount}</span> client{s.overdueCount === 1 ? "" : "s"} behind</> : "Everyone is paid up"}
          onClick={() => api.go("renewals")}
        />
        <Kpi
          icon={<Receipt className="size-[18px]" />}
          label="Collected this month"
          value={inr(s.collectedThisMonth)}
          sub={<>{s.yearlyShare}% on yearly · {api.data.payments.length} invoices total</>}
          onClick={() => api.go("payments")}
        />
      </div>

      <div className="grid grid-cols-1 gap-3.5 xl:grid-cols-[1.7fr_0.9fr_1.05fr]">
        <RevenueCard api={api} />
        <PlanMixCard api={api} yearlyShare={s.yearlyShare} avg={s.avgPerShop} />
        <RenewalsCard api={api} />
      </div>

      <div className="grid grid-cols-1 gap-3.5 xl:grid-cols-[2.25fr_1fr]">
        <RestaurantsCard api={api} />
        <ActivityCard api={api} />
      </div>
    </>
  );
}

function Kpi({ icon, label, value, sub, dark, onClick }: { icon: React.ReactNode; label: string; value: string; sub: React.ReactNode; dark?: boolean; onClick?: () => void }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={`flex flex-col gap-2.5 rounded-3xl border p-4 text-left shadow-soft transition ${
        dark ? "border-ink bg-ink text-white" : "border-white bg-white/95 hover:-translate-y-0.5"
      }`}
    >
      <span className={`flex items-center gap-2.5 text-[12.5px] font-bold ${dark ? "text-white/60" : "text-muted"}`}>
        <span className={`grid size-9 place-items-center rounded-xl ${dark ? "bg-leaf-500 text-white" : "bg-surface text-ink"}`}>{icon}</span>
        {label}
      </span>
      <b className="text-[27px] leading-none font-extrabold tracking-tight">{value}</b>
      <span className={`flex flex-wrap items-center gap-1.5 text-[11.5px] font-bold ${dark ? "text-white/60" : "text-muted"}`}>{sub}</span>
    </Tag>
  );
}

function RevenueCard({ api }: { api: ConsoleApi }) {
  const [range, setRange] = useState<"3" | "6" | "12">("12");
  const rows = api.data.revenue.slice(-Number(range));
  const total = rows.reduce((s, r) => s + r.collected, 0);
  const max = Math.max(1, ...rows.map((r) => r.collected));
  const step = niceStep(max);
  const top = Math.max(step, Math.ceil(max / step) * step);
  const W = 640;
  const H = 210;
  const padL = 44;
  const padB = 24;
  const bw = (W - padL) / rows.length;
  const y = (v: number) => (H - padB) * (1 - v / top) + 6;
  const newClients = rows.reduce((s, r) => s + r.newClients, 0);
  const churned = rows.reduce((s, r) => s + r.churned, 0);

  return (
    <Card className="flex flex-col p-4 sm:p-5">
      <CardTitle title="Revenue" sub={`${inr(total)} collected in ${range} months`}>
        <Segmented value={range} onChange={setRange} options={[{ id: "3", label: "3M" }, { id: "6", label: "6M" }, { id: "12", label: "12M" }]} />
      </CardTitle>
      <svg viewBox={`0 0 ${W} ${H + 8}`} className="mt-3 h-[230px] w-full" preserveAspectRatio="none" role="img" aria-label="Subscription money collected per month">
        {[0, 1, 2, 3].map((i) => {
          const v = (top / 3) * i;
          return (
            <g key={i}>
              <line x1={padL} x2={W} y1={y(v)} y2={y(v)} stroke="#ecece8" strokeDasharray={i ? "4 4" : undefined} />
              <text x={padL - 8} y={y(v) + 4} textAnchor="end" fontSize="10.5" fontWeight="700" fill="#8b8b8b">
                {inrShort(v)}
              </text>
            </g>
          );
        })}
        {rows.map((r, i) => {
          const x = padL + i * bw + bw * 0.2;
          const w = bw * 0.6;
          const isNow = i === rows.length - 1;
          const h = Math.max(r.collected > 0 ? 3 : 0, y(0) - y(r.collected));
          return (
            <g key={r.month}>
              <title>{`${monthName(r.month)} ${r.month.slice(0, 4)}: ${inr(r.collected)} · ${r.newClients} new · ${r.churned} left`}</title>
              <rect x={x} y={y(0) - h} width={w} height={h} rx={Math.min(7, w / 2)} fill={isNow ? "#7fa53a" : "#d3e8bb"} />
              {r.newClients > 0 && <circle cx={x + w / 2} cy={y(0) - h - 9} r={3.5} fill="#141414" />}
              <text x={x + w / 2} y={H + 4} textAnchor="middle" fontSize="10.5" fontWeight={isNow ? 800 : 700} fill={isNow ? "#141414" : "#8b8b8b"}>
                {monthName(r.month)}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="mt-1 flex flex-wrap gap-4 text-[11.5px] font-bold text-muted">
        <span className="flex items-center gap-1.5">
          <i className="size-2.5 rounded-[3px] bg-leaf-200" /> Collected
        </span>
        <span className="flex items-center gap-1.5">
          <i className="size-2.5 rounded-full bg-ink" /> Month with new clients ({newClients})
        </span>
        <span className="ml-auto">{churned > 0 ? `${churned} left or suspended` : "No clients lost"}</span>
      </div>
    </Card>
  );
}

function niceStep(max: number) {
  const raw = max / 3;
  const p = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= raw) return m * p;
  return 10 * p;
}

function PlanMixCard({ api, yearlyShare, avg }: { api: ConsoleApi; yearlyShare: number; avg: number }) {
  const live = api.data.tenants.filter((t) => t.status !== "suspended");
  const counts = PLAN_LIST.map((p) => ({ p, n: live.filter((t) => t.plan === p.id).length }));
  const total = live.length;
  const R = 46;
  const C = 2 * Math.PI * R;
  let off = 0;
  return (
    <Card className="flex flex-col p-4 sm:p-5">
      <CardTitle title="Plan mix" sub={`${total} live`}>
        <button type="button" onClick={() => api.go("plans")} className="grid size-8 place-items-center rounded-full bg-surface hover:bg-line" aria-label="Open plans">
          <ChevronRight className="size-4" />
        </button>
      </CardTitle>
      <div className="mt-4 flex items-center gap-4">
        <svg viewBox="0 0 120 120" className="size-[128px] shrink-0 -rotate-90" role="img" aria-label="Clients per plan">
          <circle cx="60" cy="60" r={R} fill="none" stroke="#f6f6f3" strokeWidth="18" />
          {total > 0 &&
            counts.map(({ p, n }) => {
              const len = (n / total) * C;
              const el = n ? (
                <circle key={p.id} cx="60" cy="60" r={R} fill="none" stroke={PLAN_COLOR[p.id]} strokeWidth="18" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-off} />
              ) : null;
              off += len;
              return el;
            })}
          <text x="60" y="58" textAnchor="middle" fontSize="22" fontWeight="800" fill="#141414" transform="rotate(90 60 60)">
            {total}
          </text>
          <text x="60" y="74" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#8b8b8b" transform="rotate(90 60 60)">
            shops
          </text>
        </svg>
        <div className="flex flex-1 flex-col gap-2.5">
          {counts.map(({ p, n }) => (
            <div key={p.id} className="flex items-center gap-2 text-[12px] font-bold">
              <i className="size-2.5 shrink-0 rounded-[3px]" style={{ background: PLAN_COLOR[p.id] }} />
              <span>{p.name}</span>
              <span className="ml-auto text-muted">{n}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="mt-auto grid grid-cols-2 gap-2 pt-4">
        <div className="rounded-2xl bg-surface px-3 py-2.5">
          <p className="text-[11px] font-bold text-muted">Pay yearly</p>
          <b className="text-[17px] font-extrabold">{yearlyShare}%</b>
        </div>
        <div className="rounded-2xl bg-surface px-3 py-2.5">
          <p className="text-[11px] font-bold text-muted">Avg / shop / mo</p>
          <b className="text-[17px] font-extrabold">{inr(avg)}</b>
        </div>
      </div>
    </Card>
  );
}

export function RenewalsCard({ api }: { api: ConsoleApi }) {
  const rows = api.data.tenants
    .map((t) => ({ t, d: dueInfo(t, api.now) }))
    .filter((x) => x.d.attention || (x.d.days !== null && x.d.days <= 14 && x.d.kind !== "suspended"))
    .sort((a, b) => (a.d.days ?? -999) - (b.d.days ?? -999));
  const emails = rows.filter((r) => r.d.attention && r.t.ownerEmail).map((r) => r.t.ownerEmail);
  return (
    <Card className="flex flex-col p-4 sm:p-5">
      <CardTitle title="Renewals & dues" sub="next 14 days" />
      <div className="mt-3 flex flex-1 flex-col gap-2">
        {rows.length === 0 ? (
          <Empty icon={<CalendarClock className="size-5" />} title="Nothing due" text="No bills or trials end in the next two weeks." />
        ) : (
          rows.slice(0, 5).map(({ t, d }) => (
            <button key={t.id} type="button" onClick={() => api.openClient(t.id)} className="flex items-center gap-2.5 rounded-2xl bg-surface px-2.5 py-2 text-left hover:bg-line">
              <Avatar name={t.name} />
              <span className="min-w-0 flex-1">
                <b className="block truncate text-[12.5px] font-extrabold">{t.name}</b>
                <small className="text-[11px] font-semibold text-muted">
                  {planById(t.plan, api.data.plans).name} · {inr(amountDue(t))}
                </small>
              </span>
              <Pill cls={d.cls}>{d.label}</Pill>
            </button>
          ))
        )}
      </div>
      <div className="mt-3 flex gap-2">
        <a
          href={emails.length ? `mailto:?bcc=${encodeURIComponent(emails.join(","))}&subject=${encodeURIComponent("Your restaurant subscription")}` : undefined}
          aria-disabled={!emails.length}
          className={`flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full text-[12px] font-extrabold ${emails.length ? "bg-ink text-white hover:bg-ink-soft" : "pointer-events-none bg-surface text-muted"}`}
        >
          <Mail className="size-3.5" /> Send reminders
        </a>
        <button type="button" onClick={() => api.go("renewals")} className="flex h-9 items-center gap-1 rounded-full bg-surface px-3.5 text-[12px] font-extrabold hover:bg-line">
          View all <ArrowRight className="size-3.5" />
        </button>
      </div>
    </Card>
  );
}

function RestaurantsCard({ api }: { api: ConsoleApi }) {
  const [f, setF] = useState<"all" | "active" | "trial" | "attention">("all");
  const rows = api.data.tenants
    .map((t) => ({ t, d: dueInfo(t, api.now), u: api.usage?.usage[t.id] }))
    .filter(({ t, d }) => (f === "all" ? true : f === "attention" ? d.attention : t.status === f))
    .sort((a, b) => (b.u?.ordersToday ?? 0) - (a.u?.ordersToday ?? 0) || a.t.name.localeCompare(b.t.name));
  return (
    <Card className="min-w-0 p-4 sm:p-5">
      <CardTitle title="Restaurants" sub={`${api.data.tenants.length} total`}>
        <Chips
          value={f}
          onChange={setF}
          options={[
            { id: "all", label: "All" },
            { id: "active", label: "Active" },
            { id: "trial", label: "Trial" },
            { id: "attention", label: "Needs attention" },
          ]}
        />
      </CardTitle>
      {rows.length === 0 ? (
        <Empty icon={<Store className="size-5" />} title="No restaurants here" text="Clients appear when they sign up from the promo page or when you add one." />
      ) : (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse">
            <thead>
              <tr className="border-b border-line text-left text-[11px] font-extrabold tracking-[0.3px] text-muted">
                <th className="px-2.5 pb-2">Restaurant</th>
                <th className="px-2.5 pb-2">Plan</th>
                <th className="px-2.5 pb-2">Status</th>
                <th className="px-2.5 pb-2">Next bill</th>
                <th className="px-2.5 pb-2">Tables created</th>
                <th className="px-2.5 pb-2">Total paid</th>
                <th className="px-2.5 pb-2" />
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 8).map(({ t, d, u }) => {
                const maxTables = planLimits(t.plan).maxTables;
                return (
                <tr key={t.id} className="border-b border-dashed border-line text-[12.5px] font-semibold last:border-0 hover:bg-surface/60">
                  <td className="px-2.5 py-2">
                    <button type="button" onClick={() => api.openClient(t.id)} className="flex items-center gap-2.5 text-left">
                      <Avatar name={t.name} />
                      <span>
                        <b className="block text-[13px] font-extrabold">{t.name}</b>
                        <small className="font-mono text-[11px] text-muted">/r/{t.slug}</small>
                      </span>
                    </button>
                  </td>
                  <td className="px-2.5 py-2">
                    <Pill cls={t.plan === "pro" ? PILL.black : t.plan === "growth" ? PILL.green : PILL.grey}>
                      {planById(t.plan, api.data.plans).name} · {t.billingCycle === "yearly" ? "yr" : "mo"}
                    </Pill>
                  </td>
                  <td className="px-2.5 py-2">
                    <Pill cls={t.status === "active" ? PILL.green : t.status === "trial" ? PILL.blue : PILL.red}>{t.status === "active" ? "Active" : t.status === "trial" ? "Trial" : "Suspended"}</Pill>
                  </td>
                  <td className="px-2.5 py-2">
                    <Pill cls={d.cls}>{d.label}</Pill>
                  </td>
                  <td className="px-2.5 py-2">
                    {u ? (
                      u.ok ? (
                        <span className="font-extrabold">
                          {u.tables} {maxTables ? <span className="font-semibold text-muted">/ {maxTables}</span> : <span className="font-semibold text-muted">· unlimited</span>}
                        </span>
                      ) : (
                        <span className="text-[11.5px] font-bold text-muted" title={u.error}>
                          {u.error?.startsWith("Suspended") ? "—" : "DB unreachable"}
                        </span>
                      )
                    ) : (
                      <span className="text-muted">…</span>
                    )}
                  </td>
                  <td className="px-2.5 py-2 font-extrabold">
                    {inr(t.totalPaid)}
                    {t.autopay && <span className="ml-1.5 rounded-full bg-leaf-100 px-2 py-0.5 text-[10px] font-extrabold text-leaf-600">Autopay</span>}
                  </td>
                  <td className="px-2.5 py-2">
                    <div className="flex justify-end gap-1.5">
                      <a href={`/r/${t.slug}/counter`} target="_blank" rel="noreferrer" title="Open counter" className="grid size-[30px] place-items-center rounded-[10px] bg-surface hover:bg-leaf-50">
                        <ExternalLink className="size-3.5" />
                      </a>
                      <button type="button" onClick={() => api.openClient(t.id)} title="Manage" className="grid size-[30px] place-items-center rounded-[10px] bg-surface hover:bg-line">
                        <ChevronRight className="size-4" />
                      </button>
                    </div>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length > 8 && (
            <button type="button" onClick={() => api.go("clients")} className="mt-2 flex items-center gap-1 text-[12px] font-extrabold text-leaf-600 hover:underline">
              See all {rows.length} restaurants <ArrowRight className="size-3.5" />
            </button>
          )}
        </div>
      )}
    </Card>
  );
}

function ActivityCard({ api }: { api: ConsoleApi }) {
  const events = api.data.events.slice(0, 7);
  return (
    <Card className="flex flex-col p-4 sm:p-5">
      <CardTitle title="Activity">
        <button type="button" onClick={() => api.go("activity")} className="text-[12px] font-extrabold text-leaf-600 hover:underline">
          View all
        </button>
      </CardTitle>
      {events.length === 0 ? (
        <Empty icon={<Sparkles className="size-5" />} title="No activity yet" text="Sign-ups, payments and plan changes will show here." />
      ) : (
        <div className="mt-2 flex flex-col">
          {events.map((e) => (
            <EventRow key={e.id} api={api} e={e} />
          ))}
        </div>
      )}
    </Card>
  );
}

export function EventRow({ api, e }: { api: ConsoleApi; e: ConsoleApi["data"]["events"][number] }) {
  const st = EVENT_STYLE[e.kind] ?? EVENT_STYLE.edit;
  const known = e.tenantId && api.data.tenants.some((t) => t.id === e.tenantId);
  return (
    <div className="flex gap-2.5 border-b border-dashed border-line px-1 py-2 last:border-0">
      <span className={`mt-0.5 h-fit shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${st.cls}`}>{st.label}</span>
      <p className="min-w-0 flex-1 text-[12px] leading-snug font-semibold">
        {e.tenantName &&
          (known ? (
            <button type="button" onClick={() => api.openClient(e.tenantId!)} className="font-extrabold hover:underline">
              {e.tenantName}
            </button>
          ) : (
            <b className="font-extrabold">{e.tenantName}</b>
          ))}{" "}
        {e.message}
        <small className="block text-[11px] font-semibold text-muted">{ago(e.at, api.now)}</small>
      </p>
    </div>
  );
}

