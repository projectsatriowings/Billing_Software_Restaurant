import type { Metadata } from "next";
import { ShopSettingsScreen } from "@/components/counter/ShopSettingsScreen";

export const metadata: Metadata = {
  title: "Shop settings · Atriowings",
};

// Staff screens draw only after the sign-in check in the browser, so Next can't pre-check instant navigation here.
export const instant = false;

/** Counter → Shop settings: name, logo, address, phone, bill details, owner and login — everything from registration. */
export default function ShopSettingsPage() {
  return <ShopSettingsScreen />;
}
