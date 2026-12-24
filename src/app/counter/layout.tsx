import { Suspense } from "react";
import { ShopThemeStyle } from "@/components/ShopThemeStyle";
import { CounterShell } from "@/components/counter/CounterShell";

// Staff screens draw only after the PIN check in the browser, so Next can't pre-check instant navigation here.
export const instant = false;

/** Every counter page shares one staff sign-in and the sidebar (only the page content changes). */
export default function CounterLayout({ children }: LayoutProps<"/counter">) {
  return (
    <>
      {/* this restaurant's own colours from the first paint */}
      <Suspense fallback={null}>
        <ShopThemeStyle />
      </Suspense>
      <CounterShell>{children}</CounterShell>
    </>
  );
}
