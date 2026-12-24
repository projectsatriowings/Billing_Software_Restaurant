"use client";

import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, CreditCard, X } from "lucide-react";
import { StaffGate } from "@/components/staff/StaffGate";
import { CounterSidebar } from "./CounterSidebar";
import { GuideTour } from "./GuideTour";
import { PaymentReminderModal } from "./PaymentReminderModal";

const SignOut = createContext<() => void>(() => {});
const UnsavedCtx = createContext<(id: string, dirty: boolean) => void>(() => {});

/** Counter pages call this when the server says the sign-in has ended. */
export const useCounterSignOut = () => useContext(SignOut);

/**
 * Registers a form's unsaved state with CounterShell so leaving the page (via sidebar links,
 * internal links, or closing/refreshing the tab) shows an unsaved-changes confirmation popup.
 */
export function useUnsavedGuard(dirty: boolean) {
  const id = useId();
  const report = useContext(UnsavedCtx);
  useEffect(() => {
    report(id, dirty);
    return () => report(id, false);
  }, [id, dirty, report]);
}

/**
 * Frame of every counter page: one PIN check, the sidebar that stays put, and the page
 * content sliding in when you switch pages (instead of the whole screen reloading).
 */
export function CounterShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const dirtyIds = useRef(new Set<string>());
  const [hasUnsaved, setHasUnsaved] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  const reportUnsaved = useCallback((id: string, dirty: boolean) => {
    if (dirty) dirtyIds.current.add(id);
    else dirtyIds.current.delete(id);
    setHasUnsaved(dirtyIds.current.size > 0);
  }, []);

  useEffect(() => {
    if (!hasUnsaved) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    const onDocumentClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const anchor = (e.target as HTMLElement | null)?.closest("a");
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const rawHref = anchor.getAttribute("href");
      if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("mailto:") || rawHref.startsWith("tel:")) return;
      let dest: URL;
      try {
        dest = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }
      if (dest.origin !== window.location.origin) return;
      if (dest.pathname === window.location.pathname && dest.search === window.location.search) return;
      e.preventDefault();
      e.stopPropagation();
      setPendingHref(dest.pathname + dest.search + dest.hash);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPendingHref(null);
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("click", onDocumentClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("click", onDocumentClick, true);
    };
  }, [hasUnsaved]);

  const leaveWithoutSaving = () => {
    const href = pendingHref;
    setPendingHref(null);
    dirtyIds.current.clear();
    setHasUnsaved(false);
    if (href) router.push(href);
  };

  return (
    <StaffGate title="Counter sign-in" icon={<CreditCard className="size-8" />}>
      {(onSignedOut) => (
        <SignOut.Provider value={onSignedOut}>
          <UnsavedCtx.Provider value={reportUnsaved}>
            <div className="flex min-h-dvh flex-col bg-[radial-gradient(1200px_640px_at_42%_45%,#fff_0%,var(--color-backdrop)_72%)] text-ink-text md:flex-row xl:h-dvh xl:overflow-hidden print:block print:h-auto print:overflow-visible print:bg-white">
              <CounterSidebar onSignedOut={onSignedOut} />
              <motion.div
                key={path}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                className="flex min-w-0 flex-1 print:block"
              >
                {children}
              </motion.div>
              {/* first-time guide: stays mounted while it moves between pages */}
              <GuideTour />
              {/* overdue / due this week / trial ending / Super Admin payment reminder popup */}
              <PaymentReminderModal />
            </div>

            <AnimatePresence>
              {pendingHref && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  role="dialog"
                  aria-modal="true"
                  aria-label="Unsaved changes"
                  className="fixed inset-0 z-[70] grid place-items-center bg-scrim/45 p-4 backdrop-blur-xs"
                  onClick={() => setPendingHref(null)}
                >
                  <motion.div
                    initial={{ opacity: 0, scale: 0.94, y: 10 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96, y: 6 }}
                    transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                    className="relative w-full max-w-[400px] rounded-[28px] bg-white p-6 text-center shadow-lift"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      aria-label="Close"
                      onClick={() => setPendingHref(null)}
                      className="absolute top-4 right-4 grid size-8 place-items-center rounded-full bg-surface text-muted hover:bg-line hover:text-ink-text"
                    >
                      <X className="size-4" />
                    </button>

                    <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-[#fcf3dd] text-[#b7791f] ring-6 ring-[#fcf3dd]/50">
                      <AlertTriangle className="size-6" />
                    </div>

                    <h2 className="mt-4 text-[19px] font-extrabold tracking-tight text-ink-text">Save your changes?</h2>
                    <p className="mt-1.5 text-[13.5px] font-medium leading-relaxed text-muted">
                      You edited settings on this page that haven&apos;t been saved yet. Leaving now will discard them.
                    </p>

                    <div className="mt-6 grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={leaveWithoutSaving}
                        className="h-11 rounded-full bg-surface px-4 text-[13px] font-extrabold text-ink-text hover:bg-[#fdecea] hover:text-nonveg"
                      >
                        Discard &amp; leave
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingHref(null)}
                        className="h-11 rounded-full bg-leaf-500 px-4 text-[13px] font-extrabold text-white shadow-[0_8px_18px_color-mix(in_srgb,var(--color-leaf-500)_32%,transparent)] hover:bg-leaf-600"
                      >
                        Stay &amp; save
                      </button>
                    </div>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>
          </UnsavedCtx.Provider>
        </SignOut.Provider>
      )}
    </StaffGate>
  );
}

/** Grey placeholder blocks with a moving shine, shown while a page's data loads. */
export function Skeleton({ className = "" }: { className?: string }) {
  return <span aria-hidden="true" className={`shimmer block rounded-3xl ${className}`} />;
}

/** Loading state shared by the counter pages: header, a row of cards and a grid. */
export function PageSkeleton({ error, cards = 3, tiles = 6 }: { error?: string | null; cards?: number; tiles?: number }) {
  return (
    <main aria-busy="true" className="flex min-w-0 flex-1 flex-col gap-5 py-6 pr-6 pl-9">
      <div className="flex items-start gap-4">
        <div className="space-y-2.5">
          <Skeleton className="h-7 w-64 rounded-xl" />
          <Skeleton className="h-4 w-96 rounded-lg" />
        </div>
        <div className="ml-auto flex gap-3">
          {Array.from({ length: cards }, (_, i) => (
            <Skeleton key={i} className="h-[84px] w-[190px]" />
          ))}
        </div>
      </div>
      <div className="grid flex-1 grid-cols-3 gap-4">
        {Array.from({ length: tiles }, (_, i) => (
          <Skeleton key={i} className="min-h-[160px]" />
        ))}
      </div>
      {error && (
        <p role="alert" className="fixed bottom-6 left-1/2 -translate-x-1/2 rounded-full bg-ink px-5 py-3 text-[13.5px] font-bold text-white shadow-nav">
          {error} — trying again…
        </p>
      )}
    </main>
  );
}
