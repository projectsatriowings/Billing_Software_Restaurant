"use client";

import { THERMAL_BILL_CSS, thermalBillHtml, type ThermalBillData } from "@/lib/thermal-bill";

/**
 * On-screen thermal paper receipt. Same layout as the printed bill (one HTML builder for both),
 * so what staff and guests see is exactly what comes out of the printer.
 */
export function ThermalBillPreview({ bill }: { bill: ThermalBillData }) {
  return (
    <div className="mx-auto w-full max-w-[340px] rounded-xl border border-ink-text/10 bg-white px-4 py-5 shadow-soft">
      <style>{THERMAL_BILL_CSS}</style>
      {/* every text value in the bill is escaped by thermalBillHtml */}
      <div dangerouslySetInnerHTML={{ __html: thermalBillHtml(bill) }} />
    </div>
  );
}
