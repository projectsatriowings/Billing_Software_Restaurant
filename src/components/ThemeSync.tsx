"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { applyThemeColor } from "@/lib/theme-color";
import { applyFavicon, pageLabelOf } from "./ShopLogo";

/** Applies the restaurant's saved theme color, favicon, and browser tab title while mounted. */
export function ThemeSync({ color, dark, shopName, logo }: { color?: string | null; dark?: string | null; shopName?: string | null; logo?: string | null }) {
  const pathname = usePathname();

  useEffect(() => {
    applyThemeColor(color, dark);
  }, [color, dark]);

  useEffect(() => {
    applyFavicon(logo);
  }, [logo]);

  useEffect(() => {
    const label = pageLabelOf(pathname);
    document.title = shopName ? `${shopName} | ${label}` : `${label} | Atriowings`;
  }, [pathname, shopName]);

  return null;
}
