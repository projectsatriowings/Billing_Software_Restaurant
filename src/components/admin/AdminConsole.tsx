"use client";

// The Super Admin console: dark sidebar, header (search, alerts, export, add client) and the
// screens. Data comes from /api/admin/overview (master DB) and /api/admin/usage (each tenant DB).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Activity,
  Bell,
  CalendarClock,
  CreditCard,
  Database,
  Download,
  Layers,
  LayoutDashboard,
  Loader2,
  Plus,
  Receipt,
  Search,
  Settings,
  Shield,
  Store,
  X,
} from "lucide-react";
import type { AdminOverview, AdminUsageView } from "@/lib/admin-types";
import { applyFavicon } from "@/components/ShopLogo";
import { PLANS } from "@/lib/plans";
import { AddClientModal, RecordPaymentModal, RemindPaymentModal } from "./Dialogs";
import { ClientDetailView, ClientsView } from "./ClientsView";
import { PaymentsView, PlansView, RenewalsView, SubscriptionsView } from "./MoneyViews";
import { OverviewView } from "./OverviewView";
import { ActivityView, DatabasesView, SettingsView } from "./SystemViews";
import { amountDue, Avatar, downloadCsv, dueInfo, fmtDate, inr, type ConsoleApi, type ViewId } from "./kit";

const NAV: { id: ViewId; label: string; icon: React.ReactNode; section?: string }[] = [
  { id: "overview", label: "Overview", icon: <LayoutDashboard className="size-[18px]" />, section: "MAIN" },
  { id: "clients", label: "Clients", icon: <Store className="size-[18px]" /> },
  { id: "subscriptions", label: "Subscriptions", icon: <Layers className="size-[18px]" />, section: "BILLING" },
  { id: "payments", label: "Payments & invoices", icon: <Receipt className="size-[18px]" /> },
  { id: "renewals", label: "Renewals", icon: <CalendarClock className="size-[18px]" /> },
  { id: "plans", label: "Plans & pricing", icon: <CreditCard className="size-[18px]" /> },
  { id: "databases", label: "Databases", icon: <Database className="size-[18px]" />, section: "SYSTEM" },
  { id: "activity", label: "Activity log", icon: <Activity className="size-[18px]" /> },
  { id: "settings", label: "Settings", icon: <Settings className="size-[18px]" /> },
];

const TITLES: Record<ViewId, string> = {
  overview: "",
  clients: "Clients",
  subscriptions: "Subscriptions",
  payments: "Payments & invoices",
  renewals: "Renewals & dues",
  plans: "Plans & pricing",
  databases: "Databases",
  activity: "Activity log",
  settings: "Settings",
};

export function AdminConsole({ overview, onSignedOut, onReload }: { overview: AdminOverview; onSignedOut: () => void; onReload: () => void }) {
  const [data, setData] = useState(overview);
  const [view, setView] = useState<ViewId>("overview");
  const [usage, setUsage] = useState<AdminUsageView | null>(null);
  const [usageLoading, setUsageLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const [clientId, setClientId] = useState<string | null>(null);
  const [payFor, setPayFor] = useState<string | null | undefined>(undefined);
  const [remindFor, setRemindFor] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  useEffect(() => {
    applyFavicon(null);
  }, []);
  const [bellOpen, setBellOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [now, setNow] = useState(overview.now);
  const searchRef = useRef<HTMLInputElement>(null);

  // "Reload data" brings a fresh overview from the parent
  const [seenOverview, setSeenOverview] = useState(overview);
  if (seenOverview !== overview) {
    setSeenOverview(overview);
    setData(overview);
  }

  // keep "x min ago" and due dates fresh
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const loadUsage = useCallback(
    async (fresh: boolean) => {
      setUsageLoading(true);
      try {
        const res = await fetch(`/api/admin/usage${fresh ? "?fresh=1" : ""}`, { cache: "no-store" });
        if (res.status === 401) return onSignedOut();
        if (res.ok) setUsage((await res.json()) as AdminUsageView);
      } catch {
        /* the cards show "—" until the next try */
      } finally {
        setUsageLoading(false);
      }
    },
    [onSignedOut],
  );

  useEffect(() => {
    let alive = true;
    void fetch("/api/admin/usage", { cache: "no-store" })
      .then(async (res) => {
        if (res.status === 401) return onSignedOut();
        if (res.ok && alive) setUsage((await res.json()) as AdminUsageView);
      })
      .catch(() => {})
      .finally(() => alive && setUsageLoading(false));
    return () => {
      alive = false;
    };
  }, [onSignedOut]);

  // Ctrl/⌘ K focuses the search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /** Sends a change to /api/admin/*; every one returns the fresh overview. */
  const send = useCallback(
    async (url: string, method: string, payload: unknown): Promise<{ ok: boolean; json: Record<string, unknown> | null }> => {
      try {
        const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
        if (res.status === 401) {
          onSignedOut();
          return { ok: false, json: null };
        }
        const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
        if (!res.ok) throw new Error((json?.error as string) ?? "Something went wrong");
        if (json?.overview) {
          setData(json.overview as AdminOverview);
          setNow(Date.now());
        }
        return { ok: true, json };
      } catch (e) {
        setToast(e instanceof Error ? e.message : "Something went wrong");
        return { ok: false, json: null };
      }
    },
    [onSignedOut],
  );

  const api: ConsoleApi = {
    data,
    usage,
    usageLoading,
    now,
    query,
    go: (v) => {
      setView(v);
      setNavOpen(false);
    },
    openClient: (id) => setClientId(id),
    openPayment: (tenantId) => setPayFor(tenantId ?? null),
    openRemind: (tenantId) => setRemindFor(tenantId),
    openAdd: () => setAddOpen(true),
    refreshUsage: () => void loadUsage(true),
    reload: onReload,
    patchClient: async (id, patch, msg) => {
      const r = await send("/api/admin/tenants", "PATCH", { id, ...patch });
      if (r.ok) setToast(msg);
      return r.ok;
    },
    removePayment: async (id) => {
      const r = await send("/api/admin/payments", "DELETE", { id });
      if (r.ok) setToast("Payment deleted");
    },
    notify: setToast,
  };

  const attention = useMemo(
    () =>
      data.tenants
        .map((t) => ({ t, d: dueInfo(t, now) }))
        .filter((x) => x.d.attention)
        .sort((a, b) => (a.d.days ?? -999) - (b.d.days ?? -999)),
    [data.tenants, now],
  );

  const exportCsv = () => {
    if (view === "payments") {
      downloadCsv(`invoices-${new Date().toISOString().slice(0, 10)}.csv`, [
        ["Invoice", "Restaurant", "Amount (INR)", "Method", "Plan", "Cycle", "Period start", "Period end", "Paid on", "Note"],
        ...data.payments.map((p) => [p.invoiceNo, p.tenantName, p.amount, p.method, PLANS[p.plan]?.name ?? p.plan, p.billingCycle, fmtDate(p.periodStart), fmtDate(p.periodEnd), fmtDate(p.paidAt), p.note]),
      ]);
    } else {
      downloadCsv(`clients-${new Date().toISOString().slice(0, 10)}.csv`, [
        ["Restaurant", "URL", "Owner", "Email", "Plan", "Cycle", "Status", "Paid till / trial end", "Total paid (INR)", "Last paid", "Database", "Joined"],
        ...data.tenants.map((t) => [
          t.name,
          `/r/${t.slug}`,
          t.ownerName,
          t.ownerEmail,
          PLANS[t.plan]?.name ?? t.plan,
          t.billingCycle,
          t.status,
          fmtDate(t.planExpiresAt),
          t.totalPaid,
          fmtDate(t.lastPaidAt),
          t.neonDbName ?? "",
          fmtDate(t.createdAt),
        ]),
      ]);
    }
    setToast("CSV downloaded");
  };

  const health = usage?.health;
  const dbOk = usage ? Object.values(usage.usage).filter((u) => u.ok).length : null;
  const hour = new Date(now).getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const client = clientId ? data.tenants.find((t) => t.id === clientId) : undefined;

  const sidebar = (
    <aside className="relative flex h-full w-[226px] flex-col overflow-hidden rounded-r-[28px] bg-gradient-to-b from-[#262626] to-ink px-3.5 pt-7 pb-4 text-white">
      <span aria-hidden className="pointer-events-none absolute bottom-[190px] -left-10 size-56 rounded-full bg-white/[0.04]" />
      <div className="mb-6 flex items-center gap-2.5 px-2">
        <span className="grid size-[42px] place-items-center rounded-[14px] bg-leaf-500">
          <Shield className="size-5" />
        </span>
        <div>
          <b className="block text-[16px] font-extrabold tracking-tight">Atriowings</b>
          <small className="text-[10.5px] font-semibold text-white/55">Super Admin</small>
        </div>
      </div>

      <nav className="no-scrollbar relative z-[1] flex-1 overflow-y-auto">
        {NAV.map((n) => {
          const on = view === n.id;
          const badge = n.id === "clients" ? data.tenants.length : n.id === "renewals" ? attention.length : 0;
          return (
            <div key={n.id}>
              {n.section && <p className="mt-3.5 mb-1.5 px-3.5 text-[10px] font-extrabold tracking-[1.2px] text-white/35">{n.section}</p>}
              <button
                type="button"
                onClick={() => api.go(n.id)}
                className={`mb-[3px] flex h-[42px] w-full items-center gap-3 rounded-[13px] px-3.5 text-left text-[13.5px] transition ${
                  on ? "bg-gradient-to-r from-leaf-500 to-leaf-500/60 font-bold text-white shadow-[0_8px_20px_rgb(0_0_0/0.18)]" : "font-semibold text-white/78 hover:bg-white/[0.06]"
                }`}
              >
                {n.icon}
                <span className="truncate">{n.label}</span>
                {badge > 0 && (
                  <span className={`ml-auto rounded-full px-2 py-px text-[10.5px] font-extrabold ${n.id === "renewals" ? "bg-spice" : "bg-white/14"}`}>{badge}</span>
                )}
              </button>
            </div>
          );
        })}
      </nav>

      <div className="relative z-[1] mt-3 rounded-[18px] border border-white/10 bg-white/[0.07] p-3.5">
        <b className="mb-1.5 block text-[12.5px] font-extrabold">System health</b>
        <HealthRow ok={health ? health.masterOk : null} label="Master DB" value={health ? (health.masterOk ? `${health.masterMs} ms` : "Down") : "…"} />
        <HealthRow
          ok={health ? health.neon === "ok" : null}
          warn={health?.neon === "not-set"}
          label="Neon API"
          value={health ? (health.neon === "ok" ? "OK" : health.neon === "not-set" ? "Not set" : "Error") : "…"}
        />
        <HealthRow
          ok={dbOk === null ? null : dbOk === data.tenants.filter((t) => t.status !== "suspended").length}
          label="Tenant DBs"
          value={dbOk === null ? "…" : `${dbOk}/${data.tenants.length}`}
        />
      </div>
    </aside>
  );

  return (
    <div className="flex min-h-dvh bg-[radial-gradient(1200px_640px_at_42%_45%,#fff_0%,var(--color-backdrop)_72%)] text-ink">
      {/* sidebar: fixed on large screens, a drawer on small ones */}
      <div className="sticky top-0 hidden h-dvh shrink-0 lg:block">{sidebar}</div>
      <AnimatePresence>
        {navOpen && (
          <motion.div className="fixed inset-0 z-50 bg-ink/40 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setNavOpen(false)}>
            <motion.div className="h-full w-fit" initial={{ x: -240 }} animate={{ x: 0 }} exit={{ x: -240 }} onClick={(e) => e.stopPropagation()}>
              {sidebar}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <main className="flex min-w-0 flex-1 flex-col gap-4 px-4 py-5 sm:px-7">
        <header className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => setNavOpen(true)} aria-label="Menu" className="grid size-11 place-items-center rounded-full bg-white shadow-soft lg:hidden">
            <LayoutDashboard className="size-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-[24px] leading-tight font-extrabold tracking-tight">{view === "overview" ? `${greeting} 👋` : TITLES[view]}</h1>
            <p className="mt-0.5 text-[13px] font-semibold text-muted">
              {new Date(now).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })} · {data.tenants.length} restaurant
              {data.tenants.length === 1 ? "" : "s"} on the platform
            </p>
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-2.5">
            <label className="flex h-[46px] w-[min(360px,80vw)] items-center gap-2.5 rounded-full bg-white px-4 shadow-soft">
              <Search className="size-4 shrink-0 text-muted" />
              <input
                ref={searchRef}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (e.target.value && view !== "clients" && view !== "payments" && view !== "activity") setView("clients");
                }}
                placeholder="Search restaurants, owners, invoices…"
                className="h-full min-w-0 flex-1 bg-transparent text-[13px] font-semibold outline-none placeholder:text-muted"
              />
              {query ? (
                <button type="button" onClick={() => setQuery("")} aria-label="Clear search">
                  <X className="size-4 text-muted" />
                </button>
              ) : (
                <kbd className="rounded-lg bg-surface px-1.5 py-0.5 text-[11px] font-bold">Ctrl K</kbd>
              )}
            </label>

            <div className="relative">
              <button
                type="button"
                onClick={() => setBellOpen((o) => !o)}
                aria-label={`${attention.length} alerts`}
                className="relative grid size-[46px] place-items-center rounded-full bg-white shadow-soft hover:bg-surface"
              >
                <Bell className="size-[18px]" />
                {attention.length > 0 && <i className="absolute top-2.5 right-[11px] size-[9px] rounded-full border-2 border-white bg-spice" />}
              </button>
              <AnimatePresence>
                {bellOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    className="absolute top-14 right-0 z-40 w-[340px] rounded-3xl bg-white p-4 shadow-lift"
                  >
                    <div className="flex items-center">
                      <b className="text-[14px] font-extrabold">Needs attention</b>
                      <button type="button" onClick={() => setBellOpen(false)} aria-label="Close" className="ml-auto grid size-7 place-items-center rounded-full hover:bg-surface">
                        <X className="size-3.5" />
                      </button>
                    </div>
                    {attention.length === 0 ? (
                      <p className="py-6 text-center text-[12.5px] font-semibold text-muted">All clients are paid up. 🎉</p>
                    ) : (
                      <div className="mt-2 max-h-[320px] space-y-1.5 overflow-y-auto">
                        {attention.map(({ t, d }) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => {
                              setBellOpen(false);
                              setClientId(t.id);
                            }}
                            className="flex w-full items-center gap-2.5 rounded-2xl bg-surface px-2.5 py-2 text-left hover:bg-line"
                          >
                            <Avatar name={t.name} size={30} />
                            <span className="min-w-0 flex-1">
                              <b className="block truncate text-[12.5px] font-extrabold">{t.name}</b>
                              <small className="text-[11px] font-semibold text-muted">{inr(amountDue(t))}</small>
                            </span>
                            <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-extrabold ${d.cls}`}>{d.label}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setBellOpen(false);
                        api.go("renewals");
                      }}
                      className="mt-3 h-9 w-full rounded-full bg-ink text-[12.5px] font-extrabold text-white hover:bg-ink-soft"
                    >
                      Open renewals
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <button type="button" onClick={exportCsv} className="flex h-[46px] items-center gap-2 rounded-full bg-ink px-5 text-[13.5px] font-extrabold text-white hover:bg-ink-soft">
              <Download className="size-4" /> Export
            </button>
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="flex h-[46px] items-center gap-2 rounded-full bg-leaf-500 px-5 text-[13.5px] font-extrabold text-white shadow-[0_10px_22px_rgb(127_165_58/0.35)] hover:bg-leaf-600"
            >
              <Plus className="size-4" /> Add client
            </button>
          </div>
        </header>

        {client ? (
          <ClientDetailView key={client.id} api={api} t={client} onBack={() => setClientId(null)} onDeleted={(next) => { setData(next); setClientId(null); }} />
        ) : (
          <>
            {view === "overview" && <OverviewView api={api} />}
            {view === "clients" && <ClientsView api={api} />}
            {view === "subscriptions" && <SubscriptionsView api={api} />}
            {view === "payments" && <PaymentsView api={api} />}
            {view === "renewals" && <RenewalsView api={api} />}
            {view === "plans" && <PlansView api={api} />}
            {view === "databases" && <DatabasesView api={api} />}
            {view === "activity" && <ActivityView api={api} />}
            {view === "settings" && <SettingsView api={api} onSignOut={() => void fetch("/api/admin/auth", { method: "DELETE" }).then(onSignedOut)} onReload={onReload} />}
          </>
        )}
      </main>

      {payFor !== undefined && (
        <RecordPaymentModal
          tenants={data.tenants}
          tenantId={payFor}
          onClose={() => setPayFor(undefined)}
          onSubmit={async (payload) => {
            const r = await send("/api/admin/payments", "POST", payload);
            if (r.ok) {
              setPayFor(undefined);
              setToast(`Payment saved · ${String(r.json?.invoiceNo ?? "")}`);
            }
          }}
        />
      )}

      {remindFor && (() => {
        const target = data.tenants.find((x) => x.id === remindFor);
        if (!target) return null;
        return (
          <RemindPaymentModal
            tenant={target}
            plans={data.plans}
            now={now}
            onClose={() => setRemindFor(null)}
            onSubmit={async (message) => {
              const r = await send("/api/admin/tenants/remind", "POST", { id: target.id, message });
              if (r.ok) {
                setRemindFor(null);
                setToast(`Payment reminder popup sent to ${target.name}`);
              }
            }}
          />
        );
      })()}

      {addOpen && (
        <AddClientModal
          onClose={() => setAddOpen(false)}
          onSubmit={async (payload) => {
            const r = await send("/api/admin/tenants", "POST", payload);
            if (r.ok) {
              setAddOpen(false);
              setToast("Client created & database ready");
              if (typeof r.json?.id === "string") setClientId(r.json.id);
            }
            return r.ok;
          }}
        />
      )}

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            role="status"
            className="fixed bottom-6 left-1/2 z-[70] -translate-x-1/2 rounded-full bg-ink px-5 py-3 text-[13.5px] font-bold text-white shadow-nav"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>

      {usageLoading && !usage && (
        <span className="fixed right-5 bottom-5 z-30 flex items-center gap-2 rounded-full bg-white px-3.5 py-2 text-[11.5px] font-bold text-muted shadow-soft">
          <Loader2 className="size-3.5 animate-spin" /> Checking restaurant databases…
        </span>
      )}
    </div>
  );
}

function HealthRow({ ok, warn, label, value }: { ok: boolean | null; warn?: boolean; label: string; value: string }) {
  const color = ok === null ? "bg-white/40" : ok ? "bg-[#9fd35a] shadow-[0_0_0_3px_rgb(159_211_90/0.2)]" : warn ? "bg-[#f2c14e]" : "bg-[#ff6b5a] shadow-[0_0_0_3px_rgb(255_107_90/0.2)]";
  return (
    <div className="mt-1.5 flex items-center gap-2 text-[11.5px] font-semibold text-white/75">
      <span className={`size-2 rounded-full ${color}`} />
      <span>{label}</span>
      <span className="ml-auto font-bold text-white">{value}</span>
    </div>
  );
}
