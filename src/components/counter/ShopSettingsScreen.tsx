"use client";

import { rememberShopMark } from "@/components/ShopLogo";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Check, Compass, Eye, EyeOff, Globe, KeyRound, Loader2, Palette, QrCode, ReceiptText, Store, UserRound, Wallet } from "lucide-react";
import { PLACE_TYPES } from "@/lib/place-types";
import type { ShopReceiptSettings } from "@/lib/restaurant";
import { DEFAULT_DARK_COLOR, DEFAULT_THEME_COLOR, applyThemeColor, darkShades, extractLogoColors, readableDarkColor, readableThemeColor, themeShades } from "@/lib/theme-color";
import { useLive } from "@/lib/use-live";
import type { ShopSettingsView } from "@/server/shop";
import { ShopMark, passwordScore, resizeLogo, useHost } from "@/components/onboard/kit";
import { PageSkeleton, useCounterSignOut, useUnsavedGuard } from "./CounterShell";
import { Field } from "./PaymentsScreen";
import { startTour } from "./GuideTour";

const input =
  "h-12 w-full rounded-2xl bg-surface px-4 text-[14.5px] font-bold outline-none placeholder:font-semibold placeholder:text-[#b5b5b0] focus:bg-white focus:ring-2 focus:ring-leaf-500";

/* The bill keeps the address as lines; its last line is "City PIN" when the restaurant registered. */
interface ShopForm extends Omit<ShopReceiptSettings, "address"> {
  street: string;
  city: string;
  pinCode: string;
}

function splitAddress(address: string) {
  const lines = address.split("\n").map((l) => l.trim()).filter(Boolean);
  const last = lines.at(-1)?.match(/^(.*?)[\s,-]*(\d{6})$/);
  if (last && lines.length > 1) return { street: lines.slice(0, -1).join("\n"), city: last[1].trim(), pinCode: last[2] };
  return { street: lines.join("\n"), city: "", pinCode: "" };
}

const joinAddress = (f: ShopForm) => [f.street.trim(), [f.city.trim(), f.pinCode.trim()].filter(Boolean).join(" ")].filter(Boolean).join("\n");

const formOf = (r: ShopReceiptSettings): ShopForm => {
  const { address, ...rest } = r;
  return { ...rest, logo: r.logo ?? "", themeColor: r.themeColor ?? "", darkColor: r.darkColor ?? "", ...splitAddress(address) };
};

/** Counter → Shop settings: everything the restaurant gave when it registered, to change any time. */
export function ShopSettingsScreen() {
  const onSignedOut = useCounterSignOut();
  const live = useLive<ShopSettingsView>("/api/counter/settings", 30_000);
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
        <header className="rise flex shrink-0 items-center gap-4">
          <div className="min-w-0">
            <h1 className="text-[25px] leading-tight font-extrabold tracking-tight">Shop settings</h1>
            <p className="mt-1 text-[13.5px] font-medium text-muted">
              The details you gave when you registered. Change them any time — bills, QR cards and the sign-in screen use them.
            </p>
          </div>
          <button
            type="button"
            data-tour="replay-guide"
            onClick={startTour}
            className="ml-auto flex h-12 shrink-0 items-center gap-2 rounded-full bg-white px-5 text-[14px] font-extrabold shadow-soft hover:bg-surface hover:shadow-lift"
          >
            <Compass className="size-[18px]" /> Show the guide again
          </button>
        </header>
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <ShopDetails initial={v.receipt} registered={v.registered} post={post} />
          <div className="flex flex-col gap-5">
            <BillPreviewCard receipt={v.receipt} />
            {v.registered && <AccountCard onToast={setToast} />}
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

/* ---------------------------- theme colour ---------------------------- */

const SHADE_NAMES = ["Darkest", "Dark", "Medium", "Light", "Lightest"];

/**
 * The shop's two colours: the main colour (buttons, highlights, tints, sofas) and the dark colour
 * that replaces black (sidebar, dark buttons, text). Both can come from the logo's colours.
 */
function ThemePicker({ logo, logoColors, main, dark, saved, onMain, onDark }: {
  logo: string;
  logoColors: string[];
  main: string;
  dark: string;
  saved: boolean;
  onMain: (hex: string) => void;
  onDark: (hex: string) => void;
}) {
  const families = logo ? logoColors.slice(0, 4) : [];
  return (
    <div className="mt-3 rounded-2xl bg-surface p-4">
      <div className="flex items-center gap-3">
        <span className="flex shrink-0 overflow-hidden rounded-xl">
          <span className="grid size-9 place-items-center bg-leaf-500 text-white transition-colors">
            <Palette className="size-4" />
          </span>
          <span className="w-3 bg-ink transition-colors" />
        </span>
        <div className="min-w-0 flex-1">
          <b className="block text-[13.5px] font-extrabold">Shop colours</b>
          <span className="block text-[11.5px] font-semibold text-muted">Your counter, kitchen screen and guests&apos; phones use these colours</span>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-extrabold ${saved ? "bg-white text-muted" : "bg-leaf-50 text-leaf-600"}`}>
          {saved ? "Saved" : "Preview — press Save"}
        </span>
      </div>

      <ColourChoice
        title="Main colour"
        hint="Buttons, highlights, soft tints and the sofas on the floor"
        families={families}
        startFamily={families[0]}
        shades={themeShades}
        range="dark → light"
        active={main}
        fallback={DEFAULT_THEME_COLOR}
        fallbackLabel="Default green"
        onPick={onMain}
      />
      <ColourChoice
        title="Dark colour"
        hint="Used instead of black: the sidebar and dark buttons (text stays a deep shade of it so it reads)"
        families={families}
        startFamily={families[1] ?? families[0]}
        shades={darkShades}
        range="dark → light"
        active={dark}
        fallback={DEFAULT_DARK_COLOR}
        fallbackLabel="Classic black"
        onPick={onDark}
      />
      {!logo && <p className="mt-3 text-[11.5px] font-semibold text-muted">Upload your logo above and the colours in it show up here.</p>}
    </div>
  );
}

/** One colour: pick a logo colour, then one of its five grades (the colour itself + darker/lighter) — or the default, or any colour. */
function ColourChoice({ title, hint, families, startFamily, shades, range, active, fallback, fallbackLabel, onPick }: {
  title: string;
  hint: string;
  families: string[];
  startFamily?: string;
  shades: (base: string) => string[];
  range: string;
  active: string;
  fallback: string;
  fallbackLabel: string;
  onPick: (hex: string) => void;
}) {
  const [family, setFamily] = useState<string | null>(null);
  // the grades always belong to the chosen colour: the logo colour tapped here, the logo colour the
  // current pick is a grade of, or else the current pick itself
  const ownFamily = families.find((hex) => shades(hex).includes(active));
  const base =
    (family && (families.includes(family) || shades(family).includes(active)) ? family : null) ?? ownFamily ?? (active !== fallback ? active : null) ?? startFamily ?? fallback;
  const row = shades(base);
  return (
    <div className="mt-4 border-t border-line pt-3.5">
      <b className="block text-[12.5px] font-extrabold">{title}</b>
      <span className="block text-[11px] font-semibold text-muted">{hint}</span>

      {families.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <span className="w-[92px] text-[11.5px] font-bold text-muted">Logo colours</span>
          {families.map((hex) => {
            const on = hex === base;
            return (
              <button
                key={hex}
                type="button"
                onClick={() => {
                  setFamily(hex);
                  onPick(hex); // the logo's exact colour; its darker and lighter grades show below
                }}
                className={`flex h-8 items-center gap-1.5 rounded-full pr-3 pl-1 text-[11.5px] font-extrabold ${on ? "bg-ink text-white" : "bg-white hover:bg-line"}`}
              >
                <i className="size-6 rounded-full" style={{ background: hex }} />
                {hex.toUpperCase()}
              </button>
            );
          })}
        </div>
      )}

      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <span className="w-[92px] text-[11.5px] font-bold text-muted">Shades</span>
        <div className="flex items-center gap-2.5">
          {row.map((hex, i) => {
            const on = active === hex.toLowerCase();
            return (
              <button
                key={hex + i}
                type="button"
                title={`${SHADE_NAMES[i]} shade`}
                aria-label={`${title}: ${SHADE_NAMES[i]} shade`}
                aria-pressed={on}
                onClick={() => onPick(hex)}
                style={{ background: hex }}
                className={`relative grid size-10 shrink-0 place-items-center rounded-full transition-transform hover:scale-110 ${on ? "ring-[3px] ring-leaf-500 ring-offset-2" : "shadow-[inset_0_0_0_1px_rgb(0_0_0/0.08)]"}`}
              >
                {on && <Check className="size-4 text-white" strokeWidth={3} />}
              </button>
            );
          })}
        </div>
        <span className="ml-1 text-[11px] font-bold text-muted">{range}</span>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <span className="w-[92px] text-[11.5px] font-bold text-muted">Or</span>
        <button
          type="button"
          onClick={() => {
            setFamily(null);
            onPick(fallback);
          }}
          className={`flex h-9 items-center gap-2 rounded-full pr-3.5 pl-1.5 text-[12px] font-extrabold ${active === fallback ? "bg-ink text-white" : "bg-white hover:bg-line"}`}
        >
          <i className="size-6 rounded-full shadow-[inset_0_0_0_1px_rgb(255_255_255/0.25)]" style={{ background: fallback }} /> {fallbackLabel}
        </button>
        <label className="flex h-9 cursor-pointer items-center gap-2 rounded-full bg-white pr-3.5 pl-1.5 text-[12px] font-extrabold hover:bg-line">
          <input
            type="color"
            value={active}
            onChange={(e) => {
              setFamily(e.target.value.toLowerCase()); // its grades stay put while you pick among them
              onPick(e.target.value);
            }}
            className="size-6 cursor-pointer rounded-full border-0 bg-transparent p-0" />
          Any colour
        </label>
      </div>
    </div>
  );
}

/* ---------------------------- shop details ---------------------------- */

function ShopDetails({ initial, registered, post }: { initial: ShopReceiptSettings; registered: boolean; post: (p: Record<string, unknown>, done: string) => Promise<boolean> }) {
  const [f, setF] = useState(() => formOf(initial));
  const [saved, setSaved] = useState(() => formOf(initial));
  const [busy, setBusy] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const dirty = JSON.stringify(f) !== JSON.stringify(saved);
  useUnsavedGuard(dirty);
  const set = <K extends keyof ShopForm>(k: K, val: ShopForm[K]) => setF((p) => ({ ...p, [k]: val }));

  useEffect(() => {
    let alive = true;
    if (!f.logo) return;
    void extractLogoColors(f.logo).then((cols) => {
      if (alive) setSuggestions(cols);
    });
    return () => {
      alive = false;
    };
  }, [f.logo]);

  const activeColor = (f.themeColor || DEFAULT_THEME_COLOR).toLowerCase();
  const activeDark = (f.darkColor || DEFAULT_DARK_COLOR).toLowerCase();
  // the whole counter previews a pick straight away
  const pickTheme = (hex: string) => {
    const c = readableThemeColor(hex);
    set("themeColor", c);
    applyThemeColor(c, activeDark);
  };
  const pickDark = (hex: string) => {
    const c = readableDarkColor(hex);
    set("darkColor", c);
    applyThemeColor(activeColor, c);
  };

  // leaving the page without saving puts the saved colours back
  const savedColors = useRef({ main: saved.themeColor, dark: saved.darkColor });
  useEffect(() => {
    savedColors.current = { main: saved.themeColor, dark: saved.darkColor };
  }, [saved.themeColor, saved.darkColor]);
  useEffect(() => () => applyThemeColor(savedColors.current.main || null, savedColors.current.dark || null), []);

  const problem =
    f.name.trim().length < 2
      ? "Enter the shop name"
      : f.pinCode && !/^\d{6}$/.test(f.pinCode)
        ? "PIN code should be 6 digits"
        : null;

  const pickLogo = async (file: File | undefined) => {
    if (!file) return;
    setLogoError(null);
    try {
      const dataUrl = await resizeLogo(file);
      const cols = await extractLogoColors(dataUrl);
      setSuggestions(cols);
      setF((prev) => {
        const nextColor = cols[0] ?? prev.themeColor;
        if (nextColor) applyThemeColor(nextColor, prev.darkColor || null);
        return { ...prev, logo: dataUrl, ...(nextColor ? { themeColor: nextColor } : {}) };
      });
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : "Couldn't use that image");
    }
  };

  const save = async () => {
    setBusy(true);
    const { street: _s, city: _c, pinCode: _p, ...rest } = f;
    void _s;
    void _c;
    void _p;
    const receipt: ShopReceiptSettings = { ...rest, name: f.name.trim(), address: joinAddress(f) };
    if (await post({ action: "save-receipt", receipt }, "Shop details saved")) {
      setSaved(f);
      // the sidebar, loading screen and other open screens show the new name and logo at once
      if (registered) rememberShopMark({ name: f.name.trim(), logo: f.logo || null });
      // keep the name in the platform's client list (and the sign-in screen) in step
      if (registered && f.name.trim() !== saved.name.trim()) {
        void fetch("/api/tenants/me", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: f.name.trim() }) }).catch(() => {});
      }
    }
    setBusy(false);
  };

  return (
    <section style={{ "--i": 1 } as CSSProperties} className="rise flex flex-col rounded-3xl bg-white p-6 shadow-soft">
      <CardTitle Icon={Store} title="Shop details" sub="Name, logo, address and phone — as on your registration" />

      <div className="mt-5 flex items-center gap-4 rounded-2xl bg-surface p-3.5">
        <ShopMark name={f.name || "Shop"} logo={f.logo || null} size={64} />
        <div className="min-w-0 flex-1">
          <b className="block text-[14px] font-extrabold">Shop logo</b>
          <span className="block text-[12px] font-semibold text-muted">Printed on bills and shown on the sign-in screen</span>
          {logoError && <span className="mt-1 block text-[11.5px] font-bold text-nonveg">{logoError}</span>}
        </div>
        <div className="flex shrink-0 gap-2">
          <button type="button" onClick={() => fileRef.current?.click()} className="h-10 rounded-full bg-ink px-4 text-[13px] font-bold text-white hover:bg-ink-soft">
            {f.logo ? "Change" : "Upload"}
          </button>
          {f.logo && (
            <button
              type="button"
              onClick={() => {
                set("logo", "");
                setSuggestions([]);
              }}
              className="h-10 rounded-full bg-white px-4 text-[13px] font-bold hover:bg-line"
            >
              Remove
            </button>
          )}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            void pickLogo(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>

      <ThemePicker
        logo={f.logo ?? ""}
        logoColors={suggestions}
        main={activeColor}
        dark={activeDark}
        saved={(saved.themeColor || DEFAULT_THEME_COLOR).toLowerCase() === activeColor && (saved.darkColor || DEFAULT_DARK_COLOR).toLowerCase() === activeDark}
        onMain={pickTheme}
        onDark={pickDark}
      />

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Shop / restaurant name">
          <input value={f.name} onChange={(e) => set("name", e.target.value)} maxLength={60} placeholder="e.g. Spice Garden" className={input} />
        </Field>
        <Field label="Phone number">
          <input value={f.phone} onChange={(e) => set("phone", e.target.value)} maxLength={30} inputMode="tel" placeholder="98765 43210" className={input} />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Tagline (optional)" hint="One short line under the name on bills">
            <input value={f.tagline} onChange={(e) => set("tagline", e.target.value)} maxLength={80} placeholder="GOOD FOOD. GREAT MEMORIES." className={input} />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Address">
            <textarea
              rows={2}
              value={f.street}
              onChange={(e) => set("street", e.target.value)}
              maxLength={120}
              placeholder="12, Anna Salai, T. Nagar"
              className={`${input} h-auto resize-none py-3 leading-snug`}
            />
          </Field>
        </div>
        <Field label="City">
          <input value={f.city} onChange={(e) => set("city", e.target.value)} maxLength={40} placeholder="Chennai" className={input} />
        </Field>
        <Field label="PIN code" error={Boolean(f.pinCode) && !/^\d{6}$/.test(f.pinCode)}>
          <input
            value={f.pinCode}
            onChange={(e) => set("pinCode", e.target.value.replace(/\D/g, "").slice(0, 6))}
            inputMode="numeric"
            placeholder="600017"
            className={input}
          />
        </Field>
      </div>

      <h3 className="mt-5 text-[13px] font-extrabold text-ink-text/70">On every bill</h3>
      <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="GSTIN (optional)">
          <input value={f.gstin} onChange={(e) => set("gstin", e.target.value.toUpperCase())} maxLength={15} placeholder="33ABCDE1234F1Z5" className={`${input} uppercase`} />
        </Field>
        <Field label="FSSAI licence no. (optional)">
          <input
            value={f.fssai}
            onChange={(e) => set("fssai", e.target.value.replace(/\D/g, "").slice(0, 14))}
            inputMode="numeric"
            placeholder="14-digit number"
            className={input}
          />
        </Field>
        <Field label="Bill number prefix" hint="Bills are numbered like this: PREFIX-0001">
          <input value={f.billPrefix} onChange={(e) => set("billPrefix", e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10))} placeholder="SG" className={`${input} uppercase`} />
        </Field>
        <Field label="Service charge (%)" hint="0 for none — up to 25">
          <input
            type="number"
            min={0}
            max={25}
            step="0.5"
            value={f.serviceChargePct}
            onChange={(e) => set("serviceChargePct", Math.min(25, Math.max(0, Number(e.target.value) || 0)))}
            className={input}
          />
        </Field>
        <Field label="Central GST — CGST (%)" hint="e.g. 2.5 for 5% GST · 0 for none">
          <input
            type="number"
            min={0}
            max={28}
            step="0.5"
            value={f.cgstPct}
            onChange={(e) => set("cgstPct", Math.min(28, Math.max(0, Number(e.target.value) || 0)))}
            className={input}
          />
        </Field>
        <Field label="State GST — SGST (%)" hint="e.g. 2.5 for 5% GST · 0 for none">
          <input
            type="number"
            min={0}
            max={28}
            step="0.5"
            value={f.sgstPct}
            onChange={(e) => set("sgstPct", Math.min(28, Math.max(0, Number(e.target.value) || 0)))}
            className={input}
          />
        </Field>
      </div>

      <div className="mt-auto flex items-center gap-3 pt-5">
        <p className={`min-w-0 flex-1 text-[12px] font-bold ${problem && dirty ? "text-nonveg" : "text-muted"}`}>{dirty ? (problem ?? "Changes not saved yet") : "Saved"}</p>
        <button
          type="button"
          disabled={busy || !dirty || Boolean(problem)}
          onClick={() => void save()}
          className="flex h-12 shrink-0 items-center gap-2 rounded-full bg-ink px-6 text-[14.5px] font-extrabold text-white hover:bg-ink-soft disabled:opacity-40"
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Save shop details
        </button>
      </div>
    </section>
  );
}

/* ---------------------------- bill preview ---------------------------- */

function BillPreviewCard({ receipt }: { receipt: ShopReceiptSettings }) {
  return (
    <section style={{ "--i": 2 } as CSSProperties} className="rise flex flex-col rounded-3xl bg-white p-6 shadow-soft">
      <CardTitle Icon={ReceiptText} title="How your bill looks" sub="The top of every printed bill, from your saved details" />

      <div className="mt-4 grid place-items-center rounded-2xl bg-surface p-5">
        <SampleBill receipt={receipt} />
      </div>

      <h3 className="mt-5 text-[13px] font-extrabold text-ink-text/70">Also from your registration</h3>
      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <LinkRow href="/counter/tables" Icon={QrCode} title="Tables" sub="Add or remove tables, print QR" />
        <LinkRow href="/counter/settings" Icon={Wallet} title="UPI ID" sub="Payments & Wi-Fi page" />
      </div>
    </section>
  );
}

/** A sample thermal bill with the shop's saved header, so the owner sees how the details print. */
function SampleBill({ receipt }: { receipt: ShopReceiptSettings }) {
  const lines = [
    { name: "Masala Dosa", qty: 2, rate: 90 },
    { name: "Filter Coffee", qty: 2, rate: 40 },
  ];
  const sub = lines.reduce((s, l) => s + l.qty * l.rate, 0);
  const cgst = Math.round((sub * receipt.cgstPct) / 100 * 100) / 100;
  const sgst = Math.round((sub * receipt.sgstPct) / 100 * 100) / 100;
  const service = Math.round((sub * receipt.serviceChargePct) / 100 * 100) / 100;
  const row = "flex justify-between gap-3";
  return (
    <div className="w-full max-w-[340px] rounded-md bg-white px-6 py-6 font-mono text-[12px] leading-relaxed text-ink-text shadow-soft">
      <div className="text-center">
        {receipt.logo && (
          // eslint-disable-next-line @next/next/no-img-element -- a data: URL the shop uploaded
          <img src={receipt.logo} alt="" className="mx-auto mb-2 size-14 rounded-lg object-contain grayscale" />
        )}
        <p className="text-[15px] font-extrabold tracking-wide">{receipt.name.toUpperCase()}</p>
        {receipt.tagline && <p className="text-[11px] text-ink-text/60">{receipt.tagline}</p>}
        {receipt.address && <p className="mt-1.5 whitespace-pre-line">{receipt.address}</p>}
        {receipt.phone && <p>Ph: {receipt.phone}</p>}
        {receipt.gstin && <p>GSTIN: {receipt.gstin}</p>}
        {receipt.fssai && <p>FSSAI: {receipt.fssai}</p>}
      </div>
      <p className="my-2.5 border-t border-dashed border-ink-text/30" />
      <p className={row}>
        <span>Bill No: {receipt.billPrefix}-0001</span>
        <span>Table 1</span>
      </p>
      <p className="my-2.5 border-t border-dashed border-ink-text/30" />
      {lines.map((l) => (
        <p key={l.name} className={row}>
          <span>
            {l.name} x{l.qty}
          </span>
          <span>{(l.qty * l.rate).toFixed(2)}</span>
        </p>
      ))}
      <p className="my-2.5 border-t border-dashed border-ink-text/30" />
      <p className={row}>
        <span>Subtotal</span>
        <span>{sub.toFixed(2)}</span>
      </p>
      {receipt.cgstPct > 0 && (
        <p className={row}>
          <span>CGST ({receipt.cgstPct}%)</span>
          <span>{cgst.toFixed(2)}</span>
        </p>
      )}
      {receipt.sgstPct > 0 && (
        <p className={row}>
          <span>SGST ({receipt.sgstPct}%)</span>
          <span>{sgst.toFixed(2)}</span>
        </p>
      )}
      {receipt.serviceChargePct > 0 && (
        <p className={row}>
          <span>Service charge {receipt.serviceChargePct}%</span>
          <span>{service.toFixed(2)}</span>
        </p>
      )}
      <p className={`${row} mt-1 text-[13.5px] font-extrabold`}>
        <span>TOTAL</span>
        <span>₹{(sub + cgst + sgst + service).toFixed(2)}</span>
      </p>
      <p className="my-2.5 border-t border-dashed border-ink-text/30" />
      <p className="text-center text-[11px] text-ink-text/60">Sample bill — thank you, visit again!</p>
    </div>
  );
}

/* ---------------------------- owner & login ---------------------------- */

interface Account {
  slug: string;
  ownerName: string;
  email: string;
  placeType: string;
}

function AccountCard({ onToast }: { onToast: (text: string) => void }) {
  const host = useHost();
  const [acct, setAcct] = useState<Account | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [f, setF] = useState({ ownerName: "", email: "", placeType: "Restaurant" });
  const [pw, setPw] = useState({ current: "", next: "", show: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [slug, setSlug] = useState("");
  const [moving, setMoving] = useState(false);
  const [slugMsg, setSlugMsg] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/tenants/me", { cache: "no-store" })
      .then(async (r) => {
        const j = (await r.json().catch(() => null)) as (Account & { error?: string }) | null;
        if (!r.ok || !j) throw new Error(j?.error ?? "Couldn't load your login details");
        return j;
      })
      .then((j) => {
        if (!alive) return;
        setAcct(j);
        setF({ ownerName: j.ownerName, email: j.email, placeType: j.placeType });
        setSlug(j.slug);
      })
      .catch((e) => alive && setLoadError(e instanceof Error ? e.message : "Couldn't load your login details"));
    return () => {
      alive = false;
    };
  }, []);

  const emailChanged = Boolean(acct) && f.email.trim().toLowerCase() !== acct!.email.toLowerCase();
  const dirty = Boolean(acct) && (f.ownerName !== acct!.ownerName || f.placeType !== acct!.placeType || emailChanged || Boolean(pw.next));
  useUnsavedGuard(dirty);

  if (!acct) {
    return (
      <section className="rise rounded-3xl bg-white p-6 shadow-soft">
        <CardTitle Icon={UserRound} title="Owner & login" sub={loadError ?? "Loading…"} />
      </section>
    );
  }

  const needsCurrent = emailChanged || Boolean(pw.next);
  const score = passwordScore(pw.next);
  const problem =
    f.ownerName.trim().length < 2
      ? "Enter the owner's name"
      : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())
        ? "Enter a valid email"
        : pw.next && (pw.next.length < 8 || !/[a-zA-Z]/.test(pw.next) || !/\d/.test(pw.next))
          ? "New password: 8+ characters with letters and numbers"
          : needsCurrent && !pw.current
            ? "Type your current password to change the email or password"
            : null;

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/tenants/me", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ownerName: f.ownerName.trim(),
          placeType: f.placeType,
          ...(emailChanged ? { email: f.email.trim() } : {}),
          ...(pw.next ? { password: pw.next } : {}),
          ...(needsCurrent ? { currentPassword: pw.current } : {}),
        }),
      });
      const j = (await res.json().catch(() => null)) as (Account & { error?: string }) | null;
      if (!res.ok || !j) throw new Error(j?.error ?? "Couldn't save");
      setAcct({ ...acct, ownerName: j.ownerName, email: j.email, placeType: j.placeType });
      setF({ ownerName: j.ownerName, email: j.email, placeType: j.placeType });
      setPw({ current: "", next: "", show: false });
      onToast(pw.next ? "Saved — use the new password next time you sign in" : "Login details saved");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save");
    }
    setBusy(false);
  };

  const changeAddress = async () => {
    if (slug === acct.slug) return;
    if (!window.confirm(`Change your web address to /r/${slug}?\n\nQR codes already printed with the old address will stop working — print the new ones from Tables & QR.`)) return;
    setMoving(true);
    setSlugMsg(null);
    try {
      const res = await fetch("/api/tenants/me", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ slug }) });
      const j = (await res.json().catch(() => null)) as { error?: string; slug?: string } | null;
      if (!res.ok || !j?.slug) throw new Error(j?.error ?? "Couldn't change the web address");
      window.location.replace(`/r/${j.slug}/counter/shop`);
    } catch (e) {
      setSlugMsg(e instanceof Error ? e.message : "Couldn't change the web address");
      setMoving(false);
    }
  };

  return (
    <section style={{ "--i": 3 } as CSSProperties} className="rise rounded-3xl bg-white p-6 shadow-soft">
      <CardTitle Icon={UserRound} title="Owner & login" sub="Who owns the shop, and the email and password used to sign in on the counter and kitchen" />

      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-3">
          <Field label="Owner's name">
            <input value={f.ownerName} onChange={(e) => setF({ ...f, ownerName: e.target.value })} maxLength={60} className={input} />
          </Field>
          <Field label="Type of place">
            <select value={f.placeType} onChange={(e) => setF({ ...f, placeType: e.target.value })} className={`${input} appearance-none`}>
              {PLACE_TYPES.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </Field>
        </div>

        <div className="space-y-3">
          <Field label="Login email" hint={emailChanged ? "You'll sign in with this email from now on" : "You sign in with this email"}>
            <input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} maxLength={100} autoComplete="off" className={input} />
          </Field>
          <Field
            label="New password (optional)"
            hint={pw.next ? ["Too short", "Weak", "Okay", "Good", "Strong"][Math.min(score, 4)] : "Leave empty to keep your password"}
            error={Boolean(pw.next) && score < 2}
          >
            <div className="relative">
              <input
                type={pw.show ? "text" : "password"}
                value={pw.next}
                onChange={(e) => setPw({ ...pw, next: e.target.value })}
                maxLength={128}
                autoComplete="new-password"
                className={`${input} pr-12`}
              />
              <button
                type="button"
                onClick={() => setPw({ ...pw, show: !pw.show })}
                aria-label={pw.show ? "Hide password" : "Show password"}
                className="absolute top-1/2 right-3 grid size-8 -translate-y-1/2 place-items-center rounded-full text-muted hover:bg-white"
              >
                {pw.show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
          </Field>
        </div>

        <div className="flex flex-col gap-3 sm:col-span-2">
          <div className="rounded-2xl bg-surface p-3.5">
            <span className="flex items-center gap-2 text-[12.5px] font-bold text-muted">
              <Globe className="size-4" /> Web address
            </span>
            <div className="mt-1.5 flex gap-2">
              <div className="flex h-11 min-w-0 flex-1 items-center rounded-xl bg-white px-3 focus-within:ring-2 focus-within:ring-leaf-500">
                <span className="truncate font-mono text-[11.5px] text-muted">{host ? `${host}/r/` : "/r/"}</span>
                <input
                  value={slug}
                  onChange={(e) => {
                    setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 40));
                    setSlugMsg(null);
                  }}
                  aria-label="Web address"
                  className="min-w-0 flex-1 bg-transparent font-mono text-[12.5px] font-bold outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => void changeAddress()}
                disabled={moving || slug.length < 2 || slug === acct.slug}
                className="h-11 rounded-xl bg-ink px-3.5 text-[12.5px] font-bold text-white hover:bg-ink-soft disabled:opacity-40"
              >
                {moving ? "Changing…" : "Change"}
              </button>
            </div>
            <span className={`mt-1 block text-[11.5px] font-semibold ${slugMsg ? "font-bold text-nonveg" : "text-muted"}`}>
              {slugMsg ?? "Your QR codes open this link. Changing it means printing new QR codes."}
            </span>
          </div>
          <AnimatePresence initial={false}>
            {needsCurrent && (
              <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                <Field label="Current password" hint="Needed to change the login email or password">
                  <div className="relative">
                    <KeyRound className="absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted" />
                    <input
                      type="password"
                      value={pw.current}
                      onChange={(e) => setPw({ ...pw, current: e.target.value })}
                      autoComplete="current-password"
                      className={`${input} pl-10`}
                    />
                  </div>
                </Field>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      <div className="mt-5 flex items-center gap-3">
        <p className={`min-w-0 flex-1 text-[12px] font-bold ${error || (dirty && problem) ? "text-nonveg" : "text-muted"}`}>
          {error ?? (dirty ? (problem ?? "Changes not saved yet") : "Saved")}
        </p>
        <button
          type="button"
          disabled={busy || !dirty || Boolean(problem)}
          onClick={() => void save()}
          className="flex h-12 shrink-0 items-center gap-2 rounded-full bg-ink px-6 text-[14.5px] font-extrabold text-white hover:bg-ink-soft disabled:opacity-40"
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Save login details
        </button>
      </div>
    </section>
  );
}

/* ------------------------------ bits ------------------------------ */

function CardTitle({ Icon, title, sub }: { Icon: typeof Store; title: string; sub: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface">
        <Icon className="size-5" />
      </span>
      <div className="min-w-0">
        <h2 className="text-[18px] leading-tight font-extrabold">{title}</h2>
        <p className="text-[12.5px] font-semibold text-muted">{sub}</p>
      </div>
    </div>
  );
}

function LinkRow({ href, Icon, title, sub }: { href: string; Icon: typeof Store; title: string; sub: string }) {
  return (
    <Link href={href} className="group flex items-center gap-3 rounded-2xl bg-surface px-3 py-2.5 hover:bg-line">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white">
        <Icon className="size-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <b className="block text-[13.5px] font-extrabold">{title}</b>
        <span className="block truncate text-[12px] font-semibold text-muted">{sub}</span>
      </span>
      <ArrowRight className="size-4 text-muted transition group-hover:translate-x-0.5" />
    </Link>
  );
}
