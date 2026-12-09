"use client";

import { AnimatePresence, motion } from "motion/react";
import type { OrderStage } from "@/lib/order";
import { STAGE_COPY } from "@/lib/order";
import { mmss } from "@/lib/use-live";

interface Props {
  stage: OrderStage;
  placedAt: number | null;
  itemCount: number;
  table: number;
  /** time left until the slowest unfinished dish is ready, and the total for the progress bar */
  eta: { remainingMs: number; totalMs: number } | null;
}

const BADGE: Record<OrderStage, string> = {
  placed: "bg-ink text-white",
  cooking: "bg-spice text-white",
  ready: "bg-leaf-500 text-white",
  served: "bg-leaf-100 text-leaf-600",
};

const timeFmt = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit" });

export function OrderSummary({ stage, placedAt, itemCount, table, eta }: Props) {
  const copy = STAGE_COPY[stage];
  const active = stage === "placed" || stage === "cooking";
  const counting = Boolean(eta && eta.remainingMs > 0 && active);
  const progress = eta && active ? Math.min(0.97, Math.max(0.03, 1 - eta.remainingMs / eta.totalMs)) : active ? 0.05 : 1;
  const done = stage === "ready" || stage === "served";

  return (
    <section className="rounded-[28px] bg-surface p-4" aria-live="polite">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[11.5px] font-medium text-muted">Order time</p>
          <p className="text-[15px] font-bold">{placedAt ? `Today, ${timeFmt.format(placedAt)}` : "—"}</p>
        </div>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span
            key={stage}
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.8, opacity: 0 }}
            transition={{ type: "spring", stiffness: 380, damping: 24 }}
            className={`rounded-full px-4 py-2 text-[13px] font-semibold ${BADGE[stage]}`}
          >
            {copy.status}
          </motion.span>
        </AnimatePresence>
      </div>

      <div className="mt-3.5 grid grid-cols-3 gap-2">
        <Tile label={counting ? "Ready in" : "Status"}>
          <span className={`tabular-nums ${done ? "text-leaf-600" : ""}`}>
            {counting && eta ? mmss(eta.remainingMs) : stage === "served" ? "Served" : done ? "Ready" : "Any minute"}
          </span>
        </Tile>
        <Tile label="Items">{itemCount}</Tile>
        <Tile label="Table">{table}</Tile>
      </div>

      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white">
        <motion.div
          className="h-full rounded-full"
          initial={false}
          animate={{ width: `${progress * 100}%`, backgroundColor: done ? "var(--color-leaf-500)" : "var(--color-ink)" }}
          transition={{ type: "tween", ease: "linear", duration: 0.9 }}
        />
      </div>
    </section>
  );
}

function Tile({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-white px-2 py-2.5 text-center">
      <p className="text-[10.5px] font-medium text-muted">{label}</p>
      <p className="mt-0.5 text-[15px] font-bold">{children}</p>
    </div>
  );
}
