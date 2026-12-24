"use client";

// Shared pieces of the first-launch screens (register, sign in, plans): the dark brand panel,
// labelled fields and the logo resizer.

import { useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { Check } from "lucide-react";

/** Scoped Deep Plum (#49364A) palette applied only to the Login and Register pages. */
export const AUTH_PLUM_THEME: CSSProperties = {
  "--color-leaf-50": "#f7f4f8",
  "--color-leaf-100": "#eee8f0",
  "--color-leaf-200": "#dcd0df",
  "--color-leaf-300": "#c2adc7",
  "--color-leaf-500": "#49364A",
  "--color-leaf-600": "#3a2a3b",
  "--color-backdrop": "#f3eff4",
} as CSSProperties;

export const inputCls =
  "mt-1.5 h-[42px] w-full rounded-[14px] bg-surface px-3.5 text-[13.5px] font-bold text-ink-text outline-none placeholder:font-semibold placeholder:text-[#b5b5b0] focus:bg-white focus:ring-2 focus:ring-leaf-500";

export function Field({ label, hint, optional, children }: { label: string; hint?: ReactNode; optional?: boolean; children: ReactNode }) {
  return (
    <label className="mb-[11px] block">
      <span className="flex gap-1.5 text-[11.5px] font-bold text-muted">
        {label}
        {optional && <i className="font-semibold not-italic text-[#b5b5b0]">optional</i>}
      </span>
      {children}
      {hint && <span className="mt-1 block text-[11px] font-semibold text-muted">{hint}</span>}
    </label>
  );
}

export function Brand({ dark = true }: { dark?: boolean }) {
  return (
    <div className="flex flex-col items-start gap-3">
      <span className="grid h-[62px] w-[100px] shrink-0 place-items-center overflow-hidden rounded-[16px] bg-[#f8f8f8] p-1.5 shadow-soft">
        {/* eslint-disable-next-line @next/next/no-img-element -- static brand logo in /public */}
        <img src="/software-logo.jpeg" alt="Atriowings" className="size-full object-contain" />
      </span>
      <div>
        <b className="block text-[21px] leading-tight font-extrabold tracking-tight">Atriowings</b>
        <small className={`mt-0.5 block text-[12px] font-semibold ${dark ? "text-white/65" : "text-muted"}`}>Restaurant POS · Counter · Kitchen · QR menu</small>
      </div>
    </div>
  );
}

/** The Deep Plum left panel of the register and sign-in screens. */
export function SidePanel({ title, lead, ticks, card }: { title: ReactNode; lead: string; ticks?: string[]; card?: { title: string; text: string } }) {
  return (
    <aside className="relative hidden w-[380px] flex-none flex-col overflow-hidden bg-gradient-to-b from-[#49364A] to-[#2b1f2c] px-[34px] py-10 text-white lg:flex">
      <span aria-hidden="true" className="absolute -right-[90px] bottom-[120px] size-[300px] rounded-full bg-white/[.06]" />
      <Brand />
      <h1 className="mt-[46px] text-[30px] font-extrabold leading-[1.15] tracking-[-0.6px] [&_em]:not-italic [&_em]:text-[#dfcde3]">{title}</h1>
      <p className="mt-3 text-[13.5px] font-semibold leading-[1.55] text-white/75">{lead}</p>
      {ticks && (
        <div className="relative z-[1] mt-[26px] flex flex-col gap-3">
          {ticks.map((t) => (
            <div key={t} className="flex items-center gap-2.5 text-[13px] font-bold text-white/90">
              <span className="grid size-6 flex-none place-items-center rounded-lg bg-white/15 text-[#e6d6ea]">
                <Check className="size-3.5" strokeWidth={2.5} />
              </span>
              {t}
            </div>
          ))}
        </div>
      )}
      {card && (
        <div className="relative z-[1] mt-auto rounded-[20px] border border-white/15 bg-white/[.09] p-4">
          <b className="block text-[15px] font-extrabold">{card.title}</b>
          <small className="mt-1 block text-[12px] font-semibold leading-normal text-white/70">{card.text}</small>
        </div>
      )}
    </aside>
  );
}

/** Square or wide logo, or the shop's initials. */
export function ShopMark({ name, logo, size = 76 }: { name: string; logo?: string | null; size?: number }) {
  const initials = name.split(/\s+/).map((w) => w[0] ?? "").join("").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 2) || "A";
  const isSoftwareLogo = logo === "/software-logo.jpeg";
  return logo ? (
    // eslint-disable-next-line @next/next/no-img-element -- a data: URL the shop uploaded or static brand logo
    <img
      src={logo}
      alt=""
      style={{ width: isSoftwareLogo ? Math.round(size * 1.55) : size, height: size }}
      className={`rounded-[24px] object-contain shadow-soft ${isSoftwareLogo ? "bg-[#f8f8f8] p-2.5" : "bg-white p-1"}`}
    />
  ) : (
    <span style={{ width: size, height: size, fontSize: size * 0.34 }} className="grid place-items-center rounded-[24px] bg-leaf-500 font-extrabold text-white shadow-[0_12px_26px_color-mix(in_srgb,var(--color-leaf-500)_35%,transparent)]">
      {initials}
    </span>
  );
}

const noop = () => () => {};
/** This server's address as the browser sees it, e.g. "localhost:3000" or "app.atriowings.com". */
export const useHost = () => useSyncExternalStore(noop, () => window.location.host, () => "");

/** Reads an image file and shrinks it to at most 256 px, as a data: URL for the bill and menu. */
export async function resizeLogo(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error("Choose a PNG, JPG or WebP image");
  if (file.size > 8 * 1024 * 1024) throw new Error("That image is too big — under 8 MB please");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, fail) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => fail(new Error("Couldn't read that image"));
      i.src = url;
    });
    const scale = Math.min(1, 256 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.width * scale));
    c.height = Math.max(1, Math.round(img.height * scale));
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    const webp = c.toDataURL("image/webp", 0.9);
    return webp.startsWith("data:image/webp") ? webp : c.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** 0–4: how strong a password looks. */
export function passwordScore(p: string) {
  if (!p) return 0;
  let s = 0;
  if (p.length >= 8) s++;
  if (/[a-z]/i.test(p) && /\d/.test(p)) s++;
  if (p.length >= 12) s++;
  if (/[^a-z0-9]/i.test(p) || (/[a-z]/.test(p) && /[A-Z]/.test(p))) s++;
  return s;
}

/** What /api/staff says about the restaurant on this device. */
export interface TenantView {
  slug: string;
  name: string;
  logo: string | null;
  themeColor?: string | null;
  darkColor?: string | null;
  email: string;
  plan: "starter" | "growth" | "pro" | "enterprise";
  billingCycle: "monthly" | "yearly";
  status: "active" | "trial" | "suspended";
  planExpiresAt: number | null;
  trialDaysLeft: number | null;
  locked: boolean;
  /** has the counter made a Kitchen PIN yet? */
  kitchenPinSet?: boolean;
  /** the counter's guide tour already opened once for this shop (on any device) */
  tourSeen?: boolean;
}

export interface StaffInfo {
  /** signed in to the counter (owner's email + password, or the staff PIN) */
  staff: boolean;
  /** signed in to the kitchen screen (Kitchen PIN, or the staff PIN) */
  kitchen?: boolean;
  mode: "password" | "pin";
  tenant: TenantView | null;
  error?: string;
}

export const fetchStaff = (): Promise<StaffInfo> => fetch("/api/staff", { cache: "no-store" }).then((r) => r.json() as Promise<StaffInfo>);

export const dayText = (ms: number) => new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
export const daysLeftText = (n: number) => (n <= 0 ? "ends today" : n === 1 ? "1 day left" : `${n} days left`);
