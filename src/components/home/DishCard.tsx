"use client";

import Image from "next/image";
import { AnimatePresence, motion } from "motion/react";
import { Flame, Minus, Plus, Star } from "lucide-react";
import type { MenuItem } from "@/lib/menu";
import { formatINR } from "@/lib/order";

interface Props {
  item: MenuItem;
  tint: string;
  qty: number;
  onAdd: () => void;
  onRemove: () => void;
  priority?: boolean;
  soldOut?: boolean;
}

export function DishCard({ item, tint, qty, onAdd, onRemove, priority, soldOut }: Props) {
  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.25 }}
      className={`flex flex-col rounded-[26px] bg-surface p-2 ${soldOut ? "opacity-60 grayscale" : ""}`}
    >
      <div className="relative aspect-[4/3] overflow-hidden rounded-[20px]" style={{ background: tint }}>
        <Image src={item.image} alt={item.name} fill sizes="(max-width: 440px) 45vw, 200px" unoptimized={item.image.startsWith("/api/")} className="object-cover" priority={priority} />
        <span className="absolute top-2 left-2 flex items-center gap-0.5 rounded-full bg-white/90 px-2 py-0.5 text-[10.5px] font-bold backdrop-blur">
          {item.rating ? (
            <>
              <Star className="size-3 fill-amber-400 text-amber-400" />
              {item.rating}
            </>
          ) : (
            <span className="text-leaf-600">New</span>
          )}
        </span>
        {soldOut && (
          <span className="absolute inset-x-0 bottom-0 bg-ink/80 py-1.5 text-center text-[11px] font-bold tracking-wide text-white uppercase">Sold out today</span>
        )}
        {item.bestseller && (
          <span className="absolute top-2 right-2 rounded-full bg-ink px-2 py-0.5 text-[10px] font-semibold text-white">Bestseller</span>
        )}
      </div>

      <div className="flex flex-1 flex-col px-1.5 pt-2.5 pb-1">
        <p className="flex items-start gap-1.5">
          <VegMark veg={item.isVeg} />
          <span className="line-clamp-2 text-[13.5px] leading-tight font-bold">{item.name}</span>
        </p>
        <p className="mt-1 truncate text-[11px] text-ink-text/55">{item.note}</p>
        <div className="mt-auto flex items-center justify-between pt-2.5">
          <span className="flex flex-col">
            <span className="text-[15px] font-extrabold">{formatINR(item.price, { whole: true })}</span>
            <SpiceLevel level={item.spice} />
          </span>
          <AnimatePresence mode="popLayout" initial={false}>
            {soldOut ? (
              <motion.span key="soldout" className="rounded-full bg-white px-3 py-2 text-[11px] font-bold text-muted">Sold out</motion.span>
            ) : qty === 0 ? (
              <motion.button
                key="add"
                type="button"
                onClick={onAdd}
                aria-label={`Add ${item.name}`}
                whileTap={{ scale: 0.9 }}
                initial={{ scale: 0.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.6, opacity: 0 }}
                className="grid size-10 place-items-center rounded-full bg-ink text-white shadow-soft"
              >
                <Plus className="size-[18px]" strokeWidth={2.6} />
              </motion.button>
            ) : (
              <motion.div
                key="stepper"
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.8, opacity: 0 }}
                className="flex h-10 items-center gap-0.5 rounded-full bg-ink p-1 text-white"
              >
                <button type="button" onClick={onRemove} aria-label={`Remove one ${item.name}`} className="grid size-8 place-items-center rounded-full active:bg-white/15">
                  <Minus className="size-4" strokeWidth={2.6} />
                </button>
                <motion.span key={qty} initial={{ y: -6, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="w-4 text-center text-[13px] font-bold">
                  {qty}
                </motion.span>
                <button type="button" onClick={onAdd} aria-label={`Add one more ${item.name}`} className="grid size-8 place-items-center rounded-full active:bg-white/15">
                  <Plus className="size-4" strokeWidth={2.6} />
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </motion.li>
  );
}

function SpiceLevel({ level }: { level: number }) {
  if (!level) return <span className="h-3.5 text-[10px] font-medium text-muted">Not spicy</span>;
  return (
    <span className="flex" role="img" aria-label={`Spice level ${level} of 3`}>
      {[1, 2, 3].map((n) => (
        <Flame key={n} className={`size-3.5 ${n <= level ? "fill-spice text-spice" : "text-ink-text/15"}`} strokeWidth={2} />
      ))}
    </span>
  );
}

export function VegMark({ veg }: { veg: boolean }) {
  return (
    <span
      role="img"
      aria-label={veg ? "Veg" : "Non-veg"}
      className={`mt-0.5 grid size-3 shrink-0 place-items-center rounded-[3px] border-[1.5px] ${veg ? "border-veg" : "border-nonveg"}`}
    >
      {veg ? (
        <span className="size-1.5 rounded-full bg-veg" />
      ) : (
        <span className="size-0 border-x-[3.5px] border-b-[6px] border-x-transparent border-b-nonveg" />
      )}
    </span>
  );
}
