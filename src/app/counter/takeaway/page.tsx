import type { Metadata } from "next";
import { TakeawayScreen } from "@/components/counter/TakeawayScreen";
import { PlanGate } from "@/components/counter/PlanGate";

export const metadata: Metadata = {
  title: "Takeaway · Atriowings",
};

// Staff screens draw only after the PIN check in the browser, so Next can't pre-check instant navigation here.
export const instant = false;

/** Counter → Takeaway: bill parcel orders at the counter (paid first), then they go to the kitchen. */
export default function TakeawayPage() {
  return (
    <PlanGate feature="takeaway" title="Takeaway">
      <TakeawayScreen />
    </PlanGate>
  );
}
