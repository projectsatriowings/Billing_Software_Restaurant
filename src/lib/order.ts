// Order types and helpers shared by the customer screens.



export type ItemStatus = "queued" | "cooking" | "ready" | "served";
export type OrderStage = "placed" | "cooking" | "ready" | "served";

export const STAGES: OrderStage[] = ["placed", "cooking", "ready", "served"];

export interface OrderItem {
  id: string;
  name: string;
  note: string;
  image: string;
  /** pastel background behind the dish photo */
  tint: string;
  qty: number;
  price: number;
  isVeg: boolean;
  /** 0–3 chillies */
  spice: number;
  status: ItemStatus;
}

export interface Waiter {
  name: string;
  initials: string;
}

export interface Order {
  id: string;
  table: number;
  placedAt: string;
  chefName: string;
  waiter: Waiter;
  phones: number;
  items: OrderItem[];
}

export const GST_RATE = 0.05;

export interface DiscountInput {
  type: "percent" | "flat";
  value: number;
  reason?: string;
}

/** Overall stage of an order, derived from its items. */
export function stageOf(items: OrderItem[]): OrderStage {
  if (items.length === 0) return "placed";
  if (items.every((i) => i.status === "served")) return "served";
  if (items.every((i) => i.status === "ready" || i.status === "served")) return "ready";
  if (items.some((i) => i.status === "cooking" || i.status === "ready")) return "cooking";
  return "placed";
}

export interface TaxRates {
  cgstPct?: number;
  sgstPct?: number;
}

export function billOf(
  items: { qty: number; price: number }[],
  serviceChargePct = 0,
  discount?: DiscountInput | null,
  tax: TaxRates = { cgstPct: 2.5, sgstPct: 2.5 },
) {
  const subtotal = items.reduce((sum, i) => sum + i.qty * i.price, 0);
  const cgstPct = Math.max(0, Number(tax.cgstPct ?? 2.5) || 0);
  const sgstPct = Math.max(0, Number(tax.sgstPct ?? 2.5) || 0);
  const cgst = Math.round(subtotal * (cgstPct / 100) * 100) / 100;
  const sgst = Math.round(subtotal * (sgstPct / 100) * 100) / 100;
  const gst = Math.round((cgst + sgst) * 100) / 100;
  const serviceCharge = Math.round(subtotal * (Math.max(0, serviceChargePct) / 100) * 100) / 100;
  const gross = subtotal + gst + serviceCharge;
  let discountAmount = 0;
  if (discount && discount.value > 0) {
    discountAmount =
      discount.type === "percent"
        ? Math.round(subtotal * (Math.min(100, discount.value) / 100) * 100) / 100
        : Math.round(discount.value * 100) / 100;
    discountAmount = Math.min(gross, Math.max(0, discountAmount));
  }
  const total = Math.max(0, Math.round((gross - discountAmount) * 100) / 100);
  return { subtotal, cgst, sgst, gst, serviceCharge, discountAmount, total, count: items.reduce((n, i) => n + i.qty, 0) };
}

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });
const inrWhole = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

export function formatINR(amount: number, opts: { whole?: boolean } = {}) {
  return (opts.whole ? inrWhole : inr).format(amount);
}

/** Copy shown on the screen for each stage. */
export const STAGE_COPY: Record<OrderStage, { pill: string; status: string; eta: string; etaUnit: string; progress: number }> = {
  placed: { pill: "got your order", status: "Order placed", eta: "18", etaUnit: "min", progress: 0.1 },
  cooking: { pill: "is cooking", status: "Cooking", eta: "12", etaUnit: "min", progress: 0.55 },
  ready: { pill: "says it's ready!", status: "Ready", eta: "Now", etaUnit: "", progress: 1 },
  served: { pill: "says enjoy!", status: "Served", eta: "Done", etaUnit: "", progress: 1 },
};

/** Who looks after a table. Staff assignment comes from the admin panel later. */
export function createOrder(table: number) {
  return { table, chefName: "Chef Arjun", waiter: { name: "Ravi Kumar", initials: "RK" } as Waiter };
}
