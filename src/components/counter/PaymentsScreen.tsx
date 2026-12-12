"use client";

import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Banknote, Bluetooth, Check, CreditCard, Eye, EyeOff, FlaskConical, Landmark, Loader2, Plug, ShieldCheck, Smartphone, Unplug, Usb, Wifi } from "lucide-react";
import QRCode from "qrcode";
import { UpiQr } from "@/components/UpiQr";
import type { PayMethod } from "@/lib/api-types";
import { DEFAULT_POS, POS_CONNECTIONS, POS_PROVIDERS, UPI_ID, posProviderLabel, type PaymentSettings, type PosConnection, type PosDeviceSettings, type PosProvider } from "@/lib/payments";
import { wifiQrPayload } from "@/lib/restaurant";
import { useLive } from "@/lib/use-live";
import type { ShopSettingsView, WifiSettings } from "@/server/shop";
import { PageSkeleton, useCounterSignOut, useUnsavedGuard } from "./CounterShell";

const METHOD_ROWS: { id: PayMethod; label: string; where: string; Icon: typeof Smartphone }[] = [
  { id: "upi", label: "UPI", where: "Straight to the bank account linked to your UPI ID", Icon: Smartphone },
  { id: "card", label: "Card", where: "Through your own card machine, to its account", Icon: CreditCard },
  { id: "cash", label: "Cash", where: "Collected at the counter", Icon: Banknote },
];

/** Counter → Payments & Wi-Fi: where guests' money goes, which ways the shop takes it, and the guest Wi-Fi. */
export function PaymentsScreen() {
  const onSignedOut = useCounterSignOut();
  const live = useLive<ShopSettingsView>("/api/counter/settings", 15000);
  const v = live.data;
  const livePost = live.post;
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (live.error === "Staff only") onSignedOut();
  }, [live.error, onSignedOut]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(id);
  }, [toast]);

  const post = useCallback(
    async (payload: Record<string, unknown>, done: string) => {
      try {
        await livePost("/api/counter/settings", payload);
        setToast(done);
        return true;
      } catch (e) {
        setToast(e instanceof Error ? e.message : "Something went wrong");
        return false;
      }
    },
    [livePost],
  );

  if (!v) return <PageSkeleton error={live.error} cards={2} tiles={2} />;

  return (
    <>
      <main className="flex min-w-0 flex-1 flex-col gap-5 overflow-y-auto py-6 pr-6 pl-9">
        <header className="rise shrink-0">
          <h1 className="text-[25px] leading-tight font-extrabold tracking-tight">Payments &amp; Wi-Fi</h1>
          <p className="mt-1 text-[13.5px] font-medium text-muted">Where guests&apos; money goes, the ways you take it, and the Wi-Fi guests see.</p>
        </header>
        {/* Payments and the POS machine side by side (same height), Guest Wi-Fi across the full width below */}
        <div className="grid grid-cols-1 items-stretch gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <PaymentsForm initial={v.payments} shopName={v.shopName} post={post} />
          <PosDeviceCard initial={v.payments.pos ?? DEFAULT_POS} cardEnabled={v.payments.methods.card} post={post} />
          <div className="xl:col-span-2">
            <WifiForm initial={v.wifi} post={post} />
          </div>
        </div>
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

/* ---------------------------- payments ---------------------------- */

function PaymentsForm({ initial, shopName, post }: { initial: PaymentSettings; shopName: string; post: (p: Record<string, unknown>, done: string) => Promise<boolean> }) {
  const [p, setP] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(p) !== JSON.stringify(saved);
  useUnsavedGuard(dirty);
  const upiOk = UPI_ID.test(p.upiId.trim());
  const upiError = p.upiId.trim() && !upiOk ? "Looks like name@bank — e.g. yourshop@okhdfcbank" : null;
  const needsUpi = p.live && p.methods.upi && !upiOk;
  const noMethod = !p.methods.upi && !p.methods.card && !p.methods.cash;

  const save = async () => {
    setBusy(true);
    const next = { ...p, upiId: p.upiId.trim(), payeeName: p.payeeName.trim() };
    if (await post({ action: "save-payments", payments: next }, next.live ? "Saved — real payments are on" : "Saved — test mode")) {
      setP(next);
      setSaved(next);
    }
    setBusy(false);
  };

  return (
    <section data-tour="payments" style={{ "--i": 1 } as CSSProperties} className="rise flex flex-col rounded-3xl bg-white p-6 shadow-soft">
      <h2 className="text-[18px] font-extrabold">Payments</h2>

      {/* test or real */}
      <div className="mt-4 grid grid-cols-2 gap-2 rounded-2xl bg-surface p-1.5">
        {[
          { live: false, label: "Test mode", sub: "Demo payments, no money moves", Icon: FlaskConical },
          { live: true, label: "Real payments", sub: "Guests pay you; the counter confirms", Icon: ShieldCheck },
        ].map((o) => {
          const on = p.live === o.live;
          return (
            <button
              key={o.label}
              type="button"
              aria-pressed={on}
              onClick={() => setP({ ...p, live: o.live })}
              className={`relative flex items-center gap-3 rounded-xl p-3 text-left ${on ? "" : "hover:bg-white/60"}`}
            >
              {on && <motion.span layoutId="pay-mode-pill" transition={{ type: "spring", stiffness: 500, damping: 36 }} className="absolute inset-0 rounded-xl bg-white shadow-soft" />}
              <span className={`relative grid size-10 shrink-0 place-items-center rounded-xl ${on ? (o.live ? "bg-leaf-500 text-white" : "bg-ink text-white") : "bg-white text-ink-text/60"}`}>
                <o.Icon className="size-5" />
              </span>
              <span className="relative min-w-0">
                <b className="block text-[14.5px] font-extrabold">{o.label}</b>
                <span className="block text-[12px] font-semibold text-muted">{o.sub}</span>
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-2.5 text-[12.5px] font-semibold text-muted">
        {p.live
          ? "Guests pay with UPI to your UPI ID, or by card / cash to the waiter. They tell the counter, and staff mark the bill paid once the money arrives."
          : "Paying marks the bill paid at once, but no money moves — for trying the app out. Bills say “test mode”."}
      </p>

      {/* UPI */}
      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field
          label="Your UPI ID"
          hint={upiError ?? (!p.upiId.trim() ? "Add your UPI ID to accept UPI payments." : "Guests' UPI payments go to the bank account linked to it")}
          error={Boolean(upiError) || needsUpi}
        >
          <input
            value={p.upiId}
            onChange={(e) => setP({ ...p, upiId: e.target.value })}
            placeholder="yourshop@bank"
            autoComplete="off"
            spellCheck={false}
            maxLength={100}
            className="h-12 w-full rounded-2xl bg-surface px-4 font-mono text-[14.5px] font-bold outline-none placeholder:font-sans placeholder:font-semibold placeholder:text-[#b5b5b0] focus:bg-white focus:ring-2 focus:ring-leaf-500"
          />
        </Field>
        <Field label="Name guests see in their UPI app" hint="Usually the shop name on your bank account">
          <input
            value={p.payeeName}
            onChange={(e) => setP({ ...p, payeeName: e.target.value })}
            placeholder="e.g. Your shop name"
            maxLength={50}
            className="h-12 w-full rounded-2xl bg-surface px-4 text-[14.5px] font-bold outline-none placeholder:font-semibold placeholder:text-[#b5b5b0] focus:bg-white focus:ring-2 focus:ring-leaf-500"
          />
        </Field>
      </div>

      {/* ways to pay */}
      <h3 className="mt-5 text-[13px] font-extrabold text-ink-text/70">Ways you take money</h3>
      <ul className="mt-2 space-y-2">
        {METHOD_ROWS.map(({ id, label, where, Icon }) => {
          const cardHint =
            id === "card" && initial.pos?.connected
              ? `Connected: ${initial.pos.deviceName || posProviderLabel(initial.pos.provider)} · TID ${initial.pos.terminalId}`
              : id === "upi" && !upiOk
                ? "Add your UPI ID above to accept UPI payments"
                : where;
          const blockedLiveUpi = id === "upi" && p.live && !upiOk;
          return (
            <li key={id} className="flex items-center gap-3 rounded-2xl bg-surface px-3 py-2.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white">
                <Icon className="size-[18px]" />
              </span>
              <span className="min-w-0 flex-1">
                <b className="block text-[14px] font-extrabold">{label}</b>
                <span className={`block truncate text-[12px] font-semibold ${id === "upi" && needsUpi ? "text-nonveg" : "text-muted"}`}>{cardHint}</span>
              </span>
              <Switch
                on={blockedLiveUpi ? false : p.methods[id]}
                label={`Take ${label}`}
                onChange={(on) => {
                  if (blockedLiveUpi && on) return;
                  setP({ ...p, methods: { ...p.methods, [id]: on } });
                }}
              />
            </li>
          );
        })}
      </ul>

      <div className="mt-4 flex items-start gap-3 rounded-2xl bg-leaf-50 p-3.5 text-[12.5px] font-semibold text-ink-text/75">
        <Landmark className="mt-0.5 size-[18px] shrink-0 text-leaf-600" />
        <p>
          <b className="font-extrabold text-ink-text">Your bank details stay with your bank.</b> The app never asks for your account number or IFSC: UPI needs
          only the UPI ID. For payments that confirm themselves, a payment gateway (Razorpay, Cashfree …) can be added later — its account holds your bank details.
        </p>
      </div>

      {upiOk && p.methods.upi && (
        <div className="mt-4 flex items-center gap-4 rounded-2xl border-2 border-dashed border-leaf-300 p-3">
          <UpiQr payments={{ ...p, upiId: p.upiId.trim() }} amount={100} note={`${shopName} test`} className="size-28" />
          <p className="text-[12.5px] font-semibold text-muted">
            <b className="block text-[13.5px] font-extrabold text-ink-text">What guests scan</b>
            A sample ₹100 bill to <span className="font-mono text-ink-text">{p.upiId.trim()}</span>. Guests see this on their bill with the exact amount,
            and the counter can show it too. Scan it with your own UPI app to check the name — then cancel without paying.
          </p>
        </div>
      )}

      <div className="mt-auto flex items-center gap-3 pt-5">
        <p className={`min-w-0 flex-1 text-[12px] font-bold ${needsUpi || noMethod ? "text-nonveg" : "text-muted"}`}>
          {noMethod ? "Keep at least one way to pay." : needsUpi ? "Add a valid UPI ID (or switch UPI off) to take real payments." : dirty ? "Changes not saved yet" : "Saved"}
        </p>
        <button
          type="button"
          disabled={busy || !dirty || needsUpi || noMethod || Boolean(upiError)}
          onClick={() => void save()}
          className="flex h-12 shrink-0 items-center gap-2 rounded-full bg-ink px-6 text-[14.5px] font-extrabold text-white hover:bg-ink-soft disabled:opacity-40"
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Save payments
        </button>
      </div>
    </section>
  );
}

/* ---------------------------- POS machine --------------------------- */

function PosDeviceCard({ initial, cardEnabled, post }: { initial: PosDeviceSettings; cardEnabled: boolean; post: (p: Record<string, unknown>, done: string) => Promise<boolean> }) {
  const [pos, setPos] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);

  const tidOk = /^[a-zA-Z0-9_-]{3,24}$/.test(pos.terminalId.trim());
  const hostOk = pos.connection !== "wifi" || Boolean(pos.host.trim());
  const canConnect = tidOk && hostOk;
  const dirty =
    pos.provider !== saved.provider ||
    pos.deviceName.trim() !== saved.deviceName.trim() ||
    pos.terminalId.trim() !== saved.terminalId.trim() ||
    pos.connection !== saved.connection ||
    pos.host.trim() !== saved.host.trim();
  useUnsavedGuard(dirty);

  const connIcon = (c: PosConnection) => {
    if (c === "wifi") return <Wifi className="size-3.5" />;
    if (c === "bluetooth") return <Bluetooth className="size-3.5" />;
    if (c === "usb") return <Usb className="size-3.5" />;
    return <CreditCard className="size-3.5" />;
  };

  const connect = async () => {
    setBusy(true);
    const next: PosDeviceSettings = {
      ...pos,
      connected: true,
      deviceName: pos.deviceName.trim() || `${posProviderLabel(pos.provider)} POS`,
      terminalId: pos.terminalId.trim(),
      host: pos.host.trim(),
    };
    if (await post({ action: "save-pos", pos: next }, `POS connected — ${next.deviceName} (TID ${next.terminalId})`)) {
      setPos(next);
      setSaved(next);
    }
    setBusy(false);
  };

  const disconnect = async () => {
    setBusy(true);
    const next: PosDeviceSettings = { ...pos, connected: false };
    if (await post({ action: "save-pos", pos: next }, "POS device disconnected")) {
      setPos(next);
      setSaved(next);
    }
    setBusy(false);
  };

  return (
    <section style={{ "--i": 2 } as CSSProperties} className="rise flex flex-col rounded-3xl bg-white p-6 shadow-soft">
      <div className="flex items-center gap-3">
        <span className={`grid size-10 shrink-0 place-items-center rounded-2xl ${saved.connected ? "bg-leaf-100 text-leaf-600" : "bg-surface text-ink-text/60"}`}>
          <CreditCard className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[18px] font-extrabold">POS Card Machine</h2>
          <p className="text-[12px] font-semibold text-muted">
            {saved.connected
              ? `Paired with ${saved.deviceName || posProviderLabel(saved.provider)} · TID ${saved.terminalId}`
              : "Connect your shop's EDC / card machine for card sales"}
          </p>
        </div>
        <span
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-extrabold ${
            saved.connected ? "bg-leaf-100 text-leaf-600" : "bg-surface text-muted"
          }`}
        >
          <span className={`size-2 rounded-full ${saved.connected ? "bg-leaf-500 animate-pulse-dot" : "bg-muted/50"}`} />
          {saved.connected ? "Connected" : "Not connected"}
        </span>
      </div>

      {!cardEnabled && (
        <p className="mt-3 rounded-2xl bg-butter px-3.5 py-2.5 text-[12px] font-semibold text-ink-text/80">
          Card payments are currently switched off in Payments — turn on Card to use this POS at checkout.
        </p>
      )}

      <div className="mt-4 space-y-3">
        <div>
          <span className="text-[12.5px] font-bold text-muted">POS provider</span>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {POS_PROVIDERS.map((pr) => {
              const on = pos.provider === pr.id;
              return (
                <button
                  key={pr.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setPos({ ...pos, provider: pr.id as PosProvider })}
                  className={`h-9 rounded-full px-3.5 text-[12.5px] font-bold transition ${
                    on ? "bg-ink text-white" : "bg-surface text-ink-text/75 hover:bg-leaf-50"
                  }`}
                >
                  {pr.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <span className="text-[12.5px] font-bold text-muted">Connection</span>
          <div className="mt-1.5 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {POS_CONNECTIONS.map((c) => {
              const on = pos.connection === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setPos({ ...pos, connection: c.id })}
                  className={`flex h-9 items-center justify-center gap-1.5 rounded-xl text-[12px] font-bold transition ${
                    on ? "bg-ink text-white" : "bg-surface text-ink-text/75 hover:bg-leaf-50"
                  }`}
                >
                  {connIcon(c.id)} {c.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Device name">
            <input
              value={pos.deviceName}
              onChange={(e) => setPos({ ...pos, deviceName: e.target.value })}
              placeholder="Counter EDC #1"
              maxLength={40}
              className="h-11 w-full rounded-2xl bg-surface px-4 text-[14px] font-bold outline-none focus:bg-white focus:ring-2 focus:ring-leaf-500"
            />
          </Field>
          <Field label="Terminal ID (TID)" hint={pos.terminalId.trim() && !tidOk ? "3–24 letters or digits" : "Printed on your POS slip"} error={Boolean(pos.terminalId.trim() && !tidOk)}>
            <input
              value={pos.terminalId}
              onChange={(e) => setPos({ ...pos, terminalId: e.target.value })}
              placeholder="PL482910"
              maxLength={24}
              spellCheck={false}
              className="h-11 w-full rounded-2xl bg-surface px-4 font-mono text-[14px] font-bold outline-none focus:bg-white focus:ring-2 focus:ring-leaf-500"
            />
          </Field>
        </div>

        {pos.connection === "wifi" && (
          <Field label="POS local IP / port" hint="Same Wi-Fi / LAN as the counter (e.g. 192.168.1.45:8080)">
            <input
              value={pos.host}
              onChange={(e) => setPos({ ...pos, host: e.target.value })}
              placeholder="192.168.1.45:8080"
              maxLength={64}
              spellCheck={false}
              className="h-11 w-full rounded-2xl bg-surface px-4 font-mono text-[14px] font-bold outline-none focus:bg-white focus:ring-2 focus:ring-leaf-500"
            />
          </Field>
        )}
      </div>

      {/* grows when the card is stretched next to Payments, keeping the note and button at the bottom */}
      <div aria-hidden="true" className="min-h-3 flex-1" />
      <div className="rounded-2xl bg-surface p-3.5">
        <p className="text-[12px] font-extrabold text-ink-text/80">How card payments work once connected</p>
        <ol className="mt-2 space-y-2">
          {[
            <>The counter or takeaway sends the exact bill total to this POS</>,
            <>The guest taps, inserts or swipes the card on the machine</>,
            <>
              The card amount is recorded in <b>Today&apos;s sales</b> &amp; <b>Reports</b>
            </>,
          ].map((text, i) => (
            <li key={i} className="flex items-start gap-2.5 text-[12px] font-semibold text-ink-text/70">
              <span className="grid size-5 shrink-0 place-items-center rounded-full bg-white text-[10.5px] font-extrabold text-ink-text">{i + 1}</span>
              <span className="pt-0.5">{text}</span>
            </li>
          ))}
        </ol>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2.5">
        {saved.connected && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void disconnect()}
            className="flex h-11 items-center gap-1.5 rounded-full bg-surface px-4 text-[13px] font-bold text-ink-text hover:bg-line disabled:opacity-50"
          >
            <Unplug className="size-4" /> Disconnect
          </button>
        )}
        <button
          type="button"
          disabled={busy || !canConnect || (saved.connected && !dirty)}
          onClick={() => void connect()}
          className="ml-auto flex h-11 items-center gap-2 rounded-full bg-ink px-5 text-[14px] font-extrabold text-white hover:bg-ink-soft disabled:opacity-40"
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Plug className="size-4" />}
          {saved.connected ? (dirty ? "Update & reconnect" : "Connected") : "Connect POS"}
        </button>
      </div>
    </section>
  );
}

/* ------------------------------ wi-fi ----------------------------- */

function WifiForm({ initial, post }: { initial: WifiSettings; post: (p: Record<string, unknown>, done: string) => Promise<boolean> }) {
  const [w, setW] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [reveal, setReveal] = useState(false);
  const [qr, setQr] = useState("");
  const dirty = JSON.stringify(w) !== JSON.stringify(saved);
  useUnsavedGuard(dirty);
  const shortPass = w.password.length > 0 && w.password.length < 8;

  useEffect(() => {
    let live = true;
    if (!w.ssid.trim()) return;
    void QRCode.toString(wifiQrPayload(w.ssid.trim(), w.password), { type: "svg", margin: 1, color: { dark: "#141414", light: "#ffffff" } }).then((svg) => live && setQr(svg));
    return () => {
      live = false;
    };
  }, [w.ssid, w.password]);

  const save = async () => {
    setBusy(true);
    const next = { ...w, ssid: w.ssid.trim() };
    if (await post({ action: "save-wifi", wifi: next }, "Wi-Fi saved")) {
      setW(next);
      setSaved(next);
    }
    setBusy(false);
  };

  return (
    <section style={{ "--i": 2 } as CSSProperties} className="rise rounded-3xl bg-white p-6 shadow-soft">
      <div className="flex items-center gap-3">
        <h2 className="flex-1 text-[18px] font-extrabold">Guest Wi-Fi</h2>
        <span className="text-[12.5px] font-bold text-muted">Share with guests</span>
        <Switch on={w.show} label="Share Wi-Fi with guests" onChange={(on) => setW({ ...w, show: on })} />
      </div>
      <p className="mt-1 text-[12.5px] font-semibold text-muted">
        {w.show ? "Shown on the guests' games page and, if you choose, on the table QR cards." : "Guests won't see any Wi-Fi details."}
      </p>

      <div className={`mt-4 grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.1fr)] ${w.show ? "" : "pointer-events-none opacity-45"}`}>
        <Field label="Network name">
          <input
            value={w.ssid}
            onChange={(e) => setW({ ...w, ssid: e.target.value })}
            placeholder="Guest_WiFi"
            maxLength={32}
            className="h-12 w-full rounded-2xl bg-surface px-4 text-[14.5px] font-bold outline-none focus:bg-white focus:ring-2 focus:ring-leaf-500"
          />
        </Field>
        <Field label="Password" hint={shortPass ? "Wi-Fi passwords are at least 8 letters" : "Leave empty for an open network"} error={shortPass}>
          <div className="relative">
            <input
              value={w.password}
              onChange={(e) => setW({ ...w, password: e.target.value })}
              type={reveal ? "text" : "password"}
              autoComplete="off"
              maxLength={63}
              className="h-12 w-full rounded-2xl bg-surface pr-12 pl-4 font-mono text-[14.5px] font-bold outline-none focus:bg-white focus:ring-2 focus:ring-leaf-500"
            />
            <button type="button" onClick={() => setReveal((r) => !r)} aria-label={reveal ? "Hide password" : "Show password"} className="absolute top-1.5 right-1.5 grid size-9 place-items-center rounded-full hover:bg-line">
              {reveal ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </Field>
        {w.ssid.trim() && qr && (
          <div className="flex items-center gap-4 rounded-2xl bg-sky/40 p-3">
            <div className="size-24 shrink-0 overflow-hidden rounded-xl bg-white p-1 [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: qr }} />
            <p className="text-[12.5px] font-semibold text-ink-text/70">
              <b className="flex items-center gap-1.5 text-[13.5px] font-extrabold text-ink-text">
                <Wifi className="size-4" /> {w.ssid.trim()}
              </b>
              Guests scan this with their camera to join.
            </p>
          </div>
        )}
      </div>

      <div className="mt-5 flex items-center gap-3">
        <p className="min-w-0 flex-1 text-[12px] font-bold text-muted">{dirty ? "Changes not saved yet" : "Saved"}</p>
        <button
          type="button"
          disabled={busy || !dirty || shortPass || (w.show && !w.ssid.trim())}
          onClick={() => void save()}
          className="flex h-12 shrink-0 items-center gap-2 rounded-full bg-ink px-6 text-[14.5px] font-extrabold text-white hover:bg-ink-soft disabled:opacity-40"
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Save Wi-Fi
        </button>
      </div>
    </section>
  );
}

/* ------------------------------ bits ------------------------------ */

export function Field({ label, hint, error, children }: { label: string; hint?: string | null; error?: boolean; children: ReactNode }) {
  return (
    <label className="block">
      <span className="text-[12.5px] font-bold text-muted">{label}</span>
      <div className="mt-1">{children}</div>
      {hint && <span className={`mt-1 block text-[11.5px] font-semibold ${error ? "text-nonveg" : "text-muted"}`}>{hint}</span>}
    </label>
  );
}

function Switch({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative h-[24px] w-10 shrink-0 rounded-full transition ${on ? "bg-leaf-500" : "bg-[#e3e3df]"}`}
    >
      <span className={`absolute top-[3px] size-[18px] rounded-full bg-white shadow transition-all ${on ? "left-[19px]" : "left-[3px]"}`} />
    </button>
  );
}
