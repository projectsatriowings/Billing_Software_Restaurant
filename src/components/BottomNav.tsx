"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { BellRing, Gamepad2, House, ReceiptText } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useTableHref } from "@/components/TableLinks";

type Tab = "home" | "orders" | "play" | "waiter";

interface Props {
  table: number;
  active: Tab;
  onCallWaiter?: () => void;
}

const TABS: { id: Tab; label: string; Icon: LucideIcon }[] = [
  { id: "home", label: "Menu", Icon: House },
  { id: "orders", label: "Orders", Icon: ReceiptText },
  { id: "play", label: "Play", Icon: Gamepad2 },
  { id: "waiter", label: "Waiter", Icon: BellRing },
];

/** Floating black capsule with round buttons; the active tab expands into a white pill. */
export function BottomNav({ table, active, onCallWaiter }: Props) {
  const tableHref = useTableHref();
  return (
    <nav
      aria-label="Main"
      className="pointer-events-none fixed inset-x-0 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-30 flex justify-center px-4"
    >
      <div className="pointer-events-auto flex items-center gap-1.5 rounded-full bg-ink p-1.5 shadow-nav">
        {TABS.map(({ id, label, Icon }) => {
          const on = id === active;
          const className = `relative flex h-12 items-center justify-center rounded-full text-[14px] font-semibold transition-colors ${
            on ? "px-5 text-ink-text" : "w-12 border border-white/12 bg-white/[0.06] text-white/80 hover:text-white"
          }`;
          const content = (
            <>
              {on && (
                <motion.span layoutId="nav-active" className="absolute inset-0 rounded-full bg-white [--color-white:#fff]" transition={{ type: "spring", stiffness: 400, damping: 32 }} />
              )}
              <span className="relative flex items-center gap-2">
                <Icon className="size-5" strokeWidth={2} />
                {on ? label : <span className="sr-only">{label}</span>}
              </span>
            </>
          );
          if (id === "waiter") {
            return (
              <button key={id} type="button" onClick={onCallWaiter} className={className}>
                {content}
              </button>
            );
          }
          const href = id === "orders" ? tableHref(`/table/${table}/orders`) : id === "play" ? tableHref(`/table/${table}/play`) : tableHref(`/table/${table}`);
          return (
            // Orders and Play are loaded before the tap, so they open at once (the menu page is kept
            // from the guest's first visit; see staleTimes in next.config)
            <Link key={id} href={href} prefetch={id === "home" ? undefined : true} aria-current={on ? "page" : undefined} className={className}>
              {content}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
