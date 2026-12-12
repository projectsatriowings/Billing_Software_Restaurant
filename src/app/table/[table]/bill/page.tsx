import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BillScreen } from "@/components/bill/BillScreen";
import { getMascotClips } from "@/lib/mascot-clips";

export const metadata: Metadata = {
  title: "Bill · Atriowings",
};

export default function BillPage({ params }: PageProps<"/table/[table]/bill">) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-backdrop" />}>
      {params.then(({ table }) => {
        const n = Number(table);
        if (!Number.isInteger(n) || n < 1 || n > 999) notFound();
        return <BillScreen table={n} mascotClips={getMascotClips()} />;
      })}
    </Suspense>
  );
}
