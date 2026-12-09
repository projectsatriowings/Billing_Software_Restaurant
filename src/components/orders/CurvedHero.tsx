"use client";

import { AnimatePresence, motion } from "motion/react";
import { Check, ClipboardList, ConciergeBell, Flame, Search, ShoppingBag, Smile, UtensilsCrossed } from "lucide-react";
import type { OrderStage } from "@/lib/order";
import { STAGES } from "@/lib/order";
import { ChefMascot } from "@/components/mascot/ChefMascot";
import type { MascotState } from "@/components/mascot/mascot";
import { ChefAvatar } from "./ChefAvatar";
import {
  CHEF, HERO_PATH, STAGE_ANGLES, STAGE_FILL, TRACK_FROM, TRACK_TO, VIEW_H, VIEW_W, arcPath, pctX, pctY, pointAt,
} from "./geometry";

const STAGE_META = [
  { label: "Placed", Icon: ClipboardList },
  { label: "Cooking", Icon: Flame },
  { label: "Ready", Icon: ConciergeBell },
  { label: "Served", Icon: Smile },
];

const TRACK_D = arcPath(TRACK_FROM, TRACK_TO);

interface Props {
  table: number;
  orderId: string;
  stage: OrderStage;
  chefName: string;
  pillText: string;
  cartCount: number;
  mascotState: MascotState;
  mascotClips: readonly MascotState[];
  onMascotOneShotEnd: () => void;
  /** Only wired up in development: tap the chef to step through the stages. */
  onChefTap?: () => void;
}

export function CurvedHero({
  table, orderId, stage, chefName, pillText, cartCount, mascotState, mascotClips, onMascotOneShotEnd, onChefTap,
}: Props) {
  const current = STAGES.indexOf(stage);
  const fill = (STAGE_FILL[current] - TRACK_FROM) / (TRACK_TO - TRACK_FROM);
  const done = stage === "ready" || stage === "served";

  return (
    <header className="relative w-full select-none" style={{ aspectRatio: `${VIEW_W} / ${VIEW_H}` }}>
      {/* pastel background with the C-shaped curve */}
      <svg className="absolute inset-0 h-full w-full" viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} aria-hidden="true">
        <defs>
          <linearGradient id="heroG" x1="0" y1="0" x2="0.35" y2="1">
            <stop offset="0" style={{ stopColor: "var(--color-hero-top)" }} />
            <stop offset="1" style={{ stopColor: "var(--color-hero-bottom)" }} />
          </linearGradient>
          <clipPath id="heroClip">
            <path d={HERO_PATH} />
          </clipPath>
        </defs>
        <g clipPath="url(#heroClip)">
          <path d={HERO_PATH} fill="url(#heroG)" />
          {/* soft decorative swirls */}
          <g fill="none" stroke="#fff" strokeWidth="1.6" opacity=".55">
            <path d="M-30 150 C 40 90, 110 210, 190 150 S 330 70, 420 130" />
            <path d="M-30 230 C 60 180, 120 290, 210 235 S 340 170, 420 220" />
          </g>
          <circle cx="352" cy="36" r="120" fill="#fff" opacity=".22" />
        </g>
        {/* order progress along the curve */}
        <path d={TRACK_D} fill="none" stroke="#fff" strokeWidth="2" strokeDasharray="1 7" strokeLinecap="round" />
        <motion.path
          d={TRACK_D}
          fill="none"
          stroke="var(--color-ink-text)"
          strokeWidth="2.5"
          strokeLinecap="round"
          initial={false}
          animate={{ pathLength: fill }}
          transition={{ type: "spring", stiffness: 60, damping: 18 }}
        />
      </svg>

      {/* top bar */}
      <div className="absolute inset-x-4 top-4 grid grid-cols-[1fr_auto_1fr] items-center gap-2 min-[380px]:inset-x-5">
        <div className="grid size-11 place-items-center rounded-full bg-white text-leaf-600 shadow-soft">
          <UtensilsCrossed className="size-5" strokeWidth={2.2} />
        </div>
        <div className="text-center whitespace-nowrap">
          <h1 className="text-[17px] leading-tight font-extrabold tracking-tight">Your Order</h1>
          <p className="text-[11.5px] font-medium text-ink-text/55">
            Table {table} · #{orderId}
          </p>
        </div>
        <div className="flex justify-self-end gap-2">
          <IconButton label="Search the menu">
            <Search className="size-[18px]" strokeWidth={2.2} />
          </IconButton>
          <IconButton label={`Cart, ${cartCount} items`}>
            <ShoppingBag className="size-[18px]" strokeWidth={2.2} />
            {cartCount > 0 && (
              <span className="absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full border-2 border-white bg-ink px-1 text-[10px] font-bold text-white">
                {cartCount}
              </span>
            )}
          </IconButton>
        </div>
      </div>

      {/* chef avatar inside the curve */}
      <button
        type="button"
        onClick={onChefTap}
        aria-label={`${chefName} ${pillText}`}
        className="absolute left-1/2 -translate-x-1/2 rounded-full outline-none focus-visible:ring-4 focus-visible:ring-ink-text/20"
        style={{ top: pctY(CHEF.top), width: pctX(CHEF.size), aspectRatio: "1" }}
      >
        <svg className="absolute -inset-[8%] animate-spin-slow" viewBox="0 0 178 178" aria-hidden="true">
          <circle cx="89" cy="89" r="86" fill="none" stroke="#fff" strokeWidth="2" strokeDasharray="2 9 18 9" strokeLinecap="round" />
        </svg>
        <span className="absolute inset-0 rounded-full bg-white shadow-lift" />
        <span className="absolute inset-[5px] overflow-hidden rounded-full bg-white">
          <ChefMascot
            state={mascotState}
            clips={mascotClips}
            onOneShotEnd={onMascotOneShotEnd}
            fallback={<ChefAvatar pose={stage} />}
          />
        </span>
      </button>

      {/* status pill */}
      <div className="absolute left-1/2 z-10 -translate-x-1/2" style={{ top: pctY(CHEF.top + CHEF.size - 8) }}>
        <motion.div
          layout
          className="flex items-center gap-2 overflow-hidden rounded-full bg-ink py-[7px] pr-4 pl-3 text-xs font-semibold whitespace-nowrap text-white shadow-lift"
        >
          <span className={`size-2 shrink-0 rounded-full animate-pulse-dot ${done ? "bg-leaf-300" : "bg-[#FFC266]"}`} />
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={pillText}
              initial={{ y: 14, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -14, opacity: 0 }}
              transition={{ duration: 0.25 }}
            >
              {chefName} {pillText}
            </motion.span>
          </AnimatePresence>
        </motion.div>
      </div>

      {/* stage nodes along the arc */}
      <ol aria-label="Order progress">
        {STAGE_META.map(({ label, Icon }, i) => {
          const [x, y] = pointAt(STAGE_ANGLES[i]);
          const isDone = i < current || (i === current && stage === "served");
          const isNow = i === current && !isDone;
          return (
            <li key={label} className="absolute" style={{ left: pctX(x), top: pctY(y) }} aria-current={isNow ? "step" : undefined}>
              <motion.span
                className={[
                  "absolute grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full transition-colors duration-300",
                  isNow
                    ? "size-[42px] bg-ink text-white animate-ring"
                    : isDone
                      ? "size-9 bg-white text-leaf-600 shadow-soft"
                      : "size-9 border border-white bg-white/55 text-ink-text/40",
                ].join(" ")}
                initial={false}
                animate={{ scale: isNow ? 1 : 0.97 }}
                transition={{ type: "spring", stiffness: 300, damping: 18 }}
              >
                <Icon className="size-[17px]" strokeWidth={2.2} />
                <AnimatePresence>
                  {isDone && (
                    <motion.span
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      exit={{ scale: 0 }}
                      className="absolute -top-0.5 -right-0.5 grid size-[15px] place-items-center rounded-full border-2 border-white bg-leaf-500 text-white"
                    >
                      <Check className="size-2" strokeWidth={4} />
                    </motion.span>
                  )}
                </AnimatePresence>
              </motion.span>
              <span
                className={`absolute left-0 -translate-x-1/2 text-[11px] whitespace-nowrap ${
                  isNow ? "font-bold text-ink-text" : isDone ? "font-semibold text-ink-text/70" : "font-medium text-ink-text/45"
                }`}
                style={{ top: isNow ? 25 : 22 }}
              >
                {label}
              </span>
            </li>
          );
        })}
      </ol>
    </header>
  );
}

function IconButton({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      className="relative grid size-11 place-items-center rounded-full bg-white text-ink-text shadow-soft transition active:scale-95"
    >
      {children}
    </button>
  );
}
