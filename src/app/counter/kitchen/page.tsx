import type { Metadata } from "next";
import { KitchenSetupScreen } from "@/components/counter/KitchenSetupScreen";

export const metadata: Metadata = {
  title: "Kitchen setup · Atriowings",
};

// Staff screens draw only after the PIN check in the browser, so Next can't pre-check instant navigation here.
export const instant = false;

/** Counter → Kitchen setup: one kitchen, or separate sections (chaat counter, dessert counter …) with their own names. */
export default function KitchenSetupPage() {
  return <KitchenSetupScreen />;
}
