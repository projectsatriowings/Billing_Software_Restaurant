"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { ArrowRight, Check, ChevronDown, Eye, EyeOff, ImagePlus, Loader2, Lock, Upload, X } from "lucide-react";
import { TRIAL_DAYS } from "@/lib/plans";
import { Field, inputCls, passwordScore, resizeLogo, ShopMark, SidePanel, useHost } from "./kit";

const PLACE_TYPES = ["Restaurant", "Cafe", "Bakery & sweets", "Fast food / Quick service", "Bar & lounge", "Cloud kitchen", "Food court stall", "Other"];

const toSlug = (name: string) =>
  name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

const initials = (name: string) =>
  name.split(/\s+/).map((w) => w[0] ?? "").join("").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);

function Card({ n, title, note, children }: { n: number; title: string; note: string; children: ReactNode }) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay: n * 0.07, ease: [0.22, 1, 0.36, 1] }}
      className="flex flex-col rounded-[24px] border border-white bg-white/95 p-5 shadow-soft"
    >
      <div className="mb-3.5 flex items-center gap-2.5">
        <span className="grid size-7 place-items-center rounded-[9px] bg-ink text-[12.5px] font-extrabold text-white">{n}</span>
        <h3 className="text-[15.5px] font-extrabold">{title}</h3>
        <small className="ml-auto text-[11.5px] font-semibold text-muted">{note}</small>
      </div>
      {children}
    </motion.section>
  );
}

type SlugCheck = { state: "idle" | "checking" | "ok" | "bad"; message: string };

/** First launch of the desktop app: the shop registers itself and gets a 7-day trial. */
export function RegisterScreen() {
  const router = useRouter();
  const host = useHost();
  const fileRef = useRef<HTMLInputElement>(null);

  const [f, setF] = useState({
    name: "",
    slug: "",
    tagline: "",
    phone: "",
    tables: "8",
    placeType: "Restaurant",
    address: "",
    city: "",
    pinCode: "",
    gstin: "",
    fssai: "",
    billPrefix: "",
    serviceChargePct: "0",
    upiId: "",
    ownerName: "",
    email: "",
    password: "",
    confirm: "",
  });
  const [slugEdited, setSlugEdited] = useState(false);
  const [prefixEdited, setPrefixEdited] = useState(false);
  const [logo, setLogo] = useState<string | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [showPw, setShowPw] = useState(false);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [slugCheck, setSlugCheck] = useState<SlugCheck>({ state: "idle", message: "" });

  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => {
    const v = e.target.value;
    setF((p) => {
      const next = { ...p, [k]: v };
      if (k === "name") {
        if (!slugEdited) next.slug = toSlug(v);
        if (!prefixEdited) next.billPrefix = initials(v);
      }
      return next;
    });
  };

  // is the web address free? (checked a moment after typing stops)
  useEffect(() => {
    const slug = f.slug;
    if (slug.length < 2) return;
    const ctl = new AbortController();
    const timer = setTimeout(() => {
      setSlugCheck({ state: "checking", message: "Checking…" });
      fetch(`/api/tenants/register?slug=${encodeURIComponent(slug)}`, { signal: ctl.signal, cache: "no-store" })
        .then((r) => r.json())
        .then((d: { ok: boolean; message: string }) => setSlugCheck({ state: d.ok ? "ok" : "bad", message: d.message }))
        .catch(() => {});
    }, 350);
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
  }, [f.slug]);
  const slugShown: SlugCheck = f.slug.length < 2 ? { state: "idle", message: "" } : slugCheck;

  const score = passwordScore(f.password);
  const scoreLabel = ["", "Weak", "Okay", "Good", "Strong"][score];
  const matches = f.confirm.length > 0 && f.confirm === f.password;

  const pickLogo = async (file: File | undefined) => {
    if (!file) return;
    setLogoError(null);
    try {
      setLogo(await resizeLogo(file));
    } catch (e) {
      setLogoError(e instanceof Error ? e.message : "Couldn't use that image");
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (f.password !== f.confirm) return setError("The two passwords don't match");
    if (!agree) return setError("Please agree to the terms to continue");
    if (slugShown.state === "bad") return setError(`Web address: ${slugShown.message}`);
    setBusy(true);
    try {
      const res = await fetch("/api/tenants/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          shop: {
            name: f.name,
            slug: f.slug,
            tagline: f.tagline,
            phone: f.phone,
            tables: Number(f.tables),
            placeType: f.placeType,
            logo: logo ?? undefined,
            address: f.address,
            city: f.city,
            pinCode: f.pinCode,
            gstin: f.gstin,
            fssai: f.fssai,
            billPrefix: f.billPrefix,
            serviceChargePct: Number(f.serviceChargePct || 0),
            upiId: f.upiId,
          },
          account: { name: f.ownerName, email: f.email, password: f.password },
        }),
      });
      const json = (await res.json().catch(() => null)) as { error?: string; next?: string } | null;
      if (!res.ok) throw new Error(json?.error ?? "Registration failed — please try again");
      try {
        sessionStorage.setItem("atriowings:new-login", f.email.trim().toLowerCase());
      } catch {
        /* private mode: they type the email again */
      }
      router.replace(json?.next ?? "/login");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not register");
      setBusy(false);
    }
  };

  const addressLine = [f.address, [f.city, f.pinCode].filter(Boolean).join(" ")].filter(Boolean).join(", ");

  return (
    <div className="flex min-h-dvh bg-[radial-gradient(1200px_640px_at_55%_45%,#fff_0%,var(--color-backdrop)_72%)] text-ink">
      <SidePanel
        title={
          <>
            Set up your
            <br />
            <em>restaurant</em> in
            <br />2 minutes.
          </>
        }
        lead="Tell us about your shop once. Your bills, QR menu and receipts use these details — you can change any of them later in Counter → Settings."
        ticks={["Your own private database", "QR menu for every table", "Counter & kitchen screens", "GST bills with your logo"]}
        card={{ title: `${TRIAL_DAYS}-day free trial`, text: `No card needed now. On day ${TRIAL_DAYS + 1} you choose a plan and pay online to keep using it. Your data stays safe either way.` }}
      />

      <form onSubmit={submit} className="flex min-w-0 flex-1 flex-col gap-4 px-5 py-7 sm:px-9">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <h2 className="text-[26px] font-extrabold tracking-[-0.5px]">Register your restaurant</h2>
            <p className="mt-0.5 text-[13px] font-semibold text-muted">All fields with * are needed for your bills and QR menu.</p>
          </div>
          <div className="ml-auto text-[13px] font-bold text-muted">
            Already registered?{" "}
            <Link href="/login" className="font-extrabold text-leaf-600 hover:underline">
              Sign in
            </Link>
          </div>
        </div>

        <div className="grid flex-1 gap-4 xl:grid-cols-3">
          {/* 1. shop */}
          <Card n={1} title="Your shop" note="shown to guests">
            <div className="mb-3.5 flex items-center gap-3.5">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                aria-label="Upload shop logo"
                className="grid size-[78px] flex-none place-items-center overflow-hidden rounded-[22px] border-2 border-dashed border-leaf-200 bg-leaf-50 text-leaf-600 hover:border-leaf-500"
              >
                {logo ? (
                  // eslint-disable-next-line @next/next/no-img-element -- local preview of the chosen file
                  <img src={logo} alt="" className="size-full object-contain" />
                ) : (
                  <ImagePlus className="size-[26px]" />
                )}
              </button>
              <div>
                <b className="block text-[13px] font-extrabold">Shop logo</b>
                <small className="mt-0.5 block text-[11.5px] font-semibold leading-snug text-muted">
                  PNG or JPG, square works best.
                  <br />
                  Printed on bills and the menu.
                </small>
                <div className="mt-2 flex gap-2">
                  <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex h-[30px] items-center gap-1.5 rounded-full bg-ink px-3 text-[11.5px] font-extrabold text-white hover:bg-ink-soft">
                    <Upload className="size-[13px]" />
                    {logo ? "Change" : "Upload"}
                  </button>
                  {logo && (
                    <button type="button" onClick={() => setLogo(null)} className="inline-flex h-[30px] items-center gap-1 rounded-full bg-surface px-3 text-[11.5px] font-extrabold hover:bg-line">
                      <X className="size-[13px]" />
                      Remove
                    </button>
                  )}
                </div>
                {logoError && <small className="mt-1 block text-[11px] font-bold text-nonveg">{logoError}</small>}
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
            <Field label="Shop name *">
              <input required minLength={2} maxLength={60} value={f.name} onChange={set("name")} placeholder="Spice Garden" className={inputCls} />
            </Field>
            <Field label="Web address (URL name) *" hint="Your QR codes open this link. Small letters, numbers and dashes.">
              <div className="mt-1.5 flex h-[42px] items-center gap-1 rounded-[14px] bg-surface px-3.5 focus-within:bg-white focus-within:ring-2 focus-within:ring-leaf-500">
                <span className="whitespace-nowrap font-mono text-[12.5px] font-semibold text-muted">{host ? `${host}/r/` : "/r/"}</span>
                <input
                  required
                  value={f.slug}
                  onChange={(e) => {
                    setSlugEdited(true);
                    setF((p) => ({ ...p, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 40) }));
                  }}
                  placeholder="spice-garden"
                  aria-label="Web address"
                  className="min-w-0 flex-1 bg-transparent font-mono text-[13px] font-bold outline-none placeholder:text-[#b5b5b0]"
                />
                {slugShown.state !== "idle" && (
                  <span className={`ml-auto flex items-center gap-1 whitespace-nowrap text-[11px] font-extrabold ${slugShown.state === "ok" ? "text-leaf-600" : slugShown.state === "bad" ? "text-nonveg" : "text-muted"}`}>
                    {slugShown.state === "ok" && <Check className="size-3" strokeWidth={3} />}
                    {slugShown.state === "checking" && <Loader2 className="size-3 animate-spin" />}
                    {slugShown.message}
                  </span>
                )}
              </div>
            </Field>
            <Field label="Tagline" optional>
              <input maxLength={80} value={f.tagline} onChange={set("tagline")} placeholder="Good food. Great memories." className={inputCls} />
            </Field>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label="Shop phone *">
                <input required type="tel" maxLength={20} value={f.phone} onChange={set("phone")} placeholder="98765 43210" className={inputCls} />
              </Field>
              <Field label="Number of tables *">
                <input required type="number" min={1} max={100} value={f.tables} onChange={set("tables")} className={inputCls} />
              </Field>
            </div>
            <Field label="Type of place">
              <span className="relative block">
                <select value={f.placeType} onChange={set("placeType")} className={`${inputCls} appearance-none pr-9`}>
                  {PLACE_TYPES.map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-[19px] size-4 text-muted" />
              </span>
            </Field>
          </Card>

          {/* 2. address & bills */}
          <Card n={2} title="Address & bills" note="printed on receipts">
            <Field label="Address *">
              <input required maxLength={120} value={f.address} onChange={set("address")} placeholder="12, Gandhi Road, T. Nagar" className={inputCls} />
            </Field>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label="City *">
                <input required maxLength={40} value={f.city} onChange={set("city")} placeholder="Chennai" className={inputCls} />
              </Field>
              <Field label="PIN code *">
                <input required inputMode="numeric" pattern="\d{6}" maxLength={6} value={f.pinCode} onChange={(e) => setF((p) => ({ ...p, pinCode: e.target.value.replace(/\D/g, "") }))} placeholder="600017" className={inputCls} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label="GSTIN" optional>
                <input maxLength={15} value={f.gstin} onChange={(e) => setF((p) => ({ ...p, gstin: e.target.value.toUpperCase() }))} placeholder="33ABCDE1234F1Z5" className={`${inputCls} font-mono text-[12.5px]`} />
              </Field>
              <Field label="FSSAI licence" optional>
                <input inputMode="numeric" maxLength={14} value={f.fssai} onChange={(e) => setF((p) => ({ ...p, fssai: e.target.value.replace(/\D/g, "") }))} placeholder="14 digits" className={`${inputCls} font-mono text-[12.5px]`} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label="Bill number prefix">
                <input
                  maxLength={10}
                  value={f.billPrefix}
                  onChange={(e) => {
                    setPrefixEdited(true);
                    setF((p) => ({ ...p, billPrefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") }));
                  }}
                  placeholder="SG"
                  className={`${inputCls} font-mono`}
                />
              </Field>
              <Field label="Service charge %">
                <input type="number" min={0} max={25} step={0.5} value={f.serviceChargePct} onChange={set("serviceChargePct")} className={inputCls} />
              </Field>
            </div>
            <Field label="UPI ID for guest payments" optional>
              <input maxLength={60} value={f.upiId} onChange={set("upiId")} placeholder="name@okbank" className={inputCls} />
            </Field>
            <div className="mt-auto rounded-[18px] bg-surface p-3.5 text-center font-mono">
              <div className="mb-2 font-sans text-[10.5px] font-extrabold tracking-[1px] text-muted">BILL PREVIEW</div>
              <div className="mb-1.5 flex justify-center">
                <ShopMark name={f.name || "Your shop"} logo={logo} size={34} />
              </div>
              <b className="block text-[15px] tracking-[.5px]">{(f.name || "YOUR SHOP").toUpperCase()}</b>
              <p className="text-[10.5px] leading-normal text-[#555]">
                {f.tagline && (
                  <>
                    {f.tagline.toUpperCase()}
                    <br />
                  </>
                )}
                {addressLine || "Shop address"}
                <br />
                Ph: {f.phone || "—"}
                {f.gstin && ` · GSTIN: ${f.gstin}`}
              </p>
            </div>
          </Card>

          {/* 3. login */}
          <Card n={3} title="Your login" note="for the counter">
            <Field label="Your name *">
              <input required minLength={2} maxLength={60} autoComplete="name" value={f.ownerName} onChange={set("ownerName")} placeholder="Ravi Kumar" className={inputCls} />
            </Field>
            <Field label="Email *" hint="You sign in with this email on the counter and kitchen screens.">
              <input required type="email" maxLength={100} autoComplete="email" value={f.email} onChange={set("email")} placeholder="you@yourshop.in" className={inputCls} />
            </Field>
            <Field label="Password *">
              <span className="relative block">
                <input
                  required
                  minLength={8}
                  type={showPw ? "text" : "password"}
                  autoComplete="new-password"
                  value={f.password}
                  onChange={set("password")}
                  placeholder="8+ letters and numbers"
                  className={`${inputCls} pr-11`}
                />
                <button type="button" onClick={() => setShowPw((s) => !s)} aria-label={showPw ? "Hide password" : "Show password"} className="absolute right-3 top-[19px] text-muted hover:text-ink">
                  {showPw ? <EyeOff className="size-[17px]" /> : <Eye className="size-[17px]" />}
                </button>
              </span>
              {f.password && (
                <span className="mt-[7px] flex items-center gap-[5px]">
                  {[1, 2, 3, 4].map((i) => (
                    <i key={i} className={`h-[5px] flex-1 rounded-full ${i <= score ? (score <= 1 ? "bg-nonveg" : "bg-leaf-500") : "bg-line"}`} />
                  ))}
                  <span className={`ml-1.5 text-[11px] font-extrabold ${score <= 1 ? "text-nonveg" : "text-leaf-600"}`}>{scoreLabel}</span>
                </span>
              )}
            </Field>
            <Field label="Confirm password *">
              <span className="relative block">
                <input required type={showPw ? "text" : "password"} autoComplete="new-password" value={f.confirm} onChange={set("confirm")} className={`${inputCls} pr-24`} />
                {f.confirm && (
                  <span className={`absolute right-3 top-[19px] flex items-center gap-1 text-[11px] font-extrabold ${matches ? "text-leaf-600" : "text-nonveg"}`}>
                    {matches && <Check className="size-3" strokeWidth={3} />}
                    {matches ? "Matches" : "Doesn't match"}
                  </span>
                )}
              </span>
            </Field>
            <div className="flex gap-2.5 rounded-2xl bg-leaf-50 px-3.5 py-3 text-[12px] font-bold leading-normal text-leaf-600">
              <Lock className="size-[18px] flex-none" />
              This one login opens the Counter and Kitchen screens. Guests never need it — they just scan the table QR.
            </div>
            <label className="mb-3 mt-3.5 flex cursor-pointer items-center gap-2.5 text-[12px] font-bold">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="size-[18px] accent-leaf-500" />I agree to the terms &amp; privacy policy
            </label>
            {error && (
              <p role="alert" className="mb-3 animate-[pop-in_.35s_backwards] rounded-[14px] bg-[#fdecea] px-3 py-2.5 text-[12px] font-bold text-nonveg">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={busy}
              className="mt-auto flex h-[50px] items-center justify-center gap-2 rounded-full bg-leaf-500 px-4 text-[14.5px] font-extrabold text-white shadow-[0_10px_22px_rgb(127_165_58/.35)] hover:bg-leaf-600 disabled:opacity-60"
            >
              {busy ? (
                <>
                  <Loader2 className="size-5 animate-spin" />
                  Setting up your restaurant…
                </>
              ) : (
                <>
                  Create my restaurant &amp; start free trial
                  <ArrowRight className="size-[18px]" />
                </>
              )}
            </button>
          </Card>
        </div>
      </form>
    </div>
  );
}
