"use client";

import { useEffect } from "react";
import { applyThemeColor } from "@/lib/theme-color";

/** Applies the restaurant's saved theme color to CSS variables while mounted. */
export function ThemeSync({ color }: { color?: string | null }) {
  useEffect(() => {
    applyThemeColor(color);
  }, [color]);

  return null;
}
