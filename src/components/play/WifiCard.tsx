"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Copy, QrCode, Wifi } from "lucide-react";
import QRCode from "qrcode";
import { wifiQrPayload } from "@/lib/restaurant";

/**
 * Free Wi-Fi details. A web page can't switch a phone's Wi-Fi by itself, so we show the name,
 * a copy-password button, and a Wi-Fi QR code a friend can scan with their camera to join.
 */
export function WifiCard({ wifi }: { wifi: { ssid: string; password: string } }) {
  const { ssid, password } = wifi;
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [svg, setSvg] = useState("");

  // the shop can change its Wi-Fi at any time, so the QR is redrawn for the current name and password
  useEffect(() => {
    if (!showQr) return;
    let live = true;
    void QRCode.toString(wifiQrPayload(ssid, password), { type: "svg", margin: 1, color: { dark: "#141414", light: "#ffffff" } }).then((s) => live && setSvg(s));
    return () => {
      live = false;
    };
  }, [showQr, ssid, password]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard blocked — the password is visible anyway */
    }
  };

  return (
    <section className="rounded-[30px] bg-sky p-2">
      <div className="flex items-center gap-3 rounded-full bg-white p-1.5 pr-2">
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-ink text-white">
          <Wifi className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-bold">Free Wi-Fi · {ssid}</p>
          <p className="truncate text-[11.5px] font-medium text-muted">
            {password ? (
              <>
                Password: <span className="font-mono text-ink-text">{password}</span>
              </>
            ) : (
              "No password needed"
            )}
          </p>
        </div>
        {password && (
          <button type="button" onClick={() => void copy()} aria-label="Copy Wi-Fi password" className="grid size-11 place-items-center rounded-full bg-surface">
            {copied ? <Check className="size-[18px] text-leaf-600" strokeWidth={2.6} /> : <Copy className="size-[18px]" />}
          </button>
        )}
        <button
          type="button"
          onClick={() => setShowQr((s) => !s)}
          aria-label={showQr ? "Hide Wi-Fi QR code" : "Show Wi-Fi QR code"}
          aria-expanded={showQr}
          className={`grid size-11 place-items-center rounded-full ${showQr ? "bg-ink text-white" : "bg-surface"}`}
        >
          <QrCode className="size-[18px]" />
        </button>
      </div>
      <AnimatePresence initial={false}>
        {showQr && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="flex items-center gap-4 p-3">
              <div className="size-28 shrink-0 overflow-hidden rounded-2xl bg-white p-1.5" dangerouslySetInnerHTML={{ __html: svg }} />
              <p className="text-[12.5px] leading-relaxed text-ink-text/70">
                Friends at your table can <b>scan this with their camera</b> to join the Wi-Fi — then open the table QR to play along.
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
