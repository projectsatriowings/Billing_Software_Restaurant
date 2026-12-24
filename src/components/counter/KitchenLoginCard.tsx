"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { Check, Copy, Eye, EyeOff, KeyRound, LogOut, MonitorPlay } from "lucide-react";

export type KitchenLoginView = { available: boolean; shopId: string | null; pinSet: boolean; updatedAt: number | null };
type View = KitchenLoginView;

/**
 * Loads what the Kitchen login card shows. The Kitchen setup page waits for it together with its
 * own data, so the card is there from the first frame instead of popping in a moment later.
 */
export function useKitchenLogin(): KitchenLoginView | null {
  const [v, setV] = useState<KitchenLoginView | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/counter/kitchen-login", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<KitchenLoginView>) : null))
      .then((d) => alive && setV(d ?? { available: false, shopId: null, pinSet: false, updatedAt: null }))
      .catch(() => alive && setV({ available: false, shopId: null, pinSet: false, updatedAt: null }));
    return () => {
      alive = false;
    };
  }, []);
  return v;
}

const when = (ms: number) => new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/**
 * Counter → Kitchen setup: the kitchen screen's own sign-in. The owner makes a Kitchen PIN here;
 * kitchen staff sign in with the Shop ID + that PIN, which opens only the kitchen screen.
 */
export function KitchenLoginCard({ initial, onToast }: { initial: KitchenLoginView; onToast: (text: string) => void }) {
  const [v, setV] = useState<View>(initial);
  const [editing, setEditing] = useState(false);
  const [pin, setPin] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  if (!v.available) return null; // demo store / PIN-only shops: one staff PIN for both screens

  const send = async (payload: Record<string, unknown>, done: string) => {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/counter/kitchen-login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const d = (await r.json()) as View & { error?: string };
      if (!r.ok) throw new Error(d.error || "Couldn't save");
      setV(d);
      onToast(done);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const savePin = async () => {
    if (!/^\d{4,6}$/.test(pin)) return setError("The Kitchen PIN should be 4–6 digits");
    if (await send({ action: "set-pin", pin }, v.pinSet ? "Kitchen PIN changed — kitchen screens sign in again" : "Kitchen PIN made — kitchen staff can sign in now")) {
      setPin("");
      setShow(false);
      setEditing(false);
    }
  };

  const copy = () => {
    if (!v.shopId) return;
    void navigator.clipboard?.writeText(v.shopId).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  const form = !v.pinSet || editing;

  return (
    <section data-tour="kitchen-login" style={{ "--i": 1 } as CSSProperties} className="rise shrink-0 rounded-3xl bg-white p-5 shadow-soft">
      <div className="flex flex-wrap items-start gap-3.5">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-leaf-500 text-white">
          <KeyRound className="size-6" />
        </span>
        <div className="min-w-0 flex-1">
          <b className="flex items-center gap-2 text-[17px] font-extrabold">
            Kitchen login
            {v.pinSet ? (
              <span className="rounded-full bg-leaf-100 px-2 py-0.5 text-[11px] font-extrabold text-leaf-600">On</span>
            ) : (
              <span className="rounded-full bg-[#fdf5e1] px-2 py-0.5 text-[11px] font-extrabold text-[#7a5600]">Not made yet</span>
            )}
          </b>
          <p className="mt-0.5 text-[13px] font-semibold text-muted">
            Kitchen staff sign in with the Shop ID and a Kitchen PIN — it opens only the kitchen screen, never bills, reports or settings. Your own email
            and password open the counter.
          </p>
        </div>
        {v.shopId && (
          <a
            href={`/r/${v.shopId}/kitchen`}
            target="_blank"
            rel="noreferrer"
            className="flex h-10 items-center gap-2 rounded-full border border-ink-text/10 bg-white px-4 text-[13px] font-bold hover:bg-surface"
          >
            <MonitorPlay className="size-4" /> Open kitchen screen
          </a>
        )}
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <div className="rounded-2xl bg-surface p-4">
          <small className="text-[11.5px] font-bold tracking-wide text-muted uppercase">Shop ID</small>
          <div className="mt-1 flex items-center gap-2">
            <b className="min-w-0 flex-1 truncate font-mono text-[17px]">{v.shopId}</b>
            <button type="button" onClick={copy} className="flex h-9 items-center gap-1.5 rounded-full bg-white px-3 text-[12.5px] font-bold hover:bg-white/70">
              {copied ? <Check className="size-4 text-leaf-600" /> : <Copy className="size-4" />} {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <p className="mt-1 text-[12px] font-semibold text-muted">Same as your web address — staff type it once on each kitchen screen.</p>
        </div>

        <div className="rounded-2xl bg-surface p-4">
          <small className="text-[11.5px] font-bold tracking-wide text-muted uppercase">Kitchen PIN</small>
          {form ? (
            <form
              className="mt-1"
              onSubmit={(e) => {
                e.preventDefault();
                void savePin();
              }}
            >
              <div className="flex items-center gap-2">
                <label className="relative min-w-0 flex-1">
                  <span className="sr-only">{v.pinSet ? "New Kitchen PIN" : "Kitchen PIN"}</span>
                  <input
                    type={show ? "text" : "password"}
                    inputMode="numeric"
                    autoComplete="new-password"
                    maxLength={6}
                    value={pin}
                    onChange={(e) => {
                      setPin(e.target.value.replace(/\D/g, "").slice(0, 6));
                      setError(null);
                    }}
                    placeholder="4–6 digits"
                    className="h-10 w-full rounded-full bg-white pr-10 pl-4 font-mono text-[16px] tracking-[0.3em] outline-none focus:ring-2 focus:ring-leaf-500"
                  />
                  <button
                    type="button"
                    aria-label={show ? "Hide PIN" : "Show PIN"}
                    onClick={() => setShow((s) => !s)}
                    className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded-full text-muted hover:bg-surface"
                  >
                    {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </label>
                <button type="submit" disabled={busy || pin.length < 4} className="h-10 rounded-full bg-ink px-4 text-[13px] font-bold text-white hover:bg-ink-soft disabled:opacity-50">
                  {v.pinSet ? "Save" : "Make PIN"}
                </button>
                {v.pinSet && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(false);
                      setPin("");
                      setError(null);
                    }}
                    className="h-10 rounded-full px-3 text-[13px] font-bold text-muted hover:bg-white"
                  >
                    Cancel
                  </button>
                )}
              </div>
              <p className="mt-1 text-[12px] font-semibold text-muted">
                {v.pinSet ? "Changing it signs every kitchen screen out." : "Tell it only to your kitchen staff. It's stored scrambled — nobody can read it back."}
              </p>
            </form>
          ) : (
            <>
              <div className="mt-1 flex items-center gap-2">
                <b className="min-w-0 flex-1 font-mono text-[17px] tracking-[0.3em]">••••</b>
                <button type="button" onClick={() => setEditing(true)} className="flex h-9 items-center gap-1.5 rounded-full bg-white px-3 text-[12.5px] font-bold hover:bg-white/70">
                  <KeyRound className="size-4" /> Change PIN
                </button>
              </div>
              <p className="mt-1 text-[12px] font-semibold text-muted">
                {v.updatedAt ? `Made on ${when(v.updatedAt)}. ` : ""}Forgot it? Make a new one — the old one stops working.
              </p>
            </>
          )}
        </div>
      </div>

      {error && <p role="alert" className="mt-3 rounded-2xl bg-[#fdecea] px-4 py-2.5 text-[13px] font-bold text-[#b3261e]">{error}</p>}

      {v.pinSet && !editing && (
        <div className="mt-3 flex justify-end">
          <button
            type="button"
            disabled={busy}
            onClick={() => void send({ action: "sign-out-all" }, "Every kitchen screen is signed out")}
            className="flex h-9 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-bold text-muted hover:bg-surface hover:text-ink-text disabled:opacity-50"
          >
            <LogOut className="size-4" /> Sign out all kitchen screens
          </button>
        </div>
      )}
    </section>
  );
}
