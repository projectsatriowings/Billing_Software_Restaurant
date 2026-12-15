"use client";

import { useMemo, useState } from "react";
import {
  ArrowLeft,
  Ban,
  Check,
  ChefHat,
  ChevronRight,
  Copy,
  CreditCard,
  Database,
  ExternalLink,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Play,
  Plus,
  Receipt,
  Save,
  Sparkles,
  Store,
  Trash2,
} from "lucide-react";
import type { AdminOverview, AdminTenant } from "@/lib/admin-types";
import { monthlyValue, planById, planLimits, PLAN_LIST, type BillingCycle } from "@/lib/plans";
import { METHOD_LABEL } from "./Dialogs";
import {
  Avatar,
  Card,
  CardTitle,
  Chips,
  dueInfo,
  Empty,
  field,
  Field,
  fmtDate,
  inr,
  localDay,
  matches,
  Modal,
  Pill,
  PILL,
  reminderMailto,
  type ConsoleApi,
} from "./kit";
import { EventRow } from "./OverviewView";

type Filter = "all" | "active" | "trial" | "suspended" | "attention";
type Sort = "name" | "newest" | "due" | "orders" | "value";

export const statusPill = (t: AdminTenant) =>
  t.status === "active" ? <Pill cls={PILL.green}>Active</Pill> : t.status === "trial" ? <Pill cls={PILL.blue}>Trial</Pill> : <Pill cls={PILL.red}>Suspended</Pill>;

export function ClientsView({ api }: { api: ConsoleApi }) {
  const [f, setF] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("name");
  const ts = api.data.tenants;
  const counts: Record<Filter, number> = {
    all: ts.length,
    active: ts.filter((t) => t.status === "active").length,
    trial: ts.filter((t) => t.status === "trial").length,
    suspended: ts.filter((t) => t.status === "suspended").length,
    attention: ts.filter((t) => dueInfo(t, api.now).attention).length,
  };
  const rows = useMemo(() => {
    const list = ts
      .filter((t) => matches(t, api.query))
      .filter((t) => (f === "all" ? true : f === "attention" ? dueInfo(t, api.now).attention : t.status === f));
    const exp = (t: AdminTenant) => (t.planExpiresAt ? new Date(t.planExpiresAt).getTime() : Infinity);
    return [...list].sort((a, b) =>
      sort === "newest"
        ? b.createdAt.localeCompare(a.createdAt)
        : sort === "due"
          ? exp(a) - exp(b)
          : sort === "orders"
            ? (api.usage?.usage[b.id]?.ordersToday ?? 0) - (api.usage?.usage[a.id]?.ordersToday ?? 0)
            : sort === "value"
              ? monthlyValue(b.plan, b.billingCycle) - monthlyValue(a.plan, a.billingCycle)
              : a.name.localeCompare(b.name),
    );
  }, [ts, api.query, api.now, api.usage, f, sort]);

  return (
    <Card className="p-4 sm:p-5">
      <CardTitle title="All clients" sub={api.query ? `${rows.length} match “${api.query}”` : `${ts.length} restaurants`}>
        <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="h-9 rounded-full bg-surface px-3 text-[12px] font-bold outline-none" aria-label="Sort">
          <option value="name">Sort: Name</option>
          <option value="newest">Sort: Newest</option>
          <option value="due">Sort: Next bill</option>
          <option value="orders">Sort: Orders today</option>
          <option value="value">Sort: Plan value</option>
        </select>
        <button type="button" onClick={api.openAdd} className="flex h-9 items-center gap-1.5 rounded-full bg-leaf-500 px-3.5 text-[12px] font-extrabold text-white hover:bg-leaf-600">
          <Plus className="size-3.5" /> Add
        </button>
      </CardTitle>
      <div className="mt-3">
        <Chips
          value={f}
          onChange={setF}
          options={[
            { id: "all", label: `All ${counts.all}` },
            { id: "active", label: `Active ${counts.active}` },
            { id: "trial", label: `Trial ${counts.trial}` },
            { id: "suspended", label: `Suspended ${counts.suspended}` },
            { id: "attention", label: `Needs attention ${counts.attention}` },
          ]}
        />
      </div>

      {rows.length === 0 ? (
        <Empty
          icon={<Store className="size-5" />}
          title={ts.length ? "No clients match" : "No clients yet"}
          text={ts.length ? "Try another search or filter." : "Restaurants appear here when they sign up from the promo page, or click Add client."}
        />
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[880px] border-collapse">
            <thead>
              <tr className="border-b border-line text-left text-[11px] font-extrabold tracking-[0.3px] text-muted">
                <th className="px-2.5 pb-2">Restaurant</th>
                <th className="px-2.5 pb-2">Owner</th>
                <th className="px-2.5 pb-2">Plan</th>
                <th className="px-2.5 pb-2">Status</th>
                <th className="px-2.5 pb-2">Billing</th>
                <th className="px-2.5 pb-2">Tables created</th>
                <th className="px-2.5 pb-2">Paid so far</th>
                <th className="px-2.5 pb-2">Joined</th>
                <th className="px-2.5 pb-2" />
              </tr>
            </thead>
            <tbody>
              {rows.map((t) => {
                const d = dueInfo(t, api.now);
                const u = api.usage?.usage[t.id];
                const plans = api.data.plans?.length ? api.data.plans : PLAN_LIST;
                const p = planById(t.plan, plans);
                const price = t.billingCycle === "yearly" ? p.yearlyPrice : p.monthlyPrice;
                const maxTables = planLimits(t.plan).maxTables;
                return (
                  <tr key={t.id} onClick={() => api.openClient(t.id)} className="cursor-pointer border-b border-dashed border-line text-[12.5px] font-semibold last:border-0 hover:bg-surface/60">
                    <td className="px-2.5 py-2.5">
                      <span className="flex items-center gap-2.5">
                        <Avatar name={t.name} />
                        <span>
                          <b className="block text-[13px] font-extrabold">{t.name}</b>
                          <small className="font-mono text-[11px] text-muted">/r/{t.slug}</small>
                        </span>
                      </span>
                    </td>
                    <td className="px-2.5 py-2.5">
                      <span className="block">{t.ownerName || <span className="text-muted">—</span>}</span>
                      <small className="text-[11px] text-muted">{t.ownerEmail}</small>
                    </td>
                    <td className="px-2.5 py-2.5">
                      <b className="font-extrabold">{p.name}</b>
                      <small className="block text-[11px] text-muted">
                        {inr(price)}/{t.billingCycle === "yearly" ? "yr" : "mo"}
                      </small>
                    </td>
                    <td className="px-2.5 py-2.5">{statusPill(t)}</td>
                    <td className="px-2.5 py-2.5">
                      <Pill cls={d.cls}>{d.label}</Pill>
                    </td>
                    <td className="px-2.5 py-2.5">
                      {u?.ok ? (
                        <span className="font-extrabold">
                          {u.tables} {maxTables ? <span className="font-semibold text-muted">/ {maxTables}</span> : <span className="font-semibold text-muted">· unlimited</span>}
                        </span>
                      ) : (
                        <span className="text-muted">{u ? "—" : "…"}</span>
                      )}
                    </td>
                    <td className="px-2.5 py-2.5 font-extrabold">
                      {inr(t.totalPaid)}
                      {t.autopay && <span className="ml-1.5 rounded-full bg-leaf-100 px-2 py-0.5 text-[10px] font-extrabold text-leaf-600">Autopay</span>}
                    </td>
                    <td className="px-2.5 py-2.5 text-muted">{fmtDate(t.createdAt)}</td>
                    <td className="px-2.5 py-2.5 text-right">
                      <ChevronRight className="ml-auto size-4 text-muted" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Client detail page (full separate view when clicking a client)       */
/* ------------------------------------------------------------------ */

export function ClientDetailView({ api, t, onBack, onDeleted }: { api: ConsoleApi; t: AdminTenant; onBack: () => void; onDeleted: (next: AdminOverview) => void }) {
  const d = dueInfo(t, api.now);
  const u = api.usage?.usage[t.id];
  const plans = api.data.plans?.length ? api.data.plans : PLAN_LIST;
  const activePlan = planById(t.plan, plans);
  const limits = planLimits(t.plan);
  const payments = api.data.payments.filter((p) => p.tenantId === t.id);
  const events = api.data.events.filter((e) => e.tenantId === t.id).slice(0, 12);
  const [busy, setBusy] = useState<string | null>(null);
  const [draftPlan, setDraftPlan] = useState(t.plan);
  const [draftCycle, setDraftCycle] = useState<BillingCycle>(t.billingCycle);
  const [openMenu, setOpenMenu] = useState<"plan" | "cycle" | null>(null);
  const [manageOpen, setManageOpen] = useState(false);
  const [historyPage, setHistoryPage] = useState(1);
  const [invoicePage, setInvoicePage] = useState(1);
  const [startDate, setStartDate] = useState(() => localDay(Date.now()));
  const [endDate, setEndDate] = useState(localDay(t.planExpiresAt));
  const [schedPlan, setSchedPlan] = useState("");
  const [schedDate, setSchedDate] = useState(localDay(t.planExpiresAt));
  const [deleting, setDeleting] = useState(false);
  const [name, setName] = useState(t.name);
  const [ownerName, setOwnerName] = useState(t.ownerName);
  const [ownerEmail, setOwnerEmail] = useState(t.ownerEmail);
  const [staffPin, setStaffPin] = useState(t.staffPin);
  const [notes, setNotes] = useState(t.notes);
  const [newPassword, setNewPassword] = useState("");
  const [paidTill, setPaidTill] = useState(localDay(t.planExpiresAt));
  const [seenExp, setSeenExp] = useState(t.planExpiresAt);
  if (seenExp !== t.planExpiresAt) {
    setSeenExp(t.planExpiresAt);
    setPaidTill(localDay(t.planExpiresAt));
  }
  const dirty = name !== t.name || ownerName !== t.ownerName || ownerEmail !== t.ownerEmail || staffPin !== t.staffPin || notes !== t.notes;

  const run = async (key: string, patch: Record<string, unknown>, msg: string) => {
    setBusy(key);
    await api.patchClient(t.id, patch, msg);
    setBusy(null);
  };

  const copy = (text: string, what: string) => {
    void navigator.clipboard?.writeText(text).then(
      () => api.notify(`${what} copied`),
      () => api.notify("Couldn't copy"),
    );
  };

  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const tablePct = limits.maxTables && u?.ok ? Math.min(100, Math.round((u.tables / limits.maxTables) * 100)) : 0;
  const featureRows = [
    { label: "QR Menu, Orders & Kitchen", on: limits.features.menuAndKitchen, req: "Starter+" },
    { label: "Counter POS & Takeaway", on: limits.features.counterAndPos && limits.features.takeaway, req: "Growth+" },
    { label: "Table Games (XO & Four)", on: limits.features.tableGames, req: "Growth+" },
    { label: "Sales Reports & Analytics", on: limits.features.reports, req: "Pro+" },
  ];

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center gap-3 p-4 sm:p-5">
        <button type="button" onClick={onBack} className="flex h-10 items-center gap-1.5 rounded-full bg-surface px-4 text-[13px] font-extrabold hover:bg-line">
          <ArrowLeft className="size-4" /> Back to clients
        </button>
        <Avatar name={t.name} size={46} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-[20px] font-extrabold tracking-tight">{t.name}</h2>
            <button type="button" onClick={() => copy(`${origin}/r/${t.slug}`, "Link")} className="flex items-center gap-1 rounded-full bg-surface px-2.5 py-0.5 font-mono text-[11.5px] font-bold hover:bg-line">
              /r/{t.slug} <Copy className="size-3" />
            </button>
            {statusPill(t)}
            <Pill cls={d.cls}>{d.label}</Pill>
            {t.autopay && <Pill cls={PILL.green}>Autopay active</Pill>}
          </div>
          <p className="mt-0.5 text-[12px] font-semibold text-muted">
            Owner: {t.ownerName || "—"} {t.ownerEmail ? `· ${t.ownerEmail}` : ""} · Joined {fmtDate(t.createdAt)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {[
            { href: `/r/${t.slug}/counter`, label: "Counter", icon: <CreditCard className="size-4" /> },
            { href: `/r/${t.slug}/kitchen`, label: "Kitchen", icon: <ChefHat className="size-4" /> },
            { href: `/r/${t.slug}/table/1`, label: "Menu · T1", icon: <Store className="size-4" /> },
          ].map((l) => (
            <a key={l.href} href={l.href} target="_blank" rel="noreferrer" className="flex h-10 items-center gap-1.5 rounded-full bg-surface px-3.5 text-[12.5px] font-extrabold hover:bg-leaf-50">
              {l.icon} {l.label} <ExternalLink className="size-3 text-muted" />
            </a>
          ))}
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card className="p-5">
          <CardTitle title="Plan limits & feature access" sub={`${activePlan.name} plan`}>
            <button type="button" onClick={api.refreshUsage} className="text-[12px] font-extrabold text-leaf-600 hover:underline">
              {api.usageLoading ? "Checking…" : "Refresh DB"}
            </button>
          </CardTitle>

          <div className="mt-4 rounded-2xl bg-surface p-4">
            <div className="flex items-center justify-between text-[13px] font-extrabold">
              <span>Tables created</span>
              <span>
                {u?.ok ? (
                  <>
                    {u.tables} {limits.maxTables ? <span className="text-muted">/ {limits.maxTables} allowed</span> : <span className="text-leaf-600">· Unlimited</span>}
                  </>
                ) : (
                  <span className="text-muted">{u ? u.error : "Checking…"}</span>
                )}
              </span>
            </div>
            {limits.maxTables && u?.ok && (
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-white">
                <div
                  className={`h-full rounded-full transition-all ${tablePct >= 100 ? "bg-nonveg" : tablePct >= 80 ? "bg-[#e0a43a]" : "bg-leaf-500"}`}
                  style={{ width: `${tablePct}%` }}
                />
              </div>
            )}
            <p className="mt-2 flex items-center gap-1.5 text-[11.5px] font-semibold text-muted">
              <Database className="size-3.5" /> {t.neonDbName ?? "Shared default database"}
              {u?.latencyMs != null && ` · ${u.latencyMs} ms`}
            </p>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {featureRows.map((f) => (
              <div key={f.label} className={`flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-[12.5px] font-bold ${f.on ? "bg-leaf-50 text-ink" : "bg-surface text-muted"}`}>
                <span className={`grid size-7 shrink-0 place-items-center rounded-xl ${f.on ? "bg-leaf-500 text-white" : "bg-white text-muted"}`}>
                  {f.on ? <Check className="size-4" strokeWidth={3} /> : <Lock className="size-3.5" />}
                </span>
                <span className="min-w-0 flex-1">
                  <b className="block truncate">{f.label}</b>
                  <small className="text-[11px] font-semibold opacity-75">{f.on ? "Unlocked" : `Locked · requires ${f.req}`}</small>
                </span>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5">
          <CardTitle title="Subscription & billing" sub={`${inr(t.billingCycle === "yearly" ? activePlan.yearlyPrice : activePlan.monthlyPrice)} / ${t.billingCycle === "yearly" ? "year" : "month"}`} />
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <Field label="Plan">
              <div className="relative mt-1">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => setOpenMenu((m) => (m === "plan" ? null : "plan"))}
                  className="flex h-11 w-full items-center justify-between rounded-2xl border border-black/10 bg-surface px-3.5 text-[13.5px] font-extrabold text-ink transition hover:bg-white focus:border-leaf-500"
                >
                  <span>
                    {planById(draftPlan, plans).name} · {inr(planById(draftPlan, plans).monthlyPrice)}/mo
                  </span>
                  <span className="text-muted">▾</span>
                </button>
                {openMenu === "plan" && (
                  <div className="absolute z-30 mt-1.5 w-full overflow-hidden rounded-2xl border border-black/10 bg-white p-1.5 shadow-lift">
                    {plans.map((p) => {
                      const selected = draftPlan === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setDraftPlan(p.id);
                            setOpenMenu(null);
                          }}
                          className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[13px] font-bold transition ${
                            selected ? "bg-leaf-500 text-white" : "text-ink hover:bg-surface"
                          }`}
                        >
                          <span>{p.name}</span>
                          <span className={selected ? "text-white/85" : "text-muted"}>{inr(p.monthlyPrice)}/mo</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </Field>
            <Field label="Billing cycle">
              <div className="relative mt-1">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => setOpenMenu((m) => (m === "cycle" ? null : "cycle"))}
                  className="flex h-11 w-full items-center justify-between rounded-2xl border border-black/10 bg-surface px-3.5 text-[13.5px] font-extrabold text-ink transition hover:bg-white focus:border-leaf-500"
                >
                  <span>
                    {draftCycle === "yearly" ? `Yearly · ${inr(activePlan.yearlyPrice)}` : `Monthly · ${inr(activePlan.monthlyPrice)}`}
                  </span>
                  <span className="text-muted">▾</span>
                </button>
                {openMenu === "cycle" && (
                  <div className="absolute z-30 mt-1.5 w-full overflow-hidden rounded-2xl border border-black/10 bg-white p-1.5 shadow-lift">
                    {(["monthly", "yearly"] as const).map((c) => {
                      const selected = draftCycle === c;
                      const price = c === "yearly" ? activePlan.yearlyPrice : activePlan.monthlyPrice;
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => {
                            setDraftCycle(c);
                            setOpenMenu(null);
                          }}
                          className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[13px] font-bold capitalize transition ${
                            selected ? "bg-leaf-500 text-white" : "text-ink hover:bg-surface"
                          }`}
                        >
                          <span>{c}</span>
                          <span className={selected ? "text-white/85" : "text-muted"}>{inr(price)}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </Field>
            {(draftPlan !== t.plan || draftCycle !== t.billingCycle) && (
              <div className="sm:col-span-2">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() =>
                    void run(
                      "plan",
                      { plan: draftPlan, billingCycle: draftCycle },
                      `${t.name} updated to ${planById(draftPlan, plans).name} (${draftCycle})`,
                    )
                  }
                  className="flex h-10 items-center gap-1.5 rounded-full bg-leaf-500 px-5 text-[12.5px] font-extrabold text-white hover:bg-leaf-600"
                >
                  <Save className="size-4" /> Save changes
                </button>
              </div>
            )}
            <div className="rounded-2xl bg-surface px-3.5 py-2.5 sm:col-span-2">
              <p className="text-[11.5px] font-bold text-muted">Paid so far</p>
              <b className="text-[17px] font-extrabold">{inr(t.totalPaid)}</b>
              <p className="text-[11px] font-semibold text-muted">
                {t.autopay ? "Razorpay Autopay ON" : t.lastPaidAt ? `last ${fmtDate(t.lastPaidAt)}` : "no payments yet"}
              </p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={() => api.openPayment(t.id)} className="flex h-10 items-center gap-1.5 rounded-full bg-leaf-500 px-4 text-[12.5px] font-extrabold text-white hover:bg-leaf-600">
              <Receipt className="size-4" /> Record payment
            </button>
            <button
              type="button"
              onClick={() => setManageOpen((v) => !v)}
              className="flex h-10 items-center gap-1.5 rounded-full bg-ink px-4 text-[12.5px] font-extrabold text-white hover:bg-ink-soft"
            >
              <Save className="size-4" /> Manage
            </button>
            {t.status === "trial" && (
              <button type="button" disabled={busy !== null} onClick={() => void run("t7", { extendTrialDays: 7 }, "Trial extended by 7 days")} className="flex h-10 items-center gap-1.5 rounded-full bg-surface px-3.5 text-[12.5px] font-extrabold hover:bg-line">
                <Sparkles className="size-4" /> +7 days trial
              </button>
            )}
            {t.status === "suspended" ? (
              <button type="button" disabled={busy !== null} onClick={() => void run("status", { status: "active" }, `${t.name} reactivated`)} className="flex h-10 items-center gap-1.5 rounded-full bg-ink px-4 text-[12.5px] font-extrabold text-white hover:bg-ink-soft">
                {busy === "status" ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />} Reactivate
              </button>
            ) : (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => confirm(`Suspend ${t.name}? Its QR menu, counter and kitchen stop working until you reactivate it.`) && void run("status", { status: "suspended" }, `${t.name} suspended`)}
                className="flex h-10 items-center gap-1.5 rounded-full bg-[#fdecea] px-4 text-[12.5px] font-extrabold text-nonveg hover:bg-[#fad8d4]"
              >
                {busy === "status" ? <Loader2 className="size-4 animate-spin" /> : <Ban className="size-4" />} Suspend
              </button>
            )}
            {t.ownerEmail && (d.attention || t.status === "trial") && (
              <a href={reminderMailto(t, api.now)} className="flex h-10 items-center gap-1.5 rounded-full bg-surface px-3.5 text-[12.5px] font-extrabold hover:bg-line">
                <Mail className="size-4" /> Remind
              </a>
            )}
          </div>
          {manageOpen && (
            <div className="mt-4 rounded-2xl border border-black/10 bg-surface p-4">
              <p className="text-[12px] font-extrabold text-ink">Adjust Start &amp; End Date</p>
              <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Start date">
                  <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={field} />
                </Field>
                <Field label="End date">
                  <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className={field} />
                </Field>
                <Field label="Scheduled next plan">
                  <select value={schedPlan} onChange={(e) => setSchedPlan(e.target.value)} className={field}>
                    <option value="">None</option>
                    <option value="standard">Standard</option>
                    <option value="premium">Premium</option>
                  </select>
                </Field>
                <Field label="Scheduled start date">
                  <input type="date" value={schedDate} onChange={(e) => setSchedDate(e.target.value)} className={field} />
                </Field>
              </div>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={async () => {
                    await run(
                      "manage",
                      {
                        status: "active",
                        planExpiresAt: endDate ? new Date(`${endDate}T23:59:00`).toISOString() : null,
                        scheduledPlan: schedPlan || null,
                        scheduledStartsAt: schedPlan && schedDate ? new Date(`${schedDate}T00:00:00`).toISOString() : null,
                      },
                      `Schedule updated (${startDate} → ${endDate})`,
                    );
                    setManageOpen(false);
                  }}
                  className="flex h-9 items-center gap-1.5 rounded-full bg-leaf-500 px-4 text-[12px] font-extrabold text-white hover:bg-leaf-600"
                >
                  <Save className="size-3.5" /> Save dates
                </button>
                <button
                  type="button"
                  onClick={() => setManageOpen(false)}
                  className="h-9 rounded-full bg-white px-4 text-[12px] font-bold text-muted hover:bg-line"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card className="p-5">
          <CardTitle title="Client details & credentials" sub={`joined ${fmtDate(t.createdAt)}`} />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run("details", { name, ownerName, ownerEmail, staffPin, notes }, `Saved ${name}`);
            }}
            className="mt-3 space-y-2.5"
          >
            <div className="grid grid-cols-2 gap-2.5">
              <Field label="Restaurant name">
                <input required value={name} onChange={(e) => setName(e.target.value)} className={field} />
              </Field>
              {t.hasLogin ? (
                <Field label="Sign-in">
                  <span className="mt-1 flex h-10 items-center gap-1.5 rounded-2xl bg-leaf-50 px-3 text-[12.5px] font-extrabold text-leaf-600">
                    <KeyRound className="size-4" /> Email + password
                  </span>
                </Field>
              ) : (
                <Field label="Staff PIN">
                  <input required value={staffPin} onChange={(e) => setStaffPin(e.target.value.replace(/\D/g, "").slice(0, 6))} className={`${field} font-mono`} />
                </Field>
              )}
              <Field label="Owner name">
                <input value={ownerName} onChange={(e) => setOwnerName(e.target.value)} className={field} />
              </Field>
              <Field label="Owner email">
                <input type="email" value={ownerEmail} onChange={(e) => setOwnerEmail(e.target.value)} className={field} />
              </Field>
            </div>
            <Field label="Notes (only you see these)">
              <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="mt-1 w-full rounded-2xl bg-surface p-3 text-[13.5px] font-bold outline-none focus:bg-white focus:ring-2 focus:ring-ink" />
            </Field>
            <button
              type="submit"
              disabled={!dirty || busy !== null || !name.trim() || staffPin.length < 4}
              className="flex h-10 items-center gap-1.5 rounded-full bg-ink px-4 text-[12.5px] font-extrabold text-white hover:bg-ink-soft disabled:opacity-40"
            >
              {busy === "details" ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Save details
            </button>
          </form>
          {t.hasLogin && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void run("password", { password: newPassword }, `New password set for ${t.name} — they're signed out everywhere`).then(() => setNewPassword(""));
              }}
              className="mt-3.5 border-t border-dashed border-line pt-3"
            >
              <Field label="Set a new login password (when they forget it)">
                <div className="flex gap-2">
                  <input type="text" autoComplete="off" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="8+ letters and numbers" className={`${field} font-mono`} />
                  <button type="submit" disabled={busy !== null || newPassword.length < 8} className="mt-1 flex h-10 flex-none items-center gap-1.5 rounded-full bg-ink px-4 text-[12.5px] font-extrabold text-white hover:bg-ink-soft disabled:opacity-40">
                    {busy === "password" ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />} Set
                  </button>
                </div>
              </Field>
              <p className="mt-1 text-[11px] font-semibold text-muted">They sign in with {t.ownerEmail || "their email"} and this password. Every signed-in device is signed out.</p>
            </form>
          )}
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <CardTitle title="Invoices" sub={`${payments.length}`} />
            {payments.length === 0 ? (
              <p className="mt-2 text-[12.5px] font-semibold text-muted">No payments recorded yet.</p>
            ) : (() => {
              const perPage = 5;
              const totalPages = Math.max(1, Math.ceil(payments.length / perPage));
              const page = Math.min(invoicePage, totalPages);
              const slice = payments.slice((page - 1) * perPage, page * perPage);
              return (
                <>
                  <div className="mt-2">
                    {slice.map((p) => (
                      <div key={p.id} className="flex items-center gap-2.5 border-b border-dashed border-line py-2 text-[12.5px] font-semibold last:border-0">
                        <span className="font-mono text-[11.5px] font-bold">{p.invoiceNo}</span>
                        <span className="text-muted">
                          {fmtDate(p.paidAt)} · {METHOD_LABEL[p.method]}
                        </span>
                        <b className="ml-auto font-extrabold">{inr(p.amount)}</b>
                      </div>
                    ))}
                  </div>
                  {totalPages > 1 && (
                    <div className="mt-3 flex items-center justify-between border-t border-black/5 pt-3 text-[12px] font-bold">
                      <span className="text-muted">
                        Page {page} of {totalPages}
                      </span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          disabled={page <= 1}
                          onClick={() => setInvoicePage((p) => Math.max(1, p - 1))}
                          className="h-8 rounded-full bg-surface px-3 text-ink hover:bg-line disabled:opacity-40"
                        >
                          Prev
                        </button>
                        <button
                          type="button"
                          disabled={page >= totalPages}
                          onClick={() => setInvoicePage((p) => Math.min(totalPages, p + 1))}
                          className="h-8 rounded-full bg-surface px-3 text-ink hover:bg-line disabled:opacity-40"
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  )}
                </>
              );
            })()}
          </Card>

          {events.length > 0 && (() => {
            const perPage = 5;
            const totalPages = Math.max(1, Math.ceil(events.length / perPage));
            const page = Math.min(historyPage, totalPages);
            const slice = events.slice((page - 1) * perPage, page * perPage);
            return (
              <Card className="p-5">
                <CardTitle title="History" sub={`${events.length} events`} />
                <div className="mt-1">
                  {slice.map((e) => (
                    <EventRow key={e.id} api={api} e={e} />
                  ))}
                </div>
                {totalPages > 1 && (
                  <div className="mt-3 flex items-center justify-between border-t border-black/5 pt-3 text-[12px] font-bold">
                    <span className="text-muted">
                      Page {page} of {totalPages}
                    </span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        disabled={page <= 1}
                        onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                        className="h-8 rounded-full bg-surface px-3 text-ink hover:bg-line disabled:opacity-40"
                      >
                        Prev
                      </button>
                      <button
                        type="button"
                        disabled={page >= totalPages}
                        onClick={() => setHistoryPage((p) => Math.min(totalPages, p + 1))}
                        className="h-8 rounded-full bg-surface px-3 text-ink hover:bg-line disabled:opacity-40"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </Card>
            );
          })()}

          <div className="rounded-3xl border border-[#f6cfc9] bg-white p-5">
            <b className="text-[14px] font-extrabold text-nonveg">Remove client</b>
            <p className="mt-0.5 text-[12px] font-semibold text-muted">Takes the restaurant off the platform. You can also delete its Neon database.</p>
            <button type="button" onClick={() => setDeleting(true)} className="mt-2.5 flex h-10 items-center gap-1.5 rounded-full bg-[#fdecea] px-4 text-[12.5px] font-extrabold text-nonveg hover:bg-[#fad8d4]">
              <Trash2 className="size-4" /> Remove {t.name}
            </button>
          </div>
        </div>
      </div>

      {deleting && <DeleteClientModal t={t} onClose={() => setDeleting(false)} onDeleted={onDeleted} notify={api.notify} />}
    </div>
  );
}

function DeleteClientModal({ t, onClose, onDeleted, notify }: { t: AdminTenant; onClose: () => void; onDeleted: (next: AdminOverview) => void; notify: (m: string) => void }) {
  const [typed, setTyped] = useState("");
  const [dropDb, setDropDb] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal title={`Remove ${t.name}?`} sub="This can't be undone." onClose={onClose} width={440}>
      <div className="space-y-3">
        <p className="text-[13px] font-semibold">
          The restaurant&apos;s QR menu, counter and kitchen at <span className="font-mono font-bold">/r/{t.slug}</span> stop working. Its invoices stay in your records.
        </p>
        {t.neonDbName && (
          <label className="flex items-start gap-2.5 rounded-2xl bg-[#fdecea] px-3.5 py-3 text-[12.5px] font-bold text-nonveg">
            <input type="checkbox" checked={dropDb} onChange={(e) => setDropDb(e.target.checked)} className="mt-0.5 size-4 accent-[#d23b2f]" />
            <span>
              Also delete its database <span className="font-mono">{t.neonDbName}</span> — all menus, orders and bills are lost forever. Leave unticked to keep a copy in Neon.
            </span>
          </label>
        )}
        <Field label={`Type ${t.slug} to confirm`}>
          <input autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} className={`${field} font-mono`} />
        </Field>
        {error && <p className="rounded-2xl bg-[#fdecea] px-3.5 py-2 text-[12px] font-bold text-nonveg">{error}</p>}
        <button
          type="button"
          disabled={typed.trim() !== t.slug || busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              const res = await fetch("/api/admin/tenants", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: t.id, dropDatabase: dropDb }) });
              const json = await res.json().catch(() => null);
              if (!res.ok) throw new Error(json?.error ?? "Could not remove the client");
              notify(`${t.name} removed${dropDb ? " and its database deleted" : ""}`);
              onDeleted(json.overview as AdminOverview);
            } catch (e) {
              setError(e instanceof Error ? e.message : "Could not remove the client");
            } finally {
              setBusy(false);
            }
          }}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-nonveg text-[14px] font-extrabold text-white disabled:opacity-40"
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />} Remove client{dropDb ? " & database" : ""}
        </button>
      </div>
    </Modal>
  );
}
