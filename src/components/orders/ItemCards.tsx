"use client";

import Image from "next/image";
import { AnimatePresence, motion } from "motion/react";
import { Flame, UserRound } from "lucide-react";
import type { ItemStatus, OrderItem } from "@/lib/order";
import { formatINR } from "@/lib/order";
import { mmss } from "@/lib/use-live";

const STATUS: Record<ItemStatus, { label: string; dot: string }> = {
  queued: { label: "Queued", dot: "bg-muted" },
  cooking: { label: "Cooking", dot: "bg-spice" },
  ready: { label: "Ready", dot: "bg-leaf-500" },
  served: { label: "Served", dot: "bg-ink" },
};

export function ItemCards({ items, now }: { items: (OrderItem & { readyAt?: number; by?: string })[]; now?: number }) {
  const count = items.reduce((n, i) => n + i.qty, 0);

  return (
    <section>
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="text-[17px] font-bold">Items</h2>
        <span className="text-[13px] font-semibold text-leaf-600">{count} items</span>
      </div>

      <ul className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 px-4 pb-1">
        {items.map((item, i) => (
          <li key={item.id} className="w-[164px] shrink-0 snap-start rounded-[26px] bg-surface p-2">
            <div className="relative h-[124px] overflow-hidden rounded-[20px]" style={{ background: item.tint }}>
              <Image
                src={item.image}
                alt={item.name}
                fill
                sizes="164px"
                className="object-cover"
                priority={i < 2}
              />
              <span className="absolute top-2 left-2 rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-bold backdrop-blur">
                ×{item.qty}
              </span>
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.span
                  key={item.status}
                  initial={{ scale: 0.7, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.7, opacity: 0 }}
                  transition={{ type: "spring", stiffness: 400, damping: 22 }}
                  className="absolute bottom-2 left-2 inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold shadow-soft"
                >
                  <span className={`size-1.5 rounded-full ${STATUS[item.status].dot}`} />
                  {STATUS[item.status].label}
                  {item.status === "cooking" && item.readyAt && now && item.readyAt - now > 0 ? (
                    <span className="tabular-nums text-ink-text/50">· {mmss(item.readyAt - now)}</span>
                  ) : null}
                </motion.span>
              </AnimatePresence>
            </div>

            <div className="px-1.5 pt-2.5 pb-1">
              <p className="truncate text-[14px] font-bold">{item.name}</p>
              <p className="mt-0.5 flex items-center gap-1.5 text-[11px] font-medium text-muted">
                <VegMark veg={item.isVeg} />
                {item.isVeg ? "Veg" : "Non-veg"}
              </p>
              {item.by ? (
                <p className="mt-1 flex items-center gap-1 truncate text-[11px] font-semibold text-leaf-600">
                  <UserRound className="size-3 shrink-0" /> <span className="truncate">by {item.by}</span>
                </p>
              ) : (
                <p className="mt-1 truncate text-[11px] text-ink-text/60">{item.note}</p>
              )}
              <div className="mt-2 flex items-center justify-between">
                <span className="text-[15px] font-extrabold">{formatINR(item.qty * item.price, { whole: true })}</span>
                <SpiceLevel level={item.spice} />
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function SpiceLevel({ level }: { level: number }) {
  return (
    <span className="flex" role="img" aria-label={level ? `Spice level ${level} of 3` : "Not spicy"}>
      {[1, 2, 3].map((n) => (
        <Flame
          key={n}
          className={`size-3.5 ${n <= level ? "fill-spice text-spice" : "text-ink-text/15"}`}
          strokeWidth={2}
        />
      ))}
    </span>
  );
}

function VegMark({ veg }: { veg: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`grid size-3 shrink-0 place-items-center rounded-[3px] border-[1.5px] ${veg ? "border-veg" : "border-nonveg"}`}
    >
      {veg ? (
        <span className="size-1.5 rounded-full bg-veg" />
      ) : (
        <span className="size-0 border-x-[3.5px] border-b-[6px] border-x-transparent border-b-nonveg" />
      )}
    </span>
  );
}
