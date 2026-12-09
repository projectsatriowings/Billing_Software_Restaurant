"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";
import type { Category } from "@/lib/menu";
import { HERO_PATH, VIEW_H, VIEW_W } from "@/components/orders/geometry";

// Categories sit on a circle that shares its centre line with the hero's C-curve.
// Only the bottom of that circle is visible, so the bubbles read as a bowl/"C" you can spin.
const CX = 195;
const CY = -5;
const R = 245;
const STEP = 17; // degrees between neighbouring categories
const SIZE_SELECTED = 76;
const SIZE_OTHER = 58;
const PX_PER_STEP = 90; // horizontal drag distance that moves one category

interface Props {
  categories: Category[];
  selected: number;
  onSelect: (index: number) => void;
}

/**
 * The rotating category arc. Drag/swipe left or right (anticlockwise / clockwise),
 * scroll the mouse wheel, use the arrow keys, or tap a bubble. It loops forever.
 * Positions are updated straight on the DOM every frame (no React re-render per frame).
 */
export function CategoryArc({ categories, selected, onSelect }: Props) {
  const n = categories.length;
  const layer = useRef<HTMLDivElement>(null);
  const bubbles = useRef<(HTMLButtonElement | null)[]>([]);
  const motion = useRef({ pos: selected, target: selected, dragging: false, startX: 0, lastX: 0, moved: false, reported: selected });
  const onSelectRef = useRef(onSelect);
  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  // external selection change (e.g. after search) → glide there
  useEffect(() => {
    const m = motion.current;
    if (mod(Math.round(m.target), n) !== selected) {
      m.target = Math.round(m.target) + wrap(selected - Math.round(m.target), n);
      m.reported = selected;
    }
  }, [selected, n]);

  useEffect(() => {
    let raf = 0;
    const m = motion.current;
    const frame = () => {
      if (!m.dragging) {
        m.pos += (m.target - m.pos) * 0.16;
        if (Math.abs(m.target - m.pos) < 0.0005) m.pos = m.target;
      }
      bubbles.current.forEach((el, i) => {
        if (!el) return;
        const d = wrap(i - m.pos, n);
        const th = (d * STEP * Math.PI) / 180;
        const x = CX + R * Math.sin(th);
        const y = CY + R * Math.cos(th);
        const t = Math.min(Math.abs(d), 1);
        const size = SIZE_OTHER + (SIZE_SELECTED - SIZE_OTHER) * (1 - t);
        const angle = Math.abs(d * STEP);
        el.style.left = `${(x / VIEW_W) * 100}%`;
        el.style.top = `${(y / VIEW_H) * 100}%`;
        el.style.setProperty("--size", `${(size / VIEW_W) * 100}cqw`);
        el.style.opacity = String(angle > 62 ? Math.max(0, 1 - (angle - 62) / 14) : 1);
        el.style.pointerEvents = angle > 75 ? "none" : "auto";
        el.style.zIndex = String(100 - Math.round(Math.abs(d) * 10));
        const label = el.lastElementChild as HTMLElement | null;
        if (label) label.style.opacity = String(Math.abs(d) > 1.4 ? Math.max(0, 1 - (Math.abs(d) - 1.4) * 2.5) : 1);
      });
      const nearest = mod(Math.round(m.pos), n);
      if (nearest !== m.reported) {
        m.reported = nearest;
        onSelectRef.current(nearest);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [n]);

  const goTo = (i: number) => {
    const m = motion.current;
    const base = Math.round(m.pos);
    m.target = base + wrap(i - base, n);
  };

  return (
    <div
      ref={layer}
      className="absolute inset-0 touch-pan-y select-none [container-type:inline-size]"
      onPointerDown={(e) => {
        const m = motion.current;
        m.dragging = true;
        m.moved = false;
        m.startX = m.lastX = e.clientX;
        layer.current?.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const m = motion.current;
        if (!m.dragging) return;
        m.pos -= (e.clientX - m.lastX) / PX_PER_STEP;
        m.target = m.pos;
        m.lastX = e.clientX;
        if (Math.abs(e.clientX - m.startX) > 6) m.moved = true;
      }}
      onPointerUp={(e) => {
        const m = motion.current;
        m.dragging = false;
        if (!m.moved) {
          const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-cat]");
          if (hit) return goTo(Number(hit.dataset.cat));
        }
        m.target = Math.round(m.pos);
      }}
      onPointerCancel={() => {
        const m = motion.current;
        m.dragging = false;
        m.target = Math.round(m.pos);
      }}
      onWheel={(e) => {
        const m = motion.current;
        m.target = Math.round(m.target) + Math.sign(e.deltaY || e.deltaX);
      }}
      role="listbox"
      aria-label="Menu categories — swipe to rotate"
      tabIndex={0}
      onKeyDown={(e) => {
        const m = motion.current;
        if (e.key === "ArrowRight") m.target = Math.round(m.target) + 1;
        if (e.key === "ArrowLeft") m.target = Math.round(m.target) - 1;
      }}
    >
      {/* dotted rail */}
      <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} aria-hidden="true">
        <defs>
          <clipPath id="arcClip">
            <path d={HERO_PATH} />
          </clipPath>
        </defs>
        <circle cx={CX} cy={CY} r={R} fill="none" stroke="#fff" strokeWidth="2" strokeDasharray="1 7" strokeLinecap="round" clipPath="url(#arcClip)" />
      </svg>

      {categories.map((c, i) => {
        const on = i === selected;
        return (
          <button
            key={c.id}
            ref={(el) => {
              bubbles.current[i] = el;
            }}
            type="button"
            data-cat={i}
            role="option"
            aria-selected={on}
            aria-label={c.name}
            tabIndex={-1}
            className="absolute flex flex-col items-center outline-none"
            style={{ ["--size" as string]: `${(SIZE_OTHER / VIEW_W) * 100}cqw`, transform: "translate(-50%, calc(var(--size) / -2))" }}
          >
            <span
              className={`relative block overflow-hidden rounded-full transition-[box-shadow,border-color] duration-300 ${
                on ? "border-[3px] border-white shadow-lift" : "border-2 border-white/80 shadow-soft"
              }`}
              style={{ width: "var(--size)", height: "var(--size)", background: c.tint }}
            >
              <Image src={c.items[0].image} alt="" fill sizes="80px" unoptimized={c.items[0].image.startsWith("/api/")} className="object-cover" draggable={false} />
            </span>
            <span
              className={`mt-1.5 rounded-full text-[11px] whitespace-nowrap transition-colors duration-300 ${
                on ? "bg-ink px-2.5 py-0.5 font-bold text-white" : "font-semibold text-ink-text/70"
              }`}
            >
              {c.name}
            </span>
          </button>
        );
      })}
    </div>
  );
}

const wrap = (d: number, n: number) => ((((d % n) + n + n / 2) % n) + n) % n - n / 2;
const mod = (i: number, n: number) => ((i % n) + n) % n;
