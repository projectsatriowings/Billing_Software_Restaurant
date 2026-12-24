import { redirect } from "next/navigation";

// The bare site only redirects, so there is nothing to pre-check for instant navigation.
export const instant = false;

// "/" itself is sent to Register or Sign-in by the proxy (src/proxy.ts). This page is only reached
// as a restaurant's own root (/r/<name>/), which belongs to a restaurant: open its sign-in.
// Guests arrive through their table's QR code (/t/<table>-<code>); /scan explains that.
export default function Home() {
  redirect("/login");
}
