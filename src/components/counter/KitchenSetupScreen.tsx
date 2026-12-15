"use client";

import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChefHat, Check, Loader2, Plus, Rows3, Trash2 } from "lucide-react";
import { useLive } from "@/lib/use-live";
import type { MenuAdminView } from "@/server/menu";
import { Skeleton, useCounterSignOut } from "./CounterShell";
import { KitchenLoginCard, useKitchenLogin } from "./KitchenLoginCard";

/**
 * Counter → Kitchen setup. Every shop is different: some cook everything in one kitchen, some have a
 * chaat counter, a dessert counter or a juice bar, each with its own name. Each section gets its own
 * tab and tickets on the kitchen screen and marks ready only its own dishes.
 */
export function KitchenSetupScreen() {
  const onSignedOut = useCounterSignOut();
  const live = useLive<MenuAdminView>("/api/counter/menu", 5000);
  const v = live.data;
  const kitchenLogin = useKitchenLogin();
  const livePost = live.post;
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmOne, setConfirmOne] = useState(false);
  const [canSeparate, setCanSeparate] = useState(true);

  useEffect(() => {
    fetch("/api/counter/subscription")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.limits?.features) setCanSeparate(Boolean(d.limits.features.separateKitchen));
      })
      .catch(() => {});
  }, []);
  const [name, setName] = useState("");
  const [cook, setCook] = useState(true);

  useEffect(() => {
    if (live.error === "Staff only") onSignedOut();
  }, [live.error, onSignedOut]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(id);
  }, [toast]);

  const post = useCallback(
    async (payload: Record<string, unknown>, done?: string) => {
      setBusy(true);
      try {
        const res = await livePost("/api/counter/menu", payload);
        if (done) setToast(done);
        return res;
      } catch (e) {
        setToast(e instanceof Error ? e.message : "Something went wrong");
        return null;
      } finally {
        setBusy(false);
      }
    },
    [livePost],
  );

  // wait for both, so the page (with its Kitchen login card) draws in one go
  if (!v || !kitchenLogin) return <KitchenSetupSkeleton error={live.error} />;

  const one = v.stations.length <= 1;
  const add = async () => {
    const n = name.trim();
    if (n.length < 2) return;
    if (await post({ action: "add-station", name: n, cook }, one ? `${n} added — now pick which categories it makes` : `${n} added`)) {
      setName("");
      setCook(true);
    }
  };

  return (
    <>
      <main className="flex min-w-0 flex-1 flex-col gap-5 overflow-y-auto py-6 pr-6 pl-9">
        <header className="rise shrink-0">
          <h1 className="text-[25px] leading-tight font-extrabold tracking-tight">Kitchen setup</h1>
          <p className="mt-1 text-[13.5px] font-medium text-muted">How orders reach your kitchen. Changes show on the kitchen screen straight away.</p>
        </header>

        {/* the kitchen screen's own sign-in (Shop ID + Kitchen PIN) */}
        <KitchenLoginCard initial={kitchenLogin} onToast={setToast} />

        {/* one kitchen, or separate sections */}
        <section data-tour="kitchen-mode" style={{ "--i": 2 } as CSSProperties} className="rise grid shrink-0 grid-cols-1 gap-4 lg:grid-cols-2">
          <ModeCard
            on={one}
            icon={<ChefHat className="size-6" />}
            title="One kitchen"
            text="Every order shows on one kitchen screen. No section tabs."
            onPick={() => !one && setConfirmOne(true)}
          >
            {confirmOne && !one && (
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl bg-[#fdf5e1] p-3 text-[12.5px] font-bold text-[#7a5600]">
                <span className="min-w-0 flex-1">All {v.stations.length} sections become one kitchen, and every category goes to it.</span>
                <button type="button" onClick={() => setConfirmOne(false)} className="h-9 rounded-full bg-white px-4 text-ink-text hover:bg-surface">
                  Keep sections
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    if (await post({ action: "one-kitchen" }, "Now one kitchen — every order on one screen")) setConfirmOne(false);
                  }}
                  className="h-9 rounded-full bg-ink px-4 text-white hover:bg-ink-soft disabled:opacity-60"
                >
                  Make it one kitchen
                </button>
              </div>
            )}
          </ModeCard>
          <ModeCard
            on={!one}
            icon={<Rows3 className="size-6" />}
            title={canSeparate ? "Separate sections" : "Separate sections (Premium)"}
            text={
              canSeparate
                ? "A chaat counter, a dessert counter, a juice bar … each with its own name, tab and tickets. Each marks ready only its own dishes."
                : "Upgrade to Premium to split your kitchen into separate sections (chaat, dessert, juice bar, etc.)."
            }
            onPick={() => {
              if (!canSeparate) {
                window.location.href = "/counter/subscription";
                return;
              }
              setConfirmOne(false);
              if (one) document.getElementById("new-section")?.focus();
            }}
          />
        </section>

        <section style={{ "--i": 3 } as CSSProperties} className={`rise grid min-h-0 grid-cols-1 gap-4 ${one ? "" : "xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"}`}>
          {/* the sections */}
          <div className="rounded-3xl bg-white p-5 shadow-soft">
            <h2 className="text-[17px] font-extrabold">{one ? "Your kitchen" : `Sections · ${v.stations.length}`}</h2>
            <p className="mt-0.5 text-[12.5px] font-semibold text-muted">
              {one ? "Rename it if you like. To split it, add a section below." : "Rename a section, or switch off cooking for one that only hands things out."}
            </p>
            <ul className="mt-3 space-y-2">
              {v.stations.map((s) => (
                <li key={s.id} className="rounded-2xl bg-surface p-3">
                  <div className="flex items-center gap-2">
                    <input
                      defaultValue={s.name}
                      key={s.name}
                      maxLength={24}
                      aria-label="Section name"
                      disabled={busy}
                      onBlur={(e) => {
                        const n = e.target.value.trim();
                        if (n === s.name) return;
                        if (n.length < 2) {
                          e.target.value = s.name;
                          return;
                        }
                        void post({ action: "edit-station", station: s.id, name: n }, "Name saved");
                      }}
                      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                      className="h-11 min-w-0 flex-1 rounded-xl bg-white px-3.5 text-[15px] font-extrabold outline-none focus:ring-2 focus:ring-leaf-500"
                    />
                    {!one && (
                      <button
                        type="button"
                        disabled={busy || s.categories > 0}
                        title={s.categories > 0 ? "Move its categories to another section first" : `Delete ${s.name}`}
                        aria-label={`Delete ${s.name}`}
                        onClick={() => void post({ action: "delete-station", station: s.id }, `${s.name} removed`)}
                        className="grid size-11 shrink-0 place-items-center rounded-full text-nonveg hover:bg-[#fdecea] disabled:opacity-30"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    )}
                  </div>
                  <div className="mt-2 flex items-center gap-2 px-1 text-[12px] font-semibold text-muted">
                    <span>{s.categories === 0 ? "No categories yet" : `${s.categories} ${s.categories === 1 ? "category" : "categories"}`}</span>
                    <span className="ml-auto">{s.cook ? "Cooks its dishes" : "No cooking — straight to Ready"}</span>
                    <Switch
                      on={s.cook}
                      disabled={busy}
                      label={`${s.name} cooks its dishes`}
                      onChange={(on) => void post({ action: "edit-station", station: s.id, cook: on }, on ? `${s.name} cooks its dishes` : `${s.name}: dishes go straight to Ready`)}
                    />
                  </div>
                </li>
              ))}
            </ul>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void add();
              }}
              className="mt-3 rounded-2xl border-2 border-dashed border-leaf-300 p-3"
            >
              <div className="flex items-center gap-2">
                <input
                  id="new-section"
                  value={name}
                  maxLength={24}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="New section, e.g. Dessert counter"
                  aria-label="New section name"
                  className="h-11 min-w-0 flex-1 rounded-xl bg-surface px-3.5 text-[14px] font-bold outline-none focus:bg-white focus:ring-2 focus:ring-leaf-500"
                />
                <button type="submit" disabled={busy || name.trim().length < 2} className="flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-ink px-5 text-[13.5px] font-extrabold text-white hover:bg-ink-soft disabled:opacity-50">
                  {busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} Add section
                </button>
              </div>
              <div className="mt-2 flex items-center gap-2 px-1 text-[12px] font-semibold text-muted">
                <span>{cook ? "Cooks its dishes" : "No cooking — dishes go straight to Ready (packed sweets, ice cream)"}</span>
                <Switch on={cook} onChange={setCook} label="New section cooks its dishes" />
              </div>
            </form>
          </div>

          {/* which section makes each category */}
          {!one && (
            <div className="rounded-3xl bg-white p-5 shadow-soft">
              <h2 className="text-[17px] font-extrabold">Who makes what</h2>
              <p className="mt-0.5 text-[12.5px] font-semibold text-muted">Pick the section for each menu category. Its dishes go to that section&apos;s tickets.</p>
              <ul className="mt-3 space-y-2">
                {v.categories.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-2 rounded-2xl bg-surface p-2.5 pl-4">
                    <b className="min-w-[110px] flex-1 truncate text-[14px] font-extrabold">{c.name}</b>
                    <span className="text-[11.5px] font-semibold text-muted">{c.items.length} {c.items.length === 1 ? "dish" : "dishes"}</span>
                    <div className="flex flex-wrap gap-1">
                      {v.stations.map((s) => {
                        const on = c.station === s.id;
                        return (
                          <button
                            key={s.id}
                            type="button"
                            disabled={busy || on}
                            aria-pressed={on}
                            onClick={() => void post({ action: "edit-category", id: c.id, name: c.name, station: s.id }, `${c.name} → ${s.name}`)}
                            className={`flex h-8 items-center gap-1 rounded-full px-3 text-[12px] font-bold ${on ? "bg-ink text-white" : "bg-white text-ink-text/70 hover:bg-line"}`}
                          >
                            {on && <Check className="size-3.5" />} {s.name}
                          </button>
                        );
                      })}
                    </div>
                  </li>
                ))}
                {v.categories.length === 0 && <li className="py-4 text-center text-[13px] font-semibold text-muted">No categories yet — add them on the Menu page.</li>}
              </ul>
            </div>
          )}
        </section>
      </main>

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            role="status"
            className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-ink px-5 py-3 text-[14px] font-bold text-white shadow-nav"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

function ModeCard({ on, icon, title, text, onPick, children }: { on: boolean; icon: React.ReactNode; title: string; text: string; onPick: () => void; children?: React.ReactNode }) {
  return (
    <div className={`rounded-3xl border-2 bg-white p-5 shadow-soft transition-colors ${on ? "border-leaf-500" : "border-transparent"}`}>
      <button type="button" aria-pressed={on} onClick={onPick} className="flex w-full items-start gap-3.5 text-left">
        <span className={`grid size-12 shrink-0 place-items-center rounded-2xl ${on ? "bg-leaf-500 text-white" : "bg-surface text-ink-text/70"}`}>{icon}</span>
        <span className="min-w-0 flex-1">
          <b className="flex items-center gap-2 text-[17px] font-extrabold">
            {title}
            {on && <span className="rounded-full bg-leaf-100 px-2 py-0.5 text-[11px] font-extrabold text-leaf-600">In use</span>}
          </b>
          <span className="mt-0.5 block text-[13px] font-semibold text-muted">{text}</span>
        </span>
        <span className={`mt-1 grid size-6 shrink-0 place-items-center rounded-full border-2 ${on ? "border-leaf-500 bg-leaf-500 text-white" : "border-ink-text/20"}`}>
          {on && <Check className="size-3.5" strokeWidth={3} />}
        </span>
      </button>
      {children}
    </div>
  );
}

function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (on: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`relative h-[22px] w-9 shrink-0 rounded-full transition disabled:opacity-50 ${on ? "bg-leaf-500" : "bg-[#e3e3df]"}`}
    >
      <span className={`absolute top-0.5 size-[18px] rounded-full bg-white shadow transition-all ${on ? "left-4" : "left-0.5"}`} />
    </button>
  );
}

/**
 * Loading state in the same shape as the page (header, Kitchen login card, the two mode cards,
 * the sections), so the real page takes its place without everything jumping around.
 */
function KitchenSetupSkeleton({ error }: { error?: string | null }) {
  return (
    <main aria-busy="true" className="flex min-w-0 flex-1 flex-col gap-5 overflow-y-auto py-6 pr-6 pl-9">
      <div className="shrink-0 space-y-2.5">
        <Skeleton className="h-7 w-56 rounded-xl" />
        <Skeleton className="h-4 w-[26rem] max-w-full rounded-lg" />
      </div>
      <Skeleton className="h-[288px] shrink-0" />
      <div className="grid shrink-0 grid-cols-1 gap-4 lg:grid-cols-2">
        <Skeleton className="h-[111px]" />
        <Skeleton className="h-[111px]" />
      </div>
      <Skeleton className="min-h-[220px] flex-1" />
      {error && (
        <p role="alert" className="fixed bottom-6 left-1/2 -translate-x-1/2 rounded-full bg-ink px-5 py-3 text-[13.5px] font-bold text-white shadow-nav">
          {error} — trying again…
        </p>
      )}
    </main>
  );
}
