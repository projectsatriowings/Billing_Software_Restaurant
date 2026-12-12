import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import type { LegalSection } from "@/lib/legal";

export function LegalDocument({
  title,
  subtitle,
  updated,
  sections,
  otherHref,
  otherLabel,
}: {
  title: string;
  subtitle: string;
  updated: string;
  sections: LegalSection[];
  otherHref: string;
  otherLabel: string;
}) {
  return (
    <main className="min-h-dvh bg-[radial-gradient(1200px_640px_at_55%_45%,#fff_0%,var(--color-backdrop)_72%)] px-4 py-8 text-ink sm:px-8">
      <div className="mx-auto max-w-[780px] rounded-[30px] bg-white p-6 shadow-lift sm:p-10">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-5">
          <Link href="/register" className="inline-flex items-center gap-2 rounded-full bg-surface px-4 py-2 text-[13px] font-extrabold hover:bg-line">
            <ArrowLeft className="size-4" />
            Back to registration
          </Link>
          <Link href={otherHref} className="text-[13px] font-extrabold text-leaf-600 hover:underline">
            Read {otherLabel} →
          </Link>
        </div>

        <div className="mt-6 flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-2xl bg-leaf-100 text-leaf-600">
            <ShieldCheck className="size-6" />
          </span>
          <div>
            <h1 className="text-[26px] font-extrabold tracking-tight">{title}</h1>
            <p className="text-[12.5px] font-semibold text-muted">
              {subtitle} · Last updated {updated}
            </p>
          </div>
        </div>

        <div className="mt-7 space-y-6">
          {sections.map((s) => (
            <section key={s.title} className="space-y-2">
              <h2 className="text-[15.5px] font-extrabold text-ink">{s.title}</h2>
              {s.body.map((p) => (
                <p key={p} className="text-[13.5px] font-medium leading-relaxed text-ink/80">
                  {p}
                </p>
              ))}
            </section>
          ))}
        </div>
      </div>
    </main>
  );
}
