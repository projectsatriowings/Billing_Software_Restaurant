import type { Metadata } from "next";
import { LoginPage } from "@/components/onboard/LoginPage";

export const metadata: Metadata = { title: "Sign in · Atriowings" };

/** Counter / kitchen sign-in with the restaurant's email and password. */
export default function Login() {
  return <LoginPage />;
}
