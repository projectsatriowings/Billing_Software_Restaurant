"use client";

import { useId, useMemo } from "react";
import QRCode from "qrcode";

export type CardStyle = "stand" | "tent" | "sticker";

export const CARD_STYLES: { id: CardStyle; label: string; size: string }[] = [
  { id: "stand", label: "Stand card (A6)", size: "A6 size" },
  { id: "tent", label: "Tent card", size: "folds in half" },
  { id: "sticker", label: "Sticker", size: "6.5 cm square" },
];

/** QR code as crisp SVG squares. High error-correction so the little logo in the middle doesn't break it. */
export function QrSvg({ text, className }: { text: string; className?: string }) {
  const { size, d } = useMemo(() => {
    const { modules } = QRCode.create(text, { errorCorrectionLevel: "H" });
    let path = "";
    for (let r = 0; r < modules.size; r++) {
      for (let c = 0; c < modules.size; c++) if (modules.get(r, c)) path += `M${c} ${r}h1v1h-1z`;
    }
    return { size: modules.size, d: path };
  }, [text]);
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className={className} shapeRendering="crispEdges" role="img" aria-label="QR code">
      <path d={d} fill="#141414" />
    </svg>
  );
}

/** Downloads a plain, large QR picture (for sending to a print shop). */
export async function downloadQrPng(text: string, fileName: string) {
  const href = await QRCode.toDataURL(text, { errorCorrectionLevel: "H", width: 1200, margin: 3 });
  const a = document.createElement("a");
  a.href = href;
  a.download = fileName;
  a.click();
}

function Mark({ logo, className, stroke = 3.4 }: { logo?: string | null; className?: string; stroke?: number }) {
  if (logo) {
    // eslint-disable-next-line @next/next/no-img-element -- a data: URL the shop uploaded
    return <img src={logo} alt="" className={`${className ?? ""} rounded-[0.4em] bg-white object-contain`} />;
  }
  return (
    <svg className={className} viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" aria-hidden="true">
      <path d="M6 34h36" />
      <path d="M10 34a14 14 0 0 1 28 0" />
      <path d="M24 14v-4M21 10h6" />
    </svg>
  );
}

function QrBox({ url, logo, className }: { url: string; logo?: string | null; className: string }) {
  return (
    <div className={`relative rounded-[1.6em] bg-white p-[0.8em] shadow-[0_0_0_0.2em_var(--color-ink)] ${className}`}>
      <QrSvg text={url} className="size-full" />
      <span
        className={`absolute top-1/2 left-1/2 grid size-[2.6em] -translate-1/2 place-items-center overflow-hidden rounded-[0.8em] border-[0.3em] border-white ${
          logo ? "bg-white" : "bg-leaf-500 text-white"
        }`}
      >
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element -- a data: URL the shop uploaded
          <img src={logo} alt="" className="size-full object-contain" />
        ) : (
          <Mark className="size-[1.4em]" stroke={5} />
        )}
      </span>
    </div>
  );
}

function WifiIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" style={{ color: "var(--color-leaf-400)" }} strokeLinecap="round" aria-hidden="true">
      <path d="M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M2 9a15 15 0 0 1 20 0M12 19.5v.01" />
    </svg>
  );
}

export interface CardData {
  table: number;
  seats: number;
  code: string;
  url: string;
  restaurant: string;
  logo?: string | null;
  wifi: { ssid: string; password: string };
  showWifi: boolean;
  showSeats: boolean;
}

/**
 * The card that goes on the table. Every size is in `em`, so the same card is drawn
 * small in the preview and at real paper size when printing (set the font-size).
 *   stand   24.6 × 34.4 em  (A6-ish, portrait)
 *   tent    one face 34.4 × 24.6 em, printed twice (top half upside down) and folded
 *   sticker 20 × 20 em
 */
export function TableCard({ style, d }: { style: CardStyle; d: CardData }) {
  if (style === "sticker") return <Sticker d={d} />;
  if (style === "tent") return <TentFace d={d} />;
  return <StandCard d={d} />;
}

const STEPS = ["Order", "Track", "Pay", "Play games"];

function Curve({ className }: { className: string }) {
  // unique per card: a gradient id shared with a hidden card (the preview, while printing) would draw nothing
  const id = `cg${useId().replace(/:/g, "")}`;
  return (
    <svg className={`absolute inset-x-0 top-0 ${className}`} viewBox="0 0 246 128" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: "var(--color-leaf-100)" }} />
          <stop offset="1" style={{ stopColor: "var(--color-leaf-50)" }} />
        </linearGradient>
      </defs>
      <path d="M0,0 H246 V96 A220,220 0 0,1 0,96 Z" fill={`url(#${id})`} />
    </svg>
  );
}

function StandCard({ d }: { d: CardData }) {
  return (
    <div className="relative flex h-[34.4em] w-[24.6em] flex-col items-center overflow-hidden rounded-[1.6em] bg-white text-ink-text">
      <Curve className="h-[12.8em]" />
      <div className="relative pt-[1.4em] text-center">
        <Mark logo={d.logo} className="mx-auto size-[3em] text-leaf-600" />
        <b className="mt-[0.2em] block text-[1.3em] leading-tight font-extrabold tracking-[0.14em] uppercase">{d.restaurant}</b>
      </div>
      <div className="relative mt-[0.8em] flex items-baseline gap-[0.6em]">
        <small className="text-[1.2em] font-extrabold tracking-[0.17em] text-ink-text/55">TABLE</small>
        <b className="text-[4em] leading-none font-extrabold tracking-[-0.04em]">{d.table}</b>
      </div>
      {d.showSeats && <small className="relative text-[1.05em] font-bold text-ink-text/55">Seats {d.seats}</small>}
      <QrBox url={d.url} logo={d.logo} className={`${d.showSeats ? "mt-[0.6em]" : "mt-[1.1em]"} size-[12.6em]`} />
      <div className="mt-[0.7em] text-[1.5em] leading-tight font-extrabold tracking-[-0.01em]">Scan to order</div>
      <div className="mt-[0.6em] flex gap-[0.6em]">
        {STEPS.map((s) => (
          <span key={s} className="rounded-full bg-leaf-50 px-[0.75em] py-[0.3em] text-[0.95em] font-bold text-leaf-600">{s}</span>
        ))}
      </div>
      <Footer d={d} className="mt-auto" />
    </div>
  );
}

function Footer({ d, className = "" }: { d: CardData; className?: string }) {
  return (
    <div className={`flex w-full items-center gap-[0.8em] bg-ink px-[1.4em] py-[0.8em] text-[1em] font-semibold text-white ${className}`}>
      {d.showWifi ? (
        <>
          <WifiIcon className="size-[1.4em] shrink-0" />
          <span className="truncate">
            Wi-Fi <b className="font-extrabold">{d.wifi.ssid}</b>
            {d.wifi.password ? (
              <>
                {" "}
                · <b className="font-extrabold">{d.wifi.password}</b>
              </>
            ) : (
              " · no password"
            )}
          </span>
        </>
      ) : (
        <span className="truncate">Order from your phone — no app needed</span>
      )}
      <em className="ml-auto font-mono text-[0.9em] font-bold text-white/50 not-italic">{d.code}</em>
    </div>
  );
}

function TentFace({ d }: { d: CardData }) {
  return (
    <div className="relative flex h-[24.6em] w-[34.4em] flex-col overflow-hidden rounded-[1.6em] bg-white text-ink-text">
      <span aria-hidden="true" className="absolute -top-[12em] -left-[8em] size-[30em] rounded-full bg-gradient-to-b from-leaf-100 to-leaf-50" />
      <div className="relative flex flex-1 items-center gap-[2em] px-[2.2em]">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-[0.6em]">
            <Mark logo={d.logo} className="size-[2.4em] shrink-0 text-leaf-600" />
            <b className="text-[1.15em] font-extrabold tracking-[0.1em] whitespace-nowrap uppercase">{d.restaurant}</b>
          </div>
          <div className="mt-[1em] flex items-baseline gap-[0.6em]">
            <small className="text-[1.2em] font-extrabold tracking-[0.17em] text-ink-text/55">TABLE</small>
            <b className="text-[4.4em] leading-none font-extrabold tracking-[-0.04em]">{d.table}</b>
          </div>
          {d.showSeats && <small className="block text-[1.05em] font-bold text-ink-text/55">Seats {d.seats}</small>}
          <div className="mt-[0.8em] text-[1.6em] font-extrabold">Scan to order</div>
          <div className="mt-[0.6em] flex flex-wrap gap-[0.5em]">
            {STEPS.map((s) => (
              <span key={s} className="rounded-full bg-white px-[0.75em] py-[0.3em] text-[0.95em] font-bold text-leaf-600 shadow-[0_0_0_0.1em_var(--color-leaf-100)]">{s}</span>
            ))}
          </div>
        </div>
        <QrBox url={d.url} logo={d.logo} className="size-[13.6em] shrink-0" />
      </div>
      <Footer d={d} />
    </div>
  );
}

function Sticker({ d }: { d: CardData }) {
  return (
    <div className="relative flex size-[20em] flex-col items-center overflow-hidden rounded-[2em] bg-white text-ink-text">
      <div className="mt-[1em] flex items-baseline gap-[0.5em]">
        <small className="text-[1em] font-extrabold tracking-[0.15em] text-ink-text/55">TABLE</small>
        <b className="text-[2.4em] leading-none font-extrabold">{d.table}</b>
      </div>
      <QrBox url={d.url} logo={d.logo} className="mt-[0.7em] size-[11.6em]" />
      <div className="mt-auto flex w-full items-center justify-center gap-[0.5em] bg-ink py-[0.65em] text-[1.1em] font-extrabold text-white">
        <Mark logo={d.logo} className="size-[1.4em] text-leaf-400" stroke={4} /> Scan to order
      </div>
    </div>
  );
}
