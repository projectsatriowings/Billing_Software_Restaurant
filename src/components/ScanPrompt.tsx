import { QrCode, ScanLine } from "lucide-react";
import { RESTAURANT } from "@/lib/restaurant";

/** Shown when a phone opens a table without scanning that table's QR code (or with an old one). */
export function ScanPrompt({ old = false, name = RESTAURANT.name, logo = null }: { old?: boolean; name?: string; logo?: string | null }) {
  return (
    <div className="min-h-dvh bg-backdrop">
      <main className="relative mx-auto flex min-h-dvh max-w-[440px] flex-col items-center overflow-hidden bg-page px-7 text-center">
        <div aria-hidden="true" className="absolute inset-x-0 top-0 h-[300px] rounded-b-[50%] bg-gradient-to-b from-leaf-100 to-leaf-50" />
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element -- a data: URL the shop uploaded
          <img src={logo} alt="" className="relative mt-12 size-16 rounded-[18px] bg-white object-contain p-1 shadow-soft" />
        ) : (
          <svg className="relative mt-12 size-14 text-leaf-600" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
            <path d="M6 34h36" />
            <path d="M10 34a14 14 0 0 1 28 0" />
            <path d="M24 14v-4M21 10h6" />
          </svg>
        )}
        <p className="relative mt-1 text-[13px] font-extrabold tracking-[0.2em]">{name.toUpperCase()}</p>
        <div className="relative mt-10 grid size-[150px] place-items-center rounded-[36px] bg-white shadow-lift">
          <QrCode className="size-20" strokeWidth={1.6} />
          <ScanLine className="absolute size-[118px] text-leaf-500" strokeWidth={1.2} />
        </div>
        <h1 className="mt-8 text-[26px] leading-tight font-extrabold tracking-tight">
          {old ? "This QR code has changed" : "Scan the QR code on your table"}
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-muted">
          {old
            ? "The restaurant printed a new card for this table. Scan the card that's on your table now, or ask the staff."
            : "Every table has its own card. Point your phone camera at it to open the menu, order and pay — your order goes to the right table."}
        </p>
        <div className="mt-8 w-full rounded-3xl bg-surface p-4 text-left text-[13.5px] font-semibold">
          <p className="flex gap-3"><b className="grid size-6 shrink-0 place-items-center rounded-full bg-ink text-[12px] text-white">1</b>Open your phone camera</p>
          <p className="mt-2.5 flex gap-3"><b className="grid size-6 shrink-0 place-items-center rounded-full bg-ink text-[12px] text-white">2</b>Point it at the QR on the table stand</p>
          <p className="mt-2.5 flex gap-3"><b className="grid size-6 shrink-0 place-items-center rounded-full bg-ink text-[12px] text-white">3</b>Tap the link that pops up</p>
        </div>
      </main>
    </div>
  );
}
