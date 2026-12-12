import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { OrdersScreen } from "@/components/orders/OrdersScreen";
import { getMascotClips } from "@/lib/mascot-clips";

export const metadata: Metadata = {
  title: "Your order · Atriowings",
};

export default function OrdersPage({ params }: PageProps<"/table/[table]/orders">) {
  return (
    <Suspense fallback={<OrdersSkeleton />}>
      {params.then(({ table }) => {
        const n = Number(table);
        if (!Number.isInteger(n) || n < 1 || n > 999) notFound();
        return <OrdersScreen table={n} mascotClips={getMascotClips()} />;
      })}
    </Suspense>
  );
}

function OrdersSkeleton() {
  return (
    <div className="min-h-dvh bg-backdrop">
      <div className="mx-auto min-h-dvh max-w-[440px] bg-page">
        <div className="aspect-[390/330] rounded-b-[50%] bg-gradient-to-b from-leaf-50 to-leaf-200" />
        <div className="space-y-4 p-4">
          {[150, 250, 80].map((h) => (
            <div key={h} className="animate-pulse rounded-[28px] bg-surface" style={{ height: h }} />
          ))}
        </div>
      </div>
    </div>
  );
}
