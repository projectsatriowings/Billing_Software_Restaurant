"use client";

import { useEffect } from "react";
import { applyThemeColor } from "@/lib/theme-color";

/** Applies the restaurant's saved theme color to CSS variables while mounted. */
export function ThemeSync({ color, dark }: { color?: string | null; dark?: string | null }) {
  useEffect(() => {
    applyThemeColor(color, dark);
  }, [color, dark]);

  return null;
}
