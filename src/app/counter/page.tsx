import type { Metadata } from "next";
import { CounterScreen } from "@/components/counter/CounterScreen";

export const metadata: Metadata = {
  title: "Counter · Atriowings",
};

// Staff screens draw only after the PIN check in the browser, so Next can't pre-check instant navigation here.
export const instant = false;

/** Cashier / counter dashboard (desktop). Staff PIN required — same PIN as the kitchen. */
export default function CounterPage() {
  return <CounterScreen />;
}
