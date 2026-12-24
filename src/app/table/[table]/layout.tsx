import { Suspense, type ReactNode } from "react";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { ScanPrompt } from "@/components/ScanPrompt";
import { ShopLogoProvider } from "@/components/ShopLogo";
import { ShopPaused } from "@/components/ShopPaused";
import { TableLinksProvider } from "@/components/TableLinks";
import { TablePresence } from "@/components/TablePresence";
import { ThemeSync } from "@/components/ThemeSync";
import { themeCss } from "@/lib/theme-color";
import { TrialEndedError, state, withStore } from "@/server/db";
import { shopName, tenantPrefix } from "@/server/shop";
import { canUseTable } from "@/server/tables";

/** Every guest page of a table needs that table's QR pass (staff devices may open any table). */
export default function TableLayout({ children, params }: LayoutProps<"/table/[table]">) {
  return (
    <Suspense fallback={null}>
      <TableGate params={params}>{children}</TableGate>
    </Suspense>
  );
}

async function TableGate({ params, children }: { params: LayoutProps<"/table/[table]">["params"]; children: ReactNode }) {
  const n = Number((await params).table);
  if (!Number.isInteger(n) || n < 1 || n > 999) notFound();
  const jar = await cookies();
  let allowed: boolean;
  let name: string;
  let themeColor: string | null;
  let darkColor: string | null;
  let logo: string | null;
  let prefix: string;
  try {
    [allowed, name, themeColor, darkColor, logo, prefix] = await withStore({}, () => [
      canUseTable((c) => jar.get(c)?.value, n),
      shopName(),
      state().settings.receipt?.themeColor ?? null,
      state().settings.receipt?.darkColor ?? null,
      state().settings.receipt?.logo || null,
      tenantPrefix(),
    ] as const);
  } catch (e) {
    if (e instanceof TrialEndedError) return <ShopPaused />;
    throw e;
  }
  if (!allowed) return <ScanPrompt name={name} logo={logo} />;
  return (
    <>
      {/* this restaurant's colours in the first HTML (no green flash), and kept on the page while it runs */}
      <style precedence="default" href={`shop-theme-${themeColor ?? "default"}-${darkColor ?? "default"}`}>
        {themeCss(themeColor, darkColor)}
      </style>
      <ThemeSync color={themeColor} dark={darkColor} shopName={name} logo={logo} />
      <TablePresence table={n} />
      <ShopLogoProvider logo={logo}>
        <TableLinksProvider prefix={prefix}>{children}</TableLinksProvider>
      </ShopLogoProvider>
    </>
  );
}
