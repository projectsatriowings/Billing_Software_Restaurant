import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PlayScreen } from "@/components/play/PlayScreen";

export const metadata: Metadata = {
  title: "Games · Atriowings",
};

export default function PlayPage({ params }: PageProps<"/table/[table]/play">) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-backdrop" />}>
      {params.then(({ table }) => {
        const n = Number(table);
        if (!Number.isInteger(n) || n < 1 || n > 999) notFound();
        return <PlayScreen table={n} />;
      })}
    </Suspense>
  );
}
