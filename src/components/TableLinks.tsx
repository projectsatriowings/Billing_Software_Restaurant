"use client";

import { createContext, useCallback, useContext, type ReactNode } from "react";

const PrefixContext = createContext("");

/**
 * Gives a table's guest pages their restaurant's address part ("/r/<slug>"), so links between
 * them (menu, orders, bill, play) stay on that restaurant even if the phone opened another
 * restaurant's QR in between.
 */
export function TableLinksProvider({ prefix, children }: { prefix: string; children: ReactNode }) {
  return <PrefixContext.Provider value={prefix}>{children}</PrefixContext.Provider>;
}

/** Turns "/table/5/bill" into "/r/<slug>/table/5/bill" on a registered restaurant's pages. */
export function useTableHref() {
  const prefix = useContext(PrefixContext);
  return useCallback((path: string) => `${prefix}${path}`, [prefix]);
}
