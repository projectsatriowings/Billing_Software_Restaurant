import type { Metadata } from "next";
import { SubscriptionScreen } from "@/components/counter/SubscriptionScreen";

export const metadata: Metadata = {
  title: "Subscription · Atriowings",
};

// Staff screens draw only after the PIN check in the browser, so Next can't pre-check instant navigation here.
export const instant = false;

export default function SubscriptionPage() {
  return <SubscriptionScreen />;
}
