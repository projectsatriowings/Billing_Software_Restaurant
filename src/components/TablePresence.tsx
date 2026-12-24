"use client";

import { useEffect } from "react";

/**
 * Tells the counter when a guest exits the table page (Back button, tab close, or app switch)
 * so tables with no orders return to "Free" immediately instead of staying "Seated".
 * Tables that already have orders keep their live status on the server until paid.
 */
export function TablePresence({ table }: { table: number }) {
  useEffect(() => {
    const leave = () => {
      const url = `/api/tables/${table}`;
      if (typeof navigator !== "undefined" && navigator.sendBeacon) {
        navigator.sendBeacon(url, "");
      } else {
        void fetch(url, { method: "POST", keepalive: true }).catch(() => {});
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        leave();
      } else {
        void fetch(`/api/tables/${table}`, { cache: "no-store" }).catch(() => {});
      }
    };

    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [table]);

  return null;
}
