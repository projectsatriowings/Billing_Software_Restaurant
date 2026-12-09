"use client";

import { motion } from "motion/react";
import type { GameKind } from "@/lib/games-rules";
import { GAMES } from "@/lib/games-rules";

/* ---------- marks ---------- */

export function XMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <path d="M10 10 L30 30 M30 10 L10 30" stroke="currentColor" strokeWidth="6" strokeLinecap="round" fill="none" />
    </svg>
  );
}

export function OMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <circle cx="20" cy="20" r="11" stroke="currentColor" strokeWidth="6" fill="none" />
    </svg>
  );
}

/** Seat 0 = X (ink) / orange disc, seat 1 = O (green) / green disc */
export const SEAT_COLOR = ["text-ink-text", "text-leaf-600"] as const;
export const DISC_COLOR = ["bg-spice", "bg-leaf-500"] as const;

export function SeatMark({ kind, seat, className = "size-5" }: { kind: GameKind; seat: 0 | 1; className?: string }) {
  if (kind === "four" || kind === "dots") return <span className={`inline-block rounded-full ${DISC_COLOR[seat]} ${className}`} />;
  return seat === 0 ? <XMark className={`${SEAT_COLOR[0]} ${className}`} /> : <OMark className={`${SEAT_COLOR[1]} ${className}`} />;
}

/* ---------- XO ---------- */

export function XOBoard({ board, line, canPlay, onMove }: { board: number[]; line: number[]; canPlay: boolean; onMove: (i: number) => void }) {
  return (
    <div className="mx-auto grid w-full max-w-[300px] grid-cols-3 gap-2.5" role="grid" aria-label="XO board">
      {board.map((v, i) => {
        const win = line.includes(i);
        return (
          <button
            key={i}
            type="button"
            role="gridcell"
            aria-label={v === 0 ? `Empty square ${i + 1}` : v === 1 ? "X" : "O"}
            disabled={!canPlay || v !== 0}
            onClick={() => onMove(i)}
            className={`grid aspect-square place-items-center rounded-3xl transition-colors ${
              win ? "bg-leaf-100" : "bg-white"
            } ${canPlay && v === 0 ? "active:scale-95 hover:bg-white/70" : ""} shadow-soft`}
          >
            {v !== 0 && (
              <motion.span initial={{ scale: 0.3, opacity: 0, rotate: -20 }} animate={{ scale: 1, opacity: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 420, damping: 20 }}>
                {v === 1 ? <XMark className="size-14 text-ink-text" /> : <OMark className="size-14 text-leaf-600" />}
              </motion.span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- Four in a Row ---------- */

export function FourBoard({ board, line, lastMove, canPlay, onMove }: { board: number[]; line: number[]; lastMove: number | null; canPlay: boolean; onMove: (col: number) => void }) {
  const { cols, rows } = GAMES.four;
  // the cell index of the last dropped disc (top-most filled cell in that column)
  let lastCell = -1;
  if (lastMove !== null) {
    for (let r = 0; r < rows; r++) if (board[r * cols + lastMove] !== 0) { lastCell = r * cols + lastMove; break; }
  }
  return (
    <div className="relative mx-auto w-full max-w-[340px] rounded-[26px] bg-sky p-2.5 shadow-soft" role="grid" aria-label="Four in a Row board">
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
        {board.map((v, i) => {
          const r = Math.floor(i / cols);
          const win = line.includes(i);
          return (
            <div key={i} className="relative aspect-square overflow-hidden rounded-full bg-white/90">
              {v !== 0 && (
                <motion.span
                  key={`${i}-${v}`}
                  initial={i === lastCell ? { y: `-${(r + 1) * 115}%` } : false}
                  animate={{ y: 0 }}
                  transition={{ type: "spring", stiffness: 260, damping: 22 }}
                  className={`absolute inset-[8%] rounded-full ${DISC_COLOR[v - 1]} ${win ? "ring-4 ring-white ring-offset-2 ring-offset-ink" : ""}`}
                />
              )}
            </div>
          );
        })}
      </div>
      {/* one tap target per column */}
      <div className="absolute inset-2.5 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
        {Array.from({ length: cols }, (_, c) => (
          <button
            key={c}
            type="button"
            aria-label={`Drop in column ${c + 1}`}
            disabled={!canPlay || board[c] !== 0}
            onClick={() => onMove(c)}
            className="rounded-full enabled:active:bg-scrim/10"
          />
        ))}
      </div>
    </div>
  );
}

/* ---------- Dots & Boxes ---------- */

export function DotsBoard({
  board,
  lastMove,
  canPlay,
  onMove,
}: {
  board: number[];
  lastMove: number | null;
  canPlay: boolean;
  onMove: (edge: number) => void;
}) {
  const n = GAMES.dots.cols;
  return (
    <div className="mx-auto w-full max-w-[280px] rounded-3xl bg-white p-4 shadow-soft" role="grid" aria-label="Dots and Boxes board">
      {Array.from({ length: n * 2 + 1 }, (_, row) => {
        const isDotRow = row % 2 === 0;
        const r = Math.floor(row / 2);
        return (
          <div key={row} className="flex items-center justify-between">
            {Array.from({ length: n * 2 + 1 }, (_, col) => {
              const isDotCol = col % 2 === 0;
              const c = Math.floor(col / 2);
              if (isDotRow && isDotCol) {
                return <span key={col} className="size-3.5 shrink-0 rounded-full bg-ink" />;
              }
              if (isDotRow && !isDotCol) {
                const idx = r * n + c;
                const owner = board[idx] ?? 0;
                return (
                  <button
                    key={col}
                    type="button"
                    disabled={!canPlay || owner !== 0}
                    onClick={() => onMove(idx)}
                    aria-label={`Horizontal line ${r}-${c}`}
                    className="grid h-6 flex-1 place-items-center"
                  >
                    <span
                      className={`h-2 w-full rounded-full transition-colors ${
                        owner === 1 ? "bg-spice" : owner === 2 ? "bg-leaf-500" : canPlay ? "bg-surface hover:bg-scrim/20" : "bg-surface"
                      } ${lastMove === idx ? "ring-2 ring-ink-text/30" : ""}`}
                    />
                  </button>
                );
              }
              if (!isDotRow && isDotCol) {
                const idx = 12 + r * (n + 1) + c;
                const owner = board[idx] ?? 0;
                return (
                  <button
                    key={col}
                    type="button"
                    disabled={!canPlay || owner !== 0}
                    onClick={() => onMove(idx)}
                    aria-label={`Vertical line ${r}-${c}`}
                    className="grid h-14 w-3.5 shrink-0 place-items-center"
                  >
                    <span
                      className={`h-full w-2 rounded-full transition-colors ${
                        owner === 1 ? "bg-spice" : owner === 2 ? "bg-leaf-500" : canPlay ? "bg-surface hover:bg-scrim/20" : "bg-surface"
                      } ${lastMove === idx ? "ring-2 ring-ink-text/30" : ""}`}
                    />
                  </button>
                );
              }
              const boxOwner = board[24 + r * n + c] ?? 0;
              return (
                <div
                  key={col}
                  className={`grid h-14 flex-1 place-items-center rounded-xl text-[13px] font-extrabold transition-colors ${
                    boxOwner === 1 ? "bg-[#fff0e8] text-spice" : boxOwner === 2 ? "bg-leaf-100 text-leaf-600" : ""
                  }`}
                >
                  {boxOwner === 1 ? "P1" : boxOwner === 2 ? "P2" : ""}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
