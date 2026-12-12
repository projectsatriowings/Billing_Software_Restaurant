import type { Metadata } from "next";
import { TablesScreen } from "@/components/counter/TablesScreen";

export const metadata: Metadata = {
  title: "Tables & QR · Atriowings",
};

// Staff screens draw only after the PIN check in the browser, so Next can't pre-check instant navigation here.
export const instant = false;

/** Counter → Tables & QR: add tables, make and print each table's QR card. Same staff PIN as the counter. */
export default function TablesPage() {
  return <TablesScreen />;
}
