"use client";

// This phone's cart for a table (what you're about to order). Kept in sessionStorage so it
// survives navigation and reloads. Placed orders live on the server and are shared by every
// phone at the table (see /api/tables/[table]).

import { useCallback, useSyncExternalStore } from "react";

export type Lines = Record<string, number>; // menu item id → quantity

interface TableState {
  cart: Lines;
}

const EMPTY: TableState = { cart: {} };

const listeners = new Set<() => void>();
const cache = new Map<string, TableState>();
const tenantScope = () => (typeof window !== "undefined" ? window.location.pathname.match(/^\/r\/([^/]+)/)?.[1] : null) ?? "default";
const cacheKey = (table: number) => `${tenantScope()}:table:${table}`;
const key = (table: number) => `atriowings:${tenantScope()}:table:${table}`;

function read(table: number): TableState {
  const ck = cacheKey(table);
  const hit = cache.get(ck);
  if (hit) return hit;
  let state = EMPTY;
  try {
    const raw = sessionStorage.getItem(key(table));
    if (raw) state = { ...EMPTY, ...JSON.parse(raw) };
  } catch {
    /* private mode or bad JSON — start empty */
  }
  cache.set(ck, state);
  return state;
}

function write(table: number, next: TableState) {
  cache.set(cacheKey(table), next);
  try {
    sessionStorage.setItem(key(table), JSON.stringify(next));
  } catch {
    /* ignore quota / private mode */
  }
  listeners.forEach((l) => l());
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

const addTo = (lines: Lines, id: string, delta: number): Lines => {
  const qty = Math.max(0, (lines[id] ?? 0) + delta);
  const next = { ...lines };
  if (qty === 0) delete next[id];
  else next[id] = qty;
  return next;
};

export const countOf = (lines: Lines) => Object.values(lines).reduce((n, q) => n + q, 0);

export function useTable(table: number) {
  const state = useSyncExternalStore(
    subscribe,
    () => read(table),
    () => EMPTY,
  );

  const change = useCallback((id: string, delta: number) => {
    const s = read(table);
    write(table, { ...s, cart: addTo(s.cart, id, delta) });
  }, [table]);

  const clearCart = useCallback(() => {
    const s = read(table);
    write(table, { ...s, cart: {} });
  }, [table]);

  return { ...state, add: (id: string) => change(id, 1), remove: (id: string) => change(id, -1), clearCart };
}
