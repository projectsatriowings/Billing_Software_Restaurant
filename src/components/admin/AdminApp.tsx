"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "motion/react";
import { Database, Eye, EyeOff, Loader2, Shield } from "lucide-react";
import type { AdminOverview } from "@/lib/admin-types";
import { AdminConsole } from "./AdminConsole";

export function AdminApp() {
  const [auth, setAuth] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    void fetch("/api/admin/auth", { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { authenticated: boolean }) => alive && setAuth(Boolean(d.authenticated)))
      .catch(() => alive && setAuth(false));
    return () => {
      alive = false;
    };
  }, []);

  if (auth === null) {
    return (
      <div className="grid h-dvh place-items-center bg-backdrop">
        <Loader2 className="size-8 animate-spin text-muted" />
      </div>
    );
  }

  return auth ? (
    <AdminDashboard onSignedOut={() => setAuth(false)} />
  ) : (
    <AdminLogin onDone={() => setAuth(true)} />
  );
}

/* ------------------------------------------------------------------ */
/* Login Screen                                                        */
/* ------------------------------------------------------------------ */

function AdminLogin({ onDone }: { onDone: () => void }) {
  const [id, setId] = useState("");
  const [password, setPassword] = useState("");
  const [reveal, setReveal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id.trim() || !password) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/auth", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: id.trim(), password }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error ?? "Invalid admin ID or password");
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-dvh place-items-center bg-backdrop p-6 text-ink">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-[420px] rounded-[32px] bg-white p-8 shadow-lift"
      >
        <div className="mx-auto grid size-16 place-items-center rounded-2xl bg-ink text-white">
          <Shield className="size-8" />
        </div>
        <h1 className="mt-4 text-center text-[24px] font-extrabold tracking-tight">Super Admin</h1>
        <p className="mt-1 text-center text-[13px] font-semibold text-muted">
          Sign in to manage restaurant clients, plans, and databases
        </p>

        <form onSubmit={(e) => void submit(e)} className="mt-6 space-y-4">
          <label className="block">
            <span className="text-[12.5px] font-bold text-muted">Admin ID</span>
            <input
              required
              autoFocus
              value={id}
              onChange={(e) => setId(e.target.value)}
              placeholder="admin"
              autoComplete="username"
              className="mt-1 h-12 w-full rounded-2xl bg-surface px-4 text-[14.5px] font-bold outline-none focus:bg-white focus:ring-2 focus:ring-ink"
            />
          </label>

          <label className="block">
            <span className="text-[12.5px] font-bold text-muted">Password</span>
            <div className="relative mt-1">
              <input
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                type={reveal ? "text" : "password"}
                placeholder="••••••••"
                autoComplete="current-password"
                className="h-12 w-full rounded-2xl bg-surface pr-12 pl-4 text-[14.5px] font-bold outline-none focus:bg-white focus:ring-2 focus:ring-ink"
              />
              <button
                type="button"
                onClick={() => setReveal((r) => !r)}
                aria-label={reveal ? "Hide password" : "Show password"}
                className="absolute top-1.5 right-1.5 grid size-9 place-items-center rounded-full hover:bg-line"
              >
                {reveal ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
          </label>

          {error && <p className="rounded-2xl bg-[#fdecea] px-4 py-2.5 text-center text-[12.5px] font-bold text-nonveg">{error}</p>}

          <button
            type="submit"
            disabled={busy || !id.trim() || !password}
            className="flex h-13 w-full items-center justify-center gap-2 rounded-full bg-ink text-[15px] font-extrabold text-white hover:bg-ink-soft disabled:opacity-45"
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Shield className="size-4" />}
            {busy ? "Signing in…" : "Open Admin Dashboard"}
          </button>
        </form>
      </motion.div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Dashboard: loads the overview, then hands over to the console        */
/* ------------------------------------------------------------------ */

function AdminDashboard({ onSignedOut }: { onSignedOut: () => void }) {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchOverview = useCallback(async () => {
    const res = await fetch("/api/admin/overview", { cache: "no-store" });
    if (res.status === 401) {
      onSignedOut();
      return null;
    }
    const json = await res.json().catch(() => null);
    if (!res.ok) throw new Error(json?.error ?? "Could not load the dashboard");
    return json as AdminOverview;
  }, [onSignedOut]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const o = await fetchOverview();
      if (o) setOverview(o);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the dashboard");
    } finally {
      setLoading(false);
    }
  }, [fetchOverview]);

  useEffect(() => {
    let alive = true;
    fetchOverview()
      .then((o) => alive && o && setOverview(o))
      .catch((e) => alive && setError(e instanceof Error ? e.message : "Could not load the dashboard"))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [fetchOverview]);

  if (overview) return <AdminConsole overview={overview} onSignedOut={onSignedOut} onReload={() => void load()} />;

  if (error && !loading) {
    return (
      <div className="grid min-h-dvh place-items-center bg-backdrop p-6 text-ink">
        <div className="w-full max-w-[460px] rounded-3xl bg-white p-10 text-center shadow-soft">
          <Database className="mx-auto size-10 text-nonveg" />
          <p className="mt-3 text-[17px] font-extrabold">Couldn&apos;t load your clients</p>
          <p className="mx-auto mt-1 max-w-[440px] text-[13px] font-semibold text-muted">{error}</p>
          <button type="button" onClick={() => void load()} className="mt-5 h-11 rounded-full bg-ink px-6 text-[13.5px] font-extrabold text-white hover:bg-ink-soft">
            Try again
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="grid h-dvh place-items-center bg-backdrop">
      <span className="flex items-center gap-2.5 text-[13px] font-bold text-muted">
        <Loader2 className="size-6 animate-spin" /> Loading the console…
      </span>
    </div>
  );
}
