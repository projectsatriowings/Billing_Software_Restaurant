import { Suspense, type ReactNode } from "react";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { ScanPrompt } from "@/components/ScanPrompt";
import { ShopPaused } from "@/components/ShopPaused";
import { TablePresence } from "@/components/TablePresence";
import { ThemeSync } from "@/components/ThemeSync";
import { TrialEndedError, state, withStore } from "@/server/db";
import { shopName } from "@/server/shop";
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
  try {
    [allowed, name, themeColor] = await withStore({}, () => [
      canUseTable((c) => jar.get(c)?.value, n),
      shopName(),
      state().settings.receipt?.themeColor ?? null,
    ] as const);
  } catch (e) {
    if (e instanceof TrialEndedError) return <ShopPaused />;
    throw e;
  }
  if (!allowed) return <ScanPrompt name={name} />;
  return (
    <>
      <ThemeSync color={themeColor} />
      <TablePresence table={n} />
      {children}
    </>
  );
}
