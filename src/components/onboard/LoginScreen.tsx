"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { ArrowRight, ChefHat, Eye, EyeOff, Loader2, MonitorSmartphone } from "lucide-react";
import { daysLeftText, dayText, Field, inputCls, ShopMark, SidePanel, useHost, type TenantView } from "./kit";

type View = "counter" | "kitchen";

/**
 * Email + password sign-in for a registered restaurant.
 * On /login it picks Counter or Kitchen; inside the counter/kitchen gate (`inGate`) it just unlocks the screen.
 */
export function LoginScreen({
  tenant,
  notice,
  inGate = false,
  onSignedIn,
}: {
  tenant: TenantView | null;
  notice?: string | null;
  inGate?: boolean;
  onSignedIn: (r: { slug: string; view: View }) => void;
}) {
  const host = useHost();
  const [email, setEmail] = useState(() => {
    try {
      return sessionStorage.getItem("atriowings:new-login") ?? "";
    } catch {
      return "";
    }
  });
  const [justRegistered] = useState(() => {
    try {
      return Boolean(sessionStorage.getItem("atriowings:new-login"));
    } catch {
      return false;
    }
  });
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [show, setShow] = useState(false);
  const [view, setView] = useState<View>("counter");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forgot, setForgot] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/tenants/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password, remember }),
      });
      const json = (await res.json().catch(() => null)) as { error?: string; slug?: string } | null;
      if (!res.ok || !json?.slug) throw new Error(json?.error ?? "Couldn't sign in — try again");
      try {
        sessionStorage.removeItem("atriowings:new-login");
      } catch {
        /* ignore */
      }
      onSignedIn({ slug: json.slug, view });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't sign in");
      setPassword("");
      setBusy(false);
    }
  };

  const trial = tenant?.status === "trial" && tenant.trialDaysLeft !== null && !tenant.locked;
  const name = tenant?.name ?? "Sign in to your restaurant";

  return (
    <div className="flex min-h-dvh bg-[radial-gradient(1200px_640px_at_55%_45%,#fff_0%,var(--color-backdrop)_72%)] text-ink-text">
      <SidePanel
        title={
          <>
            Welcome
            <br />
            <em>back.</em>
          </>
        }
        lead="Sign in with the email and password you made when you registered. The same login works on the counter PC and the kitchen screen. Guests don't need it — they order by scanning the table QR on their own phones."
        card={
          trial && tenant.planExpiresAt
            ? { title: `Free trial · ${daysLeftText(tenant.trialDaysLeft!)}`, text: `Ends on ${dayText(tenant.planExpiresAt)}. Choose a plan any time from the trial button on the counter.` }
            : undefined
        }
      />
      <main className="grid flex-1 place-items-center px-5 py-8">
        <motion.section
          initial={{ opacity: 0, y: 22, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          className="w-full max-w-[470px] rounded-[32px] border border-white bg-white/95 p-[34px] shadow-soft"
        >
          <div className="flex flex-col items-center text-center">
            {tenant ? <ShopMark name={tenant.name} logo={tenant.logo} /> : <ShopMark name="Atriowings" />}
            <h2 className="mt-3.5 text-[24px] font-extrabold tracking-[-0.4px]">{name}</h2>
            {tenant && <p className="mt-0.5 font-mono text-[12.5px] font-semibold text-muted">{host ? `${host}/r/${tenant.slug}` : `/r/${tenant.slug}`}</p>}
            {trial && <span className="mt-2.5 rounded-full bg-[#fcf3dd] px-2.5 py-[3px] text-[11px] font-extrabold text-[#b7791f]">Free trial · {daysLeftText(tenant.trialDaysLeft!)}</span>}
            {tenant?.locked && <span className="mt-2.5 rounded-full bg-[#fdecea] px-2.5 py-[3px] text-[11px] font-extrabold text-nonveg">Free trial ended — sign in to choose a plan</span>}
          </div>

          {justRegistered && !error && (
            <p className="mt-5 rounded-[14px] bg-leaf-50 px-3 py-2.5 text-center text-[12px] font-bold text-leaf-600">Your restaurant is ready. Sign in with the password you just made.</p>
          )}
          {notice && !justRegistered && <p className="mt-5 rounded-[14px] bg-[#fdecea] px-3 py-2.5 text-center text-[12px] font-bold text-nonveg">{notice}</p>}

          <form onSubmit={submit} className="mt-6">
            <Field label="Email">
              <input required type="email" autoComplete="email" autoFocus={!email} value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} />
            </Field>
            <Field label="Password">
              <span className="relative block">
                <input
                  required
                  type={show ? "text" : "password"}
                  autoComplete="current-password"
                  autoFocus={Boolean(email)}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={`${inputCls} pr-11`}
                />
                <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"} className="absolute right-3 top-[19px] text-muted hover:text-ink-text">
                  {show ? <EyeOff className="size-[17px]" /> : <Eye className="size-[17px]" />}
                </button>
              </span>
            </Field>
            <div className="mb-[18px] mt-1 flex items-center justify-between gap-3 text-[12.5px] font-bold">
              <label className="flex cursor-pointer items-center gap-2">
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="size-[18px] accent-leaf-500" />
                Keep me signed in on this device
              </label>
              <button type="button" onClick={() => setForgot((v) => !v)} className="whitespace-nowrap font-extrabold text-leaf-600 hover:underline">
                Forgot password?
              </button>
            </div>
            {forgot && (
              <p className="-mt-2 mb-4 rounded-[14px] bg-surface px-3 py-2.5 text-[12px] font-semibold leading-normal text-muted">
                Call or message Atriowings support from the email you registered with — we&apos;ll set a new password for you. (Email reset is coming soon.)
              </p>
            )}
            {error && (
              <p role="alert" className="mb-3 animate-[pop-in_.35s_backwards] rounded-[14px] bg-[#fdecea] px-3 py-2.5 text-[12px] font-bold text-nonveg">
                {error}
              </p>
            )}
            <button type="submit" disabled={busy} className="flex h-[50px] w-full items-center justify-center gap-2 rounded-full bg-ink text-[14.5px] font-extrabold text-white hover:bg-ink-soft hover:shadow-nav disabled:opacity-60">
              {busy ? <Loader2 className="size-5 animate-spin" /> : <>Sign in <ArrowRight className="size-[18px]" /></>}
            </button>
          </form>

          {!inGate && (
            <div className="mt-5 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Open after signing in">
              {(
                [
                  ["counter", "Counter", MonitorSmartphone],
                  ["kitchen", "Kitchen", ChefHat],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={view === id}
                  onClick={() => setView(id)}
                  className={`rounded-2xl p-2.5 text-center text-[11.5px] font-extrabold ring-2 transition-colors ${view === id ? "bg-leaf-50 ring-leaf-500" : "bg-surface ring-transparent hover:bg-leaf-50"}`}
                >
                  <Icon className="mx-auto mb-1 size-[18px] text-leaf-600" />
                  {label}
                </button>
              ))}
            </div>
          )}
          <div className="mt-4 text-center text-[12px] font-semibold text-muted">
            Not your restaurant?{" "}
            <Link href="/register" className="font-extrabold text-ink-text hover:underline">
              Register a new one
            </Link>
          </div>
        </motion.section>
      </main>
    </div>
  );
}
