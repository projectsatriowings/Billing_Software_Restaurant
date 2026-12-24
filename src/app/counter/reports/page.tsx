import type { Metadata } from "next";
import { ReportsScreen } from "@/components/counter/ReportsScreen";
import { PlanGate } from "@/components/counter/PlanGate";

export const metadata: Metadata = {
  title: "Reports · Atriowings",
};

// Staff screens draw only after the PIN check in the browser, so Next can't pre-check instant navigation here.
export const instant = false;

/** Counter → Reports: day sales, payment-wise and item-wise. The counter layout already adds the sign-in and sidebar. */
export default function CounterReportsPage() {
  return (
    <PlanGate feature="reports" title="Sales Analysis & Reports">
      <ReportsScreen />
    </PlanGate>
  );
}
