"use client";

import { motion } from "motion/react";
import { BellRing, Check, MessageCircle } from "lucide-react";
import type { Waiter } from "@/lib/order";

interface Props {
  waiter: Waiter;
  table: number;
  called: boolean;
  onCall: () => void;
  onMessage: () => void;
}

export function WaiterCard({ waiter, table, called, onCall, onMessage }: Props) {
  return (
    <section className="rounded-[30px] bg-leaf-100 p-2">
      <div className="flex items-center gap-3 rounded-full bg-white p-1.5 pr-2">
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-peach text-[15px] font-extrabold text-ink-text">
          {waiter.initials}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-bold">{waiter.name}</p>
          <p className="text-[11.5px] font-medium text-muted">Your waiter · Table {table}</p>
        </div>
        <motion.button
          type="button"
          whileTap={{ scale: 0.92 }}
          onClick={onMessage}
          aria-label={`Ask ${waiter.name} for something`}
          className="grid size-11 place-items-center rounded-full bg-surface text-ink-text"
        >
          <MessageCircle className="size-[18px]" strokeWidth={2.2} />
        </motion.button>
        <motion.button
          type="button"
          whileTap={{ scale: 0.92 }}
          onClick={onCall}
          aria-label={called ? "Waiter is coming" : "Call the waiter"}
          className={`grid size-11 place-items-center rounded-full transition-colors ${called ? "bg-leaf-500 text-white" : "bg-surface text-ink-text"}`}
        >
          {called ? <Check className="size-[18px]" strokeWidth={2.6} /> : <BellRing className="size-[18px]" strokeWidth={2.2} />}
        </motion.button>
      </div>
    </section>
  );
}
