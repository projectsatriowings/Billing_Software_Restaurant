import type { Metadata } from "next";
import { Suspense } from "react";
import { ShopThemeStyle } from "@/components/ShopThemeStyle";
import { KitchenApp } from "@/components/kitchen/KitchenApp";

export const metadata: Metadata = {
  title: "Kitchen · ABC Restaurant",
};

// Staff screens draw only after the PIN check in the browser, so Next can't pre-check instant navigation here.
export const instant = false;

/** Kitchen display (desktop / wall tablet). Staff PIN required. */
export default function KitchenPage() {
  return (
    <>
      <Suspense fallback={null}>
        <ShopThemeStyle />
      </Suspense>
      <KitchenApp />
    </>
  );
}
