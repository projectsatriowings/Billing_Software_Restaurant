"use client";

import Image from "next/image";
import { AnimatePresence, motion } from "motion/react";
import { Minus, Plus, X } from "lucide-react";
import type { MenuDish } from "@/lib/menu";
import { GST_RATE, formatINR } from "@/lib/order";
import type { Lines } from "@/lib/table-store";

/** Per dish: how many this table already ordered (from any phone), and by whom. */
export type AlreadyOrdered = Record<string, { qty: number; names: string[] }>;

interface Props {
  open: boolean;
  table: number;
  cart: Lines;
  lookup: Map<string, MenuDish>;
  onClose: () => void;
  onAdd: (id: string) => void;
  onRemove: (id: string) => void;
  onPlace: () => void;
  placing?: boolean;
  note: string;
  onNote: (note: string) => void;
  name: string;
  onName: (name: string) => void;
  ordered: AlreadyOrdered;
  soldOut: Set<string>;
}

export function CartSheet({ open, table, cart, lookup, onClose, onAdd, onRemove, onPlace, placing, note, onNote, name, onName, ordered, soldOut }: Props) {
  const lines = Object.entries(cart).flatMap(([id, qty]) => {
    const item = lookup.get(id);
    return item ? [{ item, qty }] : [];
  });
  const subtotal = lines.reduce((s, l) => s + l.item.price * l.qty, 0);
  const gst = Math.round(subtotal * GST_RATE * 100) / 100;

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center">
          <motion.button
            type="button"
            aria-label="Close cart"
            className="absolute inset-0 bg-scrim/35 backdrop-blur-[2px]"
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Your cart"
            className="relative flex max-h-[85dvh] w-full max-w-[440px] flex-col rounded-t-[32px] bg-white pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 320, damping: 32 }}
          >
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line" />
            <div className="mb-3 flex items-center justify-between px-5">
              <div>
                <h2 className="text-[18px] font-extrabold">Your cart</h2>
                <p className="text-[12px] text-muted">Table {table} · goes to the kitchen when you place it</p>
              </div>
              <button type="button" onClick={onClose} aria-label="Close" className="grid size-10 place-items-center rounded-full bg-surface">
                <X className="size-[18px]" />
              </button>
            </div>

            <ul className="no-scrollbar flex-1 space-y-2 overflow-y-auto px-5">
              <AnimatePresence initial={false}>
                {lines.map(({ item, qty }) => (
                  <motion.li
                    key={item.id}
                    layout
                    exit={{ opacity: 0, x: -20 }}
                    className="flex items-center gap-3 rounded-3xl bg-surface p-2 pr-3"
                  >
                    <span className="relative size-14 shrink-0 overflow-hidden rounded-2xl" style={{ background: item.tint }}>
                      <Image src={item.image} alt="" fill sizes="56px" unoptimized={item.image.startsWith("/api/")} className="object-cover" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-bold">{item.name}</span>
                      {soldOut.has(item.id) ? (
                        <span className="text-[12px] font-bold text-nonveg">Sold out — please remove</span>
                      ) : (
                        <span className="text-[12px] font-semibold text-ink-text/60">{formatINR(item.price * qty, { whole: true })}</span>
                      )}
                      {ordered[item.id] && (
                        <span className="mt-0.5 block text-[11.5px] leading-snug font-bold text-[#8a6100]">
                          Already ordered ×{ordered[item.id].qty} at this table
                          {ordered[item.id].names.length > 0 && ` · by ${ordered[item.id].names.join(", ")}`}
                        </span>
                      )}
                    </span>
                    <span className="flex h-9 items-center gap-0.5 rounded-full bg-white p-1 shadow-soft">
                      <button type="button" onClick={() => onRemove(item.id)} aria-label={`Remove one ${item.name}`} className="grid size-7 place-items-center rounded-full active:bg-surface">
                        <Minus className="size-3.5" strokeWidth={2.6} />
                      </button>
                      <span className="w-4 text-center text-[13px] font-bold">{qty}</span>
                      <button type="button" onClick={() => onAdd(item.id)} aria-label={`Add one more ${item.name}`} className="grid size-7 place-items-center rounded-full active:bg-surface">
                        <Plus className="size-3.5" strokeWidth={2.6} />
                      </button>
                    </span>
                  </motion.li>
                ))}
              </AnimatePresence>
              {lines.length === 0 && <li className="py-10 text-center text-[13px] text-muted">Your cart is empty — add something tasty!</li>}
            </ul>

            {lines.length > 0 && (
              <div className="px-5 pt-4">
                <label className="mb-3 block">
                  <span className="mb-1.5 block text-[12px] font-semibold text-ink-text/60">Your name (optional) — friends at the table see who ordered</span>
                  <input
                    value={name}
                    onChange={(e) => onName(e.target.value)}
                    maxLength={30}
                    autoComplete="given-name"
                    placeholder="e.g. Priya"
                    className="h-11 w-full rounded-2xl bg-surface px-4 text-[13.5px] outline-none placeholder:text-muted"
                  />
                </label>
                <label className="mb-3 block">
                  <span className="mb-1.5 block text-[12px] font-semibold text-ink-text/60">Note for the kitchen (optional)</span>
                  <input
                    value={note}
                    onChange={(e) => onNote(e.target.value)}
                    maxLength={200}
                    placeholder="e.g. less spicy, no onion"
                    className="h-11 w-full rounded-2xl bg-surface px-4 text-[13.5px] outline-none placeholder:text-muted"
                  />
                </label>
                <div className="flex justify-between text-[13px] text-ink-text/65">
                  <span>Item total</span>
                  <span className="font-medium text-ink-text">{formatINR(subtotal)}</span>
                </div>
                <div className="mt-1 flex justify-between text-[13px] text-ink-text/65">
                  <span>GST ({Math.round(GST_RATE * 100)}%)</span>
                  <span className="font-medium text-ink-text">{formatINR(gst)}</span>
                </div>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={onPlace}
                  disabled={placing}
                  className="mt-4 flex h-14 w-full items-center justify-between rounded-full bg-ink pr-2 pl-6 text-[15px] font-semibold text-white disabled:opacity-70"
                >
                  {placing ? "Sending to the kitchen…" : "Place order"}
                  <span className="rounded-full bg-white/15 px-4 py-2.5 text-[14px] font-bold">{formatINR(subtotal + gst, { whole: true })}</span>
                </motion.button>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
