"use client";

import { useState } from "react";
import { CheckCircle2, Database, KeyRound, Loader2, LogOut, RefreshCw, Sparkles, XCircle } from "lucide-react";
import type { AdminEvent } from "@/lib/admin-types";
import { TRIAL_DAYS } from "@/lib/plans";
import { EventRow } from "./OverviewView";
import { ago, Avatar, Card, CardTitle, Chips, Empty, EVENT_STYLE, inr, type ConsoleApi } from "./kit";

/* ------------------------------------------------------------------ */
/* Databases                                                            */
/* ------------------------------------------------------------------ */

export function DatabasesView({ api }: { api: ConsoleApi }) {
  const h = api.usage?.health;
  const usage = api.usage?.usage ?? {};
  const ok = Object.values(usage).filter((u) => u.ok);
  const skipped = (e?: string) => Boolean(e?.startsWith("Suspended"));
  const avg = ok.length ? Math.round(ok.reduce((s, u) => s + (u.latencyMs ?? 0), 0) / ok.length) : null;
  return (
    <>
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <HealthCard label="Master database" ok={h?.masterOk} value={h ? (h.masterOk ? `${h.masterMs} ms` : "Unreachable") : "…"} sub="clients, plans & invoices" />
        <HealthCard
          label="Neon API"
          ok={h ? h.neon === "ok" : undefined}
          value={h ? (h.neon === "ok" ? "Connected" : h.neon === "not-set" ? "Not set up" : "Error") : "…"}
          sub={h?.neon === "error" ? h.neonError : h?.neon === "not-set" ? "new clients share the default DB" : "creates a DB per restaurant"}
        />
        <HealthCard label="Restaurant DBs reachable" ok={api.usage ? ok.length === api.data.tenants.filter((t) => t.status !== "suspended").length : undefined} value={api.usage ? `${ok.length} / ${api.data.tenants.length}` : "…"} sub="suspended ones are skipped" />
        <HealthCard label="Average response" ok={avg === null ? undefined : avg < 2000} value={avg === null ? "—" : `${avg} ms`} sub="query time per restaurant" />
      </div>

      <Card className="p-4 sm:p-5">
        <CardTitle title="Restaurant databases" sub={api.usage ? `checked ${ago(new Date(api.usage.now).toISOString(), api.now)}` : "checking…"}>
          <button
            type="button"
            onClick={api.refreshUsage}
            disabled={api.usageLoading}
            className="flex h-9 items-center gap-1.5 rounded-full bg-ink px-3.5 text-[12px] font-extrabold text-white hover:bg-ink-soft disabled:opacity-50"
          >
            {api.usageLoading ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />} Check again
          </button>
        </CardTitle>
        {api.data.tenants.length === 0 ? (
          <Empty icon={<Database className="size-5" />} title="No restaurant databases yet" />
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse">
              <thead>
                <tr className="border-b border-line text-left text-[11px] font-extrabold tracking-[0.3px] text-muted">
                  <th className="px-2.5 pb-2">Restaurant</th>
                  <th className="px-2.5 pb-2">Database</th>
                  <th className="px-2.5 pb-2">State</th>
                  <th className="px-2.5 pb-2">Response</th>
                  <th className="px-2.5 pb-2">Tables</th>
                  <th className="px-2.5 pb-2">Orders today</th>
                  <th className="px-2.5 pb-2">Paid today</th>
                  <th className="px-2.5 pb-2">Last order</th>
                </tr>
              </thead>
              <tbody>
                {api.data.tenants.map((t) => {
                  const u = usage[t.id];
                  return (
                    <tr key={t.id} onClick={() => api.openClient(t.id)} className="cursor-pointer border-b border-dashed border-line text-[12.5px] font-semibold last:border-0 hover:bg-surface/60">
                      <td className="px-2.5 py-2.5">
                        <span className="flex items-center gap-2.5">
                          <Avatar name={t.name} size={30} />
                          <b className="font-extrabold">{t.name}</b>
                        </span>
                      </td>
                      <td className="px-2.5 py-2.5 font-mono text-[11.5px]">{t.neonDbName ?? <span className="text-muted">shared default</span>}</td>
                      <td className="px-2.5 py-2.5">
                        {!u ? (
                          <span className="text-muted">…</span>
                        ) : u.ok ? (
                          <span className="flex items-center gap-1 font-extrabold text-leaf-600">
                            <CheckCircle2 className="size-4" /> Online
                          </span>
                        ) : skipped(u.error) ? (
                          <span className="font-bold text-muted">Suspended — not checked</span>
                        ) : (
                          <span className="flex items-center gap-1 font-bold text-nonveg" title={u.error}>
                            <XCircle className="size-4 shrink-0" /> <span className="max-w-[220px] truncate">{u.error}</span>
                          </span>
                        )}
                      </td>
                      <td className="px-2.5 py-2.5">{u?.latencyMs != null ? `${u.latencyMs} ms` : "—"}</td>
                      <td className="px-2.5 py-2.5">{u?.ok ? u.tables : "—"}</td>
                      <td className="px-2.5 py-2.5 font-extrabold">{u?.ok ? u.ordersToday : "—"}</td>
                      <td className="px-2.5 py-2.5">{u?.ok ? inr(u.salesToday) : "—"}</td>
                      <td className="px-2.5 py-2.5 text-muted">{u?.ok ? (u.lastOrderAt ? ago(u.lastOrderAt, api.now) : "none yet") : "—"}</td>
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

function HealthCard({ label, ok, value, sub }: { label: string; ok: boolean | undefined; value: string; sub?: string }) {
  return (
    <div className="rounded-3xl border border-white bg-white/95 p-4 shadow-soft">
      <p className="flex items-center gap-2 text-[12px] font-bold text-muted">
        <span className={`size-2.5 rounded-full ${ok === undefined ? "bg-line" : ok ? "bg-leaf-500" : "bg-nonveg"}`} />
        {label}
      </p>
      <b className="mt-1.5 block text-[22px] leading-tight font-extrabold tracking-tight">{value}</b>
      {sub && <p className="mt-0.5 truncate text-[11.5px] font-bold text-muted" title={sub}>{sub}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Activity log                                                         */
/* ------------------------------------------------------------------ */

export function ActivityView({ api }: { api: ConsoleApi }) {
  const [kind, setKind] = useState<AdminEvent["kind"] | "all">("all");
  const q = api.query.trim().toLowerCase();
  const rows = api.data.events.filter((e) => (kind === "all" || e.kind === kind) && (!q || `${e.tenantName} ${e.message}`.toLowerCase().includes(q)));
  // group by day
  const days: { day: string; rows: AdminEvent[] }[] = [];
  for (const e of rows) {
    const day = new Date(e.at).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });
    const last = days.at(-1);
    if (last?.day === day) last.rows.push(e);
    else days.push({ day, rows: [e] });
  }
  return (
    <Card className="p-4 sm:p-5">
      <CardTitle title="Everything that happened" sub={`${rows.length} events`} />
      <div className="mt-3">
        <Chips
          value={kind}
          onChange={setKind}
          options={[{ id: "all" as const, label: "All" }, ...(Object.keys(EVENT_STYLE) as AdminEvent["kind"][]).map((k) => ({ id: k, label: EVENT_STYLE[k].label }))]}
        />
      </div>
      {rows.length === 0 ? (
        <Empty icon={<Sparkles className="size-5" />} title="No activity" text="Sign-ups, payments, plan and status changes are recorded here from now on." />
      ) : (
        <div className="mt-3 space-y-4">
          {days.map((d) => (
            <div key={d.day}>
              <p className="mb-1 text-[11.5px] font-extrabold tracking-[0.3px] text-muted uppercase">{d.day}</p>
              <div className="rounded-2xl bg-surface/60 px-2">
                {d.rows.map((e) => (
                  <EventRow key={e.id} api={api} e={e} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Settings                                                             */
/* ------------------------------------------------------------------ */

export function SettingsView({ api, onSignOut, onReload }: { api: ConsoleApi; onSignOut: () => void; onReload: () => void }) {
  const env = api.usage?.health.env ?? [];
  return (
    <div className="grid grid-cols-1 gap-3.5 xl:grid-cols-[1.4fr_1fr]">
      <Card className="p-4 sm:p-5">
        <CardTitle title="Server settings" sub="which settings are filled in — values are never shown" />
        {env.length === 0 ? (
          <p className="mt-3 text-[12.5px] font-semibold text-muted">{api.usageLoading ? "Checking…" : "Couldn't read the server settings."}</p>
        ) : (
          <div className="mt-3 divide-y divide-dashed divide-line">
            {env.map((e) => (
              <div key={e.key} className="flex items-start gap-3 py-2.5">
                {e.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-leaf-500" /> : <XCircle className="mt-0.5 size-4 shrink-0 text-nonveg" />}
                <div className="min-w-0">
                  <p className="font-mono text-[12.5px] font-bold">{e.key}</p>
                  <p className="text-[12px] font-semibold text-muted">{e.note}</p>
                </div>
              </div>
            ))}
          </div>
        )}
        <p className="mt-3 rounded-2xl bg-surface px-3.5 py-2.5 text-[12px] font-semibold text-muted">
          These live in the server&apos;s environment (<span className="font-mono">.env.local</span> on your computer, or your hosting dashboard). Change them there and restart.
        </p>
      </Card>

      <div className="space-y-3.5">
        <Card className="p-4 sm:p-5">
          <CardTitle title="Your account" />
          <div className="mt-3 flex items-center gap-3 rounded-2xl bg-surface px-3.5 py-3">
            <span className="grid size-10 place-items-center rounded-xl bg-ink text-white">
              <KeyRound className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <b className="block text-[13.5px] font-extrabold">Super Admin</b>
              <small className="text-[11.5px] font-semibold text-muted">ID and password come from the server settings</small>
            </div>
          </div>
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={onReload} className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-surface text-[12.5px] font-extrabold hover:bg-line">
              <RefreshCw className="size-4" /> Reload data
            </button>
            <button type="button" onClick={onSignOut} className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-ink text-[12.5px] font-extrabold text-white hover:bg-ink-soft">
              <LogOut className="size-4" /> Sign out
            </button>
          </div>
        </Card>

        <Card className="p-4 sm:p-5">
          <CardTitle title="How billing works here" />
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[12.5px] font-semibold text-ink/80">
            <li>Restaurants that sign up start on a {TRIAL_DAYS}-day free trial. When it ends, the app asks them to choose a plan.</li>
            <li>“Record payment” makes an invoice and moves the paid-till date one month or year forward.</li>
            <li>Overdue and trial-ending clients show in Renewals and the bell. Reminders open your own mail app — nothing is sent by itself.</li>
            <li>Suspending a client stops its QR menu, counter and kitchen until you reactivate it.</li>
          </ul>
        </Card>
      </div>
    </div>
  );
}
