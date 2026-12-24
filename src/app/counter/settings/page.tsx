import type { Metadata } from "next";
import { PaymentsScreen } from "@/components/counter/PaymentsScreen";

export const metadata: Metadata = {
  title: "Payments & Wi-Fi · Atriowings",
};

// Staff screens draw only after the PIN check in the browser, so Next can't pre-check instant navigation here.
export const instant = false;

/** Counter → Payments & Wi-Fi: the shop's UPI ID, the ways it takes money, test or real payments, guest Wi-Fi. */
export default function PaymentsPage() {
  return <PaymentsScreen />;
}
