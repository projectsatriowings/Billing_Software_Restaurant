"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { fetchStaff } from "@/components/onboard/kit";

/** Fire this (from Shop settings) to show the guide again. */
export const TOUR_EVENT = "atriowings:tour";
export const startTour = () => window.dispatchEvent(new Event(TOUR_EVENT));

interface Step {
  path: string;
  /** the element to point at: data-tour="…" on the page */
  target: string;
  page: string;
  title: string;
  body: string;
  points?: string[];
}

const STEPS: Step[] = [
  {
    path: "/counter",
    target: "floor",
    page: "Dashboard",
    title: "Your live floor",
    body: "Every table shows here with its live status — free, ordered, cooking, eating, bill. Tap a table to see its order and settle the bill.",
    points: ["Waiter calls and bill requests pop up under “Needs you”", "Tables appear here once you add them in Tables & QR"],
  },
  {
    path: "/counter/tables",
    target: "add-table",
    page: "Tables & QR",
    title: "Add your tables",
    body: "Press Add table, give it a number and the seats. Its QR code is made at once.",
    points: ["Print the QR card and put it on that table", "Guests scan it, see your menu and order", "The order shows up on the counter and in the kitchen"],
  },
  {
    path: "/counter/menu",
    target: "add-category",
    page: "Menu",
    title: "Build your menu",
    body: "Start with a category — Starters, Main course, Drinks — then press Add dish for each dish with its price and photo.",
    points: ["Guests see changes on their phones straight away", "Mark a dish sold out for today with one tap"],
  },
  {
    path: "/counter/kitchen",
    target: "kitchen-mode",
    page: "Kitchen setup",
    title: "Send orders to the kitchen",
    body: "One kitchen, or separate sections like a chaat counter and a dessert counter — each gets its own list of orders.",
    points: ["Open the kitchen screen on a tablet or second screen with the same login"],
  },
  {
    path: "/counter/takeaway",
    target: "takeaway-token",
    page: "Takeaway",
    title: "Parcel orders",
    body: "Bill takeaway orders here. The customer pays first and gets a token number, and the kitchen cooks it under that token.",
  },
  {
    path: "/counter/settings",
    target: "payments",
    page: "Payments & Wi-Fi",
    title: "How you take money",
    body: "Add your UPI ID and choose UPI, card and cash. Stay in test mode until you're ready — no money moves.",
    points: ["Your bank details never go into the app — only the UPI ID", "Share the guest Wi-Fi on the same page"],
  },
  {
    path: "/counter/shop",
    target: "replay-guide",
    page: "Shop settings",
    title: "Your shop details",
    body: "Name, logo, address and bill details from your registration — change them any time. You can replay this guide from this page.",
  },
];

const PAD = 8; // space around the highlighted element
const GAP = 16; // space between it and the tip
const TIP_W = 400;

type Rect = { left: number; top: number; width: number; height: number };

/**
 * The first-time guide on the counter: one tip per page, pointing at the button that matters.
 * It starts by itself the first time a new restaurant signs in on this device, can be skipped
 * at any step, and comes back from Shop settings → Show the guide again.
 */
export function GuideTour() {
  const router = useRouter();
  const pathname = usePathname();
  const [step, setStep] = useState<number | null>(null);
  // the highlighted element, tagged with its step so an old step's spot never shows on the next one
  const [found, setFound] = useState<{ step: number; rect: Rect } | null>(null);
  const [tipH, setTipH] = useState(260);
  const [view, setView] = useState({ w: 1280, h: 800 });
  const keyRef = useRef<string | null>(null);
  const [tipEl, setTipEl] = useState<HTMLDivElement | null>(null);

  // /r/<name>/counter/… keeps its prefix while the tour moves between pages
  const prefix = pathname.match(/^\/r\/[^/]+/)?.[0] ?? "";
  const here = pathname.slice(prefix.length) || "/";

  // first sign-in of a registered restaurant on this device: start by itself
  useEffect(() => {
    let alive = true;
    fetchStaff()
      .then((d) => {
        if (!alive || d.mode !== "password" || !d.tenant) return;
        keyRef.current = `atriowings:tour-done:${d.tenant.slug}`;
        if (!localStorage.getItem(keyRef.current)) setTimeout(() => alive && setStep((s) => s ?? 0), 900);
      })
      .catch(() => {});
    const again = () => setStep(0);
    window.addEventListener(TOUR_EVENT, again);
    return () => {
      alive = false;
      window.removeEventListener(TOUR_EVENT, again);
    };
  }, []);

  const finish = useCallback(() => {
    if (keyRef.current) localStorage.setItem(keyRef.current, String(Date.now()));
    setStep(null);
    setFound(null);
  }, []);

  const current = step === null ? null : STEPS[step];

  // open the step's page
  useEffect(() => {
    if (current && here !== current.path) router.push(prefix + current.path);
  }, [current, here, prefix, router]);

  // find the element to point at (pages load their data first) and follow it as the window changes
  useEffect(() => {
    if (!current || step === null) return;
    let el: Element | null = null;
    let tries = 0;
    let scrolled = false;
    const measure = () => {
      setView({ w: window.innerWidth, h: window.innerHeight });
      el = here === current.path ? document.querySelector(`[data-tour="${current.target}"]`) : null;
      if (!el) {
        tries++;
        if (tries > 25) setFound(null); // not there (yet): the tip shows in the middle
        return;
      }
      if (!scrolled) {
        el.scrollIntoView({ block: "nearest", inline: "nearest" });
        scrolled = true;
      }
      const r = el.getBoundingClientRect();
      setFound((prev) =>
        prev && prev.step === step && prev.rect.left === r.left && prev.rect.top === r.top && prev.rect.width === r.width && prev.rect.height === r.height
          ? prev
          : { step, rect: { left: r.left, top: r.top, width: r.width, height: r.height } },
      );
    };
    const first = setTimeout(measure, 0);
    const timer = setInterval(measure, 150);
    window.addEventListener("resize", measure);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      window.removeEventListener("resize", measure);
    };
  }, [current, here, step]);

  // the tip's height, so it never runs off the screen
  useEffect(() => {
    if (!tipEl) return;
    const ro = new ResizeObserver(() => setTipH(tipEl.offsetHeight));
    ro.observe(tipEl);
    return () => ro.disconnect();
  }, [tipEl]);

  // keyboard: Esc skips, arrows move
  useEffect(() => {
    if (step === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
      if (e.key === "ArrowRight") setStep((s) => (s === null ? s : s + 1 < STEPS.length ? s + 1 : (finish(), null)));
      if (e.key === "ArrowLeft") setStep((s) => (s ? s - 1 : s));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, finish]);

  if (step === null || !current) return null;
  const last = step === STEPS.length - 1;
  const rect = found?.step === step ? found.rect : null;
  const hole = rect && { left: rect.left - PAD, top: rect.top - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2 };
  const tip = placeTip(hole, tipH, view);

  return (
    <div className="fixed inset-0 z-[60] print:hidden" role="dialog" aria-modal="true" aria-label={`Guide: ${current.title}`}>
      {/* the page stays visible but can't be clicked while the guide is open */}
      {hole ? (
        <motion.div
          initial={false}
          animate={hole}
          transition={{ type: "spring", stiffness: 260, damping: 32 }}
          className="pointer-events-none absolute rounded-[18px] shadow-[0_0_0_4px_var(--color-leaf-500),0_0_0_9999px_rgb(20_20_20/0.58)]"
        />
      ) : (
        <div className="absolute inset-0 bg-ink/58" />
      )}
      <div className="absolute inset-0" />

      <AnimatePresence mode="wait">
        <motion.div
          key={step}
          ref={setTipEl}
          initial={{ opacity: 0, y: 8, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.22 }}
          style={{ left: tip.left, top: tip.top, width: TIP_W }}
          className="absolute rounded-[26px] bg-white px-6 pt-5 pb-5 text-ink shadow-[0_30px_80px_rgb(0_0_0/0.28)]"
        >
          <div className="flex items-center justify-between gap-3">
            <span className="rounded-full bg-leaf-50 px-2.5 py-1 text-[12px] font-extrabold text-leaf-600">
              Step {step + 1} of {STEPS.length} · {current.page}
            </span>
            <button type="button" onClick={finish} aria-label="Close the guide" className="grid size-8 place-items-center rounded-full bg-surface hover:bg-line">
              <X className="size-4" />
            </button>
          </div>
          <h2 className="mt-2.5 text-[20px] leading-tight font-extrabold tracking-tight">{current.title}</h2>
          <p className="mt-1.5 text-[14px] leading-relaxed font-semibold text-ink/65">{current.body}</p>
          {current.points && (
            <ul className="mt-3 space-y-1.5">
              {current.points.map((p, i) => (
                <li key={p} className="flex items-start gap-2.5 text-[13px] font-bold">
                  <span className="grid size-5 shrink-0 place-items-center rounded-full bg-leaf-50 text-[11px] font-extrabold text-leaf-600">{i + 1}</span>
                  <span className="pt-px">{p}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-4 flex items-center gap-2">
            <div className="flex flex-1 gap-1" aria-hidden="true">
              {STEPS.map((_, i) => (
                <span key={i} className={`h-2 rounded-full transition-all ${i === step ? "w-5 bg-leaf-500" : i < step ? "w-2 bg-leaf-300" : "w-2 bg-line"}`} />
              ))}
            </div>
            {!last && (
              <button type="button" onClick={finish} className="px-2 text-[13px] font-extrabold text-muted hover:text-ink">
                Skip tour
              </button>
            )}
            {step > 0 && (
              <button type="button" onClick={() => setStep(step - 1)} className="h-10 rounded-full bg-surface px-4 text-[14px] font-extrabold hover:bg-line">
                Back
              </button>
            )}
            <button
              type="button"
              autoFocus
              onClick={() => (last ? finish() : setStep(step + 1))}
              className="h-10 rounded-full bg-ink px-5 text-[14px] font-extrabold text-white hover:bg-ink-soft"
            >
              {last ? "Finish" : "Next"}
            </button>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

/** Where the tip goes: under the highlight, else above, beside it, or (for a big area) inside its top-right corner. */
function placeTip(hole: Rect | null, tipH: number, view: { w: number; h: number }) {
  const clampX = (x: number) => Math.min(Math.max(16, x), view.w - TIP_W - 16);
  const clampY = (y: number) => Math.min(Math.max(16, y), view.h - tipH - 16);
  if (!hole) return { left: (view.w - TIP_W) / 2, top: Math.max(16, (view.h - tipH) / 2) };
  const centerX = hole.left + hole.width / 2 - TIP_W / 2;
  if (hole.top + hole.height + GAP + tipH <= view.h - 16) return { left: clampX(centerX), top: hole.top + hole.height + GAP };
  if (hole.top - GAP - tipH >= 16) return { left: clampX(centerX), top: hole.top - GAP - tipH };
  if (hole.left + hole.width + GAP + TIP_W <= view.w - 16) return { left: hole.left + hole.width + GAP, top: clampY(hole.top) };
  if (hole.left - GAP - TIP_W >= 16) return { left: hole.left - GAP - TIP_W, top: clampY(hole.top) };
  return { left: clampX(hole.left + hole.width - TIP_W - 24), top: clampY(hole.top + 24) };
}
