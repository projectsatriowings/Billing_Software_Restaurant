import type { Metadata } from "next";
import { RegisterScreen } from "@/components/onboard/RegisterScreen";

export const metadata: Metadata = { title: "Register your restaurant · Atriowings" };

/** First screen of the desktop app: a new restaurant registers itself and starts its free trial. */
export default function RegisterPage() {
  return <RegisterScreen />;
}
