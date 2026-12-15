"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { ArrowRight, BadgeCheck, ReceiptText, Users } from "lucide-react";
import type { BillDiscount } from "@/lib/api-types";
import { formatINR } from "@/lib/order";
import { useTableHref } from "@/components/TableLinks";

interface Props {
  table: number;
  phones: number;
  subtotal: number;
  cgstPct?: number;
  sgstPct?: number;
  cgst?: number;
  sgst?: number;
  gst?: number;
  serviceChargePct?: number;
  serviceCharge?: number;
  discount?: BillDiscount | null;
  discountAmount?: number;
  total: number;
  billRequested: boolean;
  paid: boolean;
  /** every dish has been served: only then can the guest ask for the bill */
  served: boolean;
  onRequestBill: () => void;
}

export function BillCard({
  table,
  phones,
  subtotal,
  cgstPct = 2.5,
  sgstPct = 2.5,
  cgst = 0,
  sgst = 0,
  serviceChargePct = 0,
  serviceCharge = 0,
  discount,
  discountAmount = 0,
  total,
  billRequested,
  paid,
  served,
  onRequestBill,
}: Props) {
  const tableHref = useTableHref();
  return (
    <section className="rounded-[28px] bg-surface p-4">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-[17px] font-bold">Bill · Table {table}</h2>
        <span className="flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-muted">
          <Users className="size-3.5" />
          {phones > 1 ? `${phones} rounds` : "Shared tab"}
        </span>
      </div>

      <dl className="text-[13px]">
        <div className="flex justify-between py-1 text-ink-text/65">
          <dt>Item total</dt>
          <dd className="font-medium text-ink-text">{formatINR(subtotal)}</dd>
        </div>
        {cgstPct > 0 && (
          <div className="flex justify-between py-1 text-ink-text/65">
            <dt>CGST ({cgstPct}%)</dt>
            <dd className="font-medium text-ink-text">{formatINR(cgst)}</dd>
          </div>
        )}
        {sgstPct > 0 && (
          <div className="flex justify-between py-1 text-ink-text/65">
            <dt>SGST ({sgstPct}%)</dt>
            <dd className="font-medium text-ink-text">{formatINR(sgst)}</dd>
          </div>
        )}
        {serviceCharge > 0 && (
          <div className="flex justify-between py-1 text-ink-text/65">
            <dt>Service charge ({serviceChargePct}%)</dt>
            <dd className="font-medium text-ink-text">{formatINR(serviceCharge)}</dd>
          </div>
        )}
        {discountAmount > 0 && (
          <div className="flex justify-between py-1 font-semibold text-leaf-600">
            <dt>Discount{discount?.type === "percent" ? ` (${discount.value}%)` : ""}</dt>
            <dd>-{formatINR(discountAmount)}</dd>
          </div>
        )}
        <div className="mt-2 flex items-baseline justify-between border-t border-dashed border-ink-text/10 pt-3">
          <dt className="text-[15px] font-bold">To pay</dt>
          <dd className="text-[22px] font-extrabold tracking-tight">{formatINR(total)}</dd>
        </div>
      </dl>

      {paid ? (
        <Link
          href={tableHref(`/table/${table}/bill`)}
          className="mt-4 flex h-14 w-full items-center justify-between rounded-full bg-leaf-500 pr-2 pl-5 text-[15px] font-semibold text-white"
        >
          <span className="flex items-center gap-2.5"><BadgeCheck className="size-5" /> Paid — thank you!</span>
          <span className="grid size-10 place-items-center rounded-full bg-white/20"><ArrowRight className="size-5" /></span>
        </Link>
      ) : billRequested ? (
        <Link
          href={tableHref(`/table/${table}/bill`)}
          className="mt-4 flex h-14 w-full items-center justify-between rounded-full bg-ink pr-2 pl-5 text-[15px] font-semibold text-white"
        >
          <span className="flex items-center gap-2.5"><ReceiptText className="size-5" /> Pay now</span>
          <span className="rounded-full bg-white/15 px-4 py-2.5 text-[14px] font-bold">{formatINR(total, { whole: true })}</span>
        </Link>
      ) : !served ? (
        <div className="mt-4 flex h-14 w-full items-center gap-2.5 rounded-full bg-white px-5 text-[13.5px] font-semibold text-muted">
          <ReceiptText className="size-5 shrink-0" /> Bill opens after your food is served
        </div>
      ) : (
        <motion.button
          type="button"
          whileTap={{ scale: 0.97 }}
          onClick={onRequestBill}
          className="mt-4 flex h-14 w-full items-center justify-between rounded-full bg-ink pr-2 pl-5 text-[15px] font-semibold text-white"
        >
          <span className="flex items-center gap-2.5"><ReceiptText className="size-5" /> Request bill</span>
          <span className="rounded-full bg-white/15 px-4 py-2.5 text-[14px] font-bold">{formatINR(total, { whole: true })}</span>
        </motion.button>
      )}
      <p className="mt-2.5 text-center text-[11px] text-muted">Add more dishes anytime — they join this same bill</p>
    </section>
  );
}
