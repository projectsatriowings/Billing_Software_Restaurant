"use client";

import { createContext, useContext, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { CreditCard } from "lucide-react";
import { StaffGate } from "@/components/staff/StaffGate";
import { CounterSidebar } from "./CounterSidebar";
import { GuideTour } from "./GuideTour";

const SignOut = createContext<() => void>(() => {});

/** Counter pages call this when the server says the sign-in has ended. */
export const useCounterSignOut = () => useContext(SignOut);

/**
 * Frame of every counter page: one PIN check, the sidebar that stays put, and the page
 * content sliding in when you switch pages (instead of the whole screen reloading).
 */
export function CounterShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  return (
    <StaffGate title="Counter sign-in" icon={<CreditCard className="size-8" />}>
      {(onSignedOut) => (
        <SignOut.Provider value={onSignedOut}>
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
          </div>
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
