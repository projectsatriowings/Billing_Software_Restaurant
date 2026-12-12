import type { Metadata } from "next";
import { MenuScreen } from "@/components/counter/MenuScreen";

export const metadata: Metadata = {
  title: "Menu · Atriowings",
};

// Staff screens draw only after the PIN check in the browser, so Next can't pre-check instant navigation here.
export const instant = false;

/** Counter → Menu: add and edit dishes, photos, prices, categories. Same staff PIN as the counter. */
export default function MenuPage() {
  return <MenuScreen />;
}
