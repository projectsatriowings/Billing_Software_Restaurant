"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { applyThemeColor } from "@/lib/theme-color";
import { pageLabelOf } from "./ShopLogo";

/** Applies the restaurant's saved theme color and updates the browser tab title while mounted. */
export function ThemeSync({ color, dark, shopName }: { color?: string | null; dark?: string | null; shopName?: string | null }) {
  const pathname = usePathname();

  useEffect(() => {
    applyThemeColor(color, dark);
  }, [color, dark]);

  useEffect(() => {
    const label = pageLabelOf(pathname);
    document.title = shopName ? `${shopName} | ${label}` : `${label} | Atriowings`;
  }, [pathname, shopName]);

  return null;
}
