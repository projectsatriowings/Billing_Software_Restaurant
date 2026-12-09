"use client";

import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";

export const QUICK_REQUESTS = [
  { id: "water", emoji: "💧", label: "Water" },
  { id: "plates", emoji: "🍽️", label: "Extra plates" },
  { id: "cutlery", emoji: "🥄", label: "Spoons & forks" },
  { id: "tissues", emoji: "🧻", label: "Tissues" },
  { id: "chutney", emoji: "🌶️", label: "Extra chutney" },
  { id: "clean", emoji: "🧽", label: "Clean the table" },
] as const;

export type QuickRequest = (typeof QUICK_REQUESTS)[number];

interface Props {
  open: boolean;
  waiterName: string;
  onClose: () => void;
  onPick: (request: QuickRequest) => void;
}

export function QuickRequestSheet({ open, waiterName, onClose, onPick }: Props) {
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center">
          <motion.button
            type="button"
            aria-label="Close"
            className="absolute inset-0 bg-scrim/35 backdrop-blur-[2px]"
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={`Ask ${waiterName} for something`}
            className="relative w-full max-w-[440px] rounded-t-[32px] bg-white px-5 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 320, damping: 32 }}
          >
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-line" />
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-[17px] font-bold">Ask {waiterName.split(" ")[0]} for…</h2>
                <p className="text-[12px] text-muted">They&apos;ll bring it to your table</p>
              </div>
              <button type="button" onClick={onClose} aria-label="Close" className="grid size-10 place-items-center rounded-full bg-surface">
                <X className="size-[18px]" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {QUICK_REQUESTS.map((r) => (
                <motion.button
                  key={r.id}
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  onClick={() => onPick(r)}
                  className="flex flex-col items-center gap-1.5 rounded-3xl bg-surface px-2 py-3.5 text-[12px] font-semibold"
                >
                  <span className="text-2xl" aria-hidden="true">{r.emoji}</span>
                  {r.label}
                </motion.button>
              ))}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
