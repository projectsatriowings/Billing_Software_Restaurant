import type { BillDiscount, PayMethod } from "./api-types";
import type { ShopReceiptSettings } from "./restaurant";

// The restaurant bill, laid out like an 80 mm thermal receipt from a billing counter:
// shop header → bill no. / order type → table, customer, date → item table → tax block →
// big TOTAL → item / quantity count → payment line → thank-you footer.
// One layout, three outputs: the on-screen preview and the print window share `thermalBillHtml`,
// and the PNG download draws the same layout on a canvas (576 px = 80 mm paper at 203 dpi).

export interface ThermalBillLine {
  name: string;
  qty: number;
  unitPrice: number;
  total: number;
}

export interface ThermalBillData {
  shop: ShopReceiptSettings;
  billNo: string;
  dateStr: string;
  timeStr: string;
  /** "08/12/2026, 10:39 am" — the receipt's date line */
  dateTime: string;
  orderType: string;
  tableNo: string;
  tokenNo: string;
  lines: ThermalBillLine[];
  subtotal: number;
  cgst: number;
  sgst: number;
  cgstPct: number;
  sgstPct: number;
  serviceCharge: number;
  serviceChargePct: number;
  discount: BillDiscount | null;
  grandTotal: number;
  customerName: string;
  paid: boolean;
  paymentMode: string;
  fileName: string;
}

/** Amounts print as plain numbers ("142.86"), like a billing printer — no ₹ glyph needed. */
const amt = (n: number) => n.toFixed(2);
const LOGO_PATH = "M7 4v14M4 4v5h6V4M15 4v14M15 4c4 1 5 5 2 8M4 19c5 3 11 3 16 0";

export function buildThermalBillData(input: {
  shop: ShopReceiptSettings;
  table: number;
  sessionId: string;
  customerName: string;
  lines: { name: string; qty: number; price: number }[];
  subtotal: number;
  gst: number;
  serviceCharge?: number;
  discount?: BillDiscount | null;
  total: number;
  paidAt: number | null;
  payment: { method: PayMethod; amount: number } | null;
  now?: number;
  /** takeaway token number — a takeaway bill has no table */
  takeaway?: number;
}): ThermalBillData {
  const ts = input.paidAt ?? input.now ?? Date.now();
  const d = new Date(ts);
  const yy = String(d.getFullYear()).slice(-2);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const code = (input.sessionId || `${input.table}000`).replace(/[^a-zA-Z0-9]/g, "").slice(0, 4).toUpperCase().padStart(4, "0");
  const prefix = (input.shop.billPrefix || "BILL").toUpperCase();
  const takeaway = input.takeaway !== undefined;
  const tableNo = takeaway ? "—" : `T-${String(input.table).padStart(2, "0")}`;
  const tokenNo = takeaway ? `#${input.takeaway}` : code.slice(0, 3);

  const dateStr = d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  const timeStr = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });
  const h = d.getHours();
  const dateTime =
    `${String(d.getDate()).padStart(2, "0")}/${mm}/${d.getFullYear()}, ` +
    `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;

  const cgstPct = input.shop.cgstPct ?? 2.5;
  const sgstPct = input.shop.sgstPct ?? 2.5;
  const totalPct = cgstPct + sgstPct;
  const cgst = totalPct > 0 ? Math.round((input.gst * (cgstPct / totalPct)) * 100) / 100 : 0;
  const sgst = Math.round((input.gst - cgst) * 100) / 100;
  const grandTotal = input.payment?.amount ?? input.total;

  return {
    shop: input.shop,
    billNo: `${prefix}/${yy}-${mm}/${code}`,
    dateStr,
    timeStr,
    dateTime,
    orderType: takeaway ? "Takeaway" : "Dine In",
    tableNo,
    tokenNo,
    lines: input.lines.map((l) => ({
      name: l.name,
      qty: l.qty,
      unitPrice: l.price,
      total: Math.round(l.qty * l.price * 100) / 100,
    })),
    subtotal: input.subtotal,
    cgst,
    sgst,
    cgstPct,
    sgstPct,
    serviceCharge: input.serviceCharge ?? 0,
    serviceChargePct: input.shop.serviceChargePct ?? 0,
    discount: input.discount ?? null,
    grandTotal,
    customerName: input.customerName || (takeaway ? "Takeaway Guest" : "Dine In Guest"),
    paid: Boolean(input.paidAt && input.payment),
    paymentMode: input.payment ? input.payment.method.toUpperCase() : "PENDING",
    fileName: takeaway ? `bill-takeaway-${input.takeaway}-${code}.png` : `bill-${tableNo}-${code}.png`,
  };
}

/* ------------------------------------------------------------------ */
/* The receipt's rows, shared by every output                          */
/* ------------------------------------------------------------------ */

const addressOf = (bill: ThermalBillData) =>
  bill.shop.address
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

const isTakeaway = (bill: ThermalBillData) => bill.orderType === "Takeaway";

/** Table / token line: "Table # : 5" or "Token # : 12". */
const placeOf = (bill: ThermalBillData): [string, string] =>
  isTakeaway(bill) ? ["Token #", bill.tokenNo.replace(/^#/, "")] : ["Table #", String(Number(bill.tableNo.replace(/\D/g, "")) || bill.tableNo)];

/** SUB TOTAL, CGST, SGST, service charge, discount. */
function taxRows(bill: ThermalBillData): [string, string][] {
  const rows: [string, string][] = [
    ["SUB TOTAL", amt(bill.subtotal)],
    ...(bill.cgstPct > 0 || bill.cgst > 0 ? [[`CGST:${bill.cgstPct.toFixed(2)}%`, amt(bill.cgst)] as [string, string]] : []),
    ...(bill.sgstPct > 0 || bill.sgst > 0 ? [[`SGST:${bill.sgstPct.toFixed(2)}%`, amt(bill.sgst)] as [string, string]] : []),
  ];
  if (bill.serviceCharge > 0) rows.push([`SERVICE CHG:${bill.serviceChargePct}%`, amt(bill.serviceCharge)]);
  if (bill.discount && bill.discount.amount > 0) {
    rows.push([bill.discount.type === "percent" ? `DISCOUNT:${bill.discount.value}%` : "DISCOUNT", `-${amt(bill.discount.amount)}`]);
  }
  return rows;
}

const countLine = (bill: ThermalBillData) =>
  `Total Items - ${bill.lines.length}, No of Quantity - ${bill.lines.reduce((n, l) => n + l.qty, 0)}`;

/** "Paid by UPI : Rs 150.00" once paid, else "Amount To Be Paid : Rs 150.00". */
const amountLine = (bill: ThermalBillData) =>
  bill.paid ? `Paid by ${bill.paymentMode} : Rs ${amt(bill.grandTotal)}` : `Amount To Be Paid : Rs ${amt(bill.grandTotal)}`;

const FOOTER = ["THANK YOU, VISIT AGAIN...!!!"];

/* ------------------------------------------------------------------ */
/* HTML: on-screen preview + print window                              */
/* ------------------------------------------------------------------ */

/** Styles for `thermalBillHtml`, scoped under `.tb`. */
export const THERMAL_BILL_CSS = `
.tb{width:100%;font-family:"Courier New",ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;line-height:1.4;color:#141414;background:#fff;text-align:left}
.tb *{box-sizing:border-box;margin:0;padding:0}
.tb-c{text-align:center}
.tb-logo{width:34px;height:34px;border:2px solid #141414;margin:0 auto 6px;display:grid;place-items:center}
.tb-logo.tb-img{width:56px;height:56px;border:0}
.tb-logo.tb-img img{max-width:100%;max-height:100%;object-fit:contain;filter:grayscale(1) contrast(1.2)}
.tb-name{font-size:21px;font-weight:800;letter-spacing:2px;line-height:1.15;text-transform:uppercase}
.tb-tag{font-size:11px;font-weight:700;letter-spacing:.5px;text-transform:uppercase;margin-top:2px}
.tb-addr{font-size:11.5px;margin-top:3px}
.tb-phone{font-size:15px;font-weight:700;margin-top:4px}
.tb-ids{font-size:11.5px;margin-top:2px}
.tb-billno{font-size:15px;font-weight:800;margin-top:8px}
.tb-type{font-size:15px;font-weight:800;letter-spacing:1px;text-transform:uppercase}
.tb-row{display:flex;justify-content:space-between;gap:8px}
.tb-meta{margin-top:8px;font-size:12px}
.tb-dash{border-top:1.5px dashed #141414;margin:6px 0}
.tb-items{width:100%;border-collapse:collapse;font-size:12px}
.tb-items th{font-weight:700;text-align:right;padding:0 0 0 10px;white-space:nowrap}
.tb-items td{text-align:right;padding:2px 0 2px 10px;vertical-align:top;white-space:nowrap}
.tb-items th:first-child,.tb-items td:first-child{text-align:left;padding-left:0;white-space:normal;width:100%}
.tb-items thead tr{border-bottom:1.5px dashed #141414}
.tb-items thead th{padding-bottom:5px}
.tb-items tbody tr:first-child td{padding-top:6px}
.tb-tax{margin-left:36%;font-size:12px}
.tb-total{display:flex;justify-content:space-between;align-items:baseline;font-weight:800;padding:2px 10%;font-size:19px;letter-spacing:1px}
.tb-count{text-align:center;font-size:12px}
.tb-foot{text-align:center;font-size:12px;margin-top:6px}
.tb-amt{text-align:center;font-size:12.5px;font-weight:700;margin-top:8px}
`;

/** The receipt as HTML (all text escaped). Wrap it in an element that has THERMAL_BILL_CSS. */
export function thermalBillHtml(bill: ThermalBillData) {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const shop = bill.shop;
  const [placeLbl, placeVal] = placeOf(bill);
  const row = (l: string, r: string, cls = "tb-row") => `<div class="${cls}"><span>${l}</span><span>${r}</span></div>`;

  return `<div class="tb">
  <div class="tb-c">
    ${
      shop.logo
        ? `<div class="tb-logo tb-img"><img src="${esc(shop.logo)}" alt=""></div>`
        : `<div class="tb-logo"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#141414" stroke-width="2" stroke-linecap="round"><path d="${LOGO_PATH}"/></svg></div>`
    }
    <div class="tb-name">${esc(shop.name)}</div>
    ${shop.tagline ? `<div class="tb-tag">${esc(shop.tagline)}</div>` : ""}
    ${addressOf(bill).length ? `<div class="tb-addr">${addressOf(bill).map((l) => `<div>${esc(l)}</div>`).join("")}</div>` : ""}
    ${shop.phone ? `<div class="tb-phone">Phone: ${esc(shop.phone)}</div>` : ""}
    ${shop.gstin ? `<div class="tb-ids">GSTIN : ${esc(shop.gstin.toUpperCase())}</div>` : ""}
    ${shop.fssai ? `<div class="tb-ids">FSSAI Lic : ${esc(shop.fssai)}</div>` : ""}
    <div class="tb-billno">BILL NO : ${esc(bill.billNo)}</div>
    <div class="tb-type">${esc(bill.orderType)}</div>
  </div>
  <div class="tb-meta">
    ${row(`Customer : ${esc(bill.customerName)}`, `${placeLbl} : ${esc(placeVal)}`)}
    <div>Date : ${esc(bill.dateTime)}</div>
  </div>
  <div class="tb-dash"></div>
  <table class="tb-items">
    <thead><tr><th>Item Name</th><th>Price</th><th>QTY</th><th>SUB</th></tr></thead>
    <tbody>${bill.lines
      .map((l) => `<tr><td>${esc(l.name)}</td><td>${amt(l.unitPrice)}</td><td>${l.qty}</td><td>${amt(l.total)}</td></tr>`)
      .join("")}</tbody>
  </table>
  <div class="tb-dash"></div>
  <div class="tb-tax">${taxRows(bill).map(([k, v]) => row(esc(k), v)).join("")}</div>
  <div class="tb-dash"></div>
  ${row("TOTAL Rs", amt(bill.grandTotal), "tb-total")}
  <div class="tb-dash"></div>
  <div class="tb-count">${countLine(bill)}</div>
  <div class="tb-dash"></div>
  <div class="tb-foot">${FOOTER.map((l) => `<div>${l}</div>`).join("")}</div>
  <div class="tb-amt">${esc(amountLine(bill))}</div>
</div>`;
}

/** Opens an 80mm thermal-formatted print window and prints immediately. */
export function printThermalBill(bill: ThermalBillData) {
  const w = window.open("", "_blank", "width=380,height=720");
  if (!w) return;
  const title = bill.billNo.replace(/[&<>"]/g, "");
  w.document.write(`<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${title}</title>
<style>
  @page { size: 80mm auto; margin: 3mm; }
  body { width: 74mm; margin: 0 auto; padding: 6px 2px; background: #fff; }
  ${THERMAL_BILL_CSS}
</style>
</head>
<body>
${thermalBillHtml(bill)}
<script>print();setTimeout(()=>close(),350)</script>
</body>
</html>`);
  w.document.close();
}

/* ------------------------------------------------------------------ */
/* PNG: the same receipt drawn on a canvas                             */
/* ------------------------------------------------------------------ */

/** Renders the thermal receipt onto a crisp 2x canvas and downloads it as a PNG image. */
export function downloadThermalBillPng(bill: ThermalBillData) {
  // the shop logo is a picture: wait for it to load, then draw
  if (bill.shop.logo) {
    const img = new Image();
    img.onload = () => drawBillPng(bill, img);
    img.onerror = () => drawBillPng(bill, null);
    img.src = bill.shop.logo;
  } else drawBillPng(bill, null);
}

function drawBillPng(bill: ThermalBillData, logoImg: HTMLImageElement | null) {
  const W = 576; // 80 mm paper at 203 dpi
  const PAD = 26;
  const SCALE = 2;
  const MONO = '"Courier New", ui-monospace, SFMono-Regular, Menlo, monospace';
  const INK = "#141414";

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // Lay the receipt out first (to know its height), then size the canvas and draw.
  const ops: ((c: CanvasRenderingContext2D) => void)[] = [];
  let y = PAD;
  const font = (size: number, weight = 400) => `${weight} ${size}px ${MONO}`;
  const width = (s: string, size: number, weight = 400) => {
    ctx.font = font(size, weight);
    return ctx.measureText(s).width;
  };
  /** Wraps text to lines no wider than maxW. */
  const wrap = (s: string, maxW: number, size: number, weight = 400) => {
    const out: string[] = [];
    let cur = "";
    for (const word of s.split(/\s+/)) {
      const next = cur ? `${cur} ${word}` : word;
      if (cur && width(next, size, weight) > maxW) {
        out.push(cur);
        cur = word;
      } else cur = next;
    }
    if (cur) out.push(cur);
    return out.length ? out : [""];
  };
  /** One text line of height lh; `parts` are drawn on its baseline. */
  const line = (lh: number, size: number, parts: { s: string; x: number; align?: CanvasTextAlign; weight?: number; maxW?: number }[]) => {
    const base = y + lh * 0.76;
    ops.push((c) => {
      for (const p of parts) {
        c.font = font(size, p.weight);
        c.textAlign = p.align ?? "left";
        c.fillText(p.s, p.x, base, p.maxW);
      }
    });
    y += lh;
  };
  const center = (s: string, size: number, weight = 400, lh = size * 1.35) => {
    for (const l of wrap(s, W - PAD * 2, size, weight)) line(lh, size, [{ s: l, x: W / 2, align: "center", weight, maxW: W - PAD * 2 }]);
  };
  const dash = () => {
    const at = y + 9;
    ops.push((c) => {
      c.save();
      c.strokeStyle = INK;
      c.lineWidth = 1.6;
      c.setLineDash([7, 5]);
      c.beginPath();
      c.moveTo(PAD, at);
      c.lineTo(W - PAD, at);
      c.stroke();
      c.restore();
    });
    y += 18;
  };
  const gap = (h: number) => {
    y += h;
  };

  // logo
  const logoY = y;
  ops.push((c) => {
    if (logoImg) {
      const box = 64;
      const k = Math.min(box / logoImg.width, box / logoImg.height);
      const w = logoImg.width * k;
      const h = logoImg.height * k;
      c.save();
      c.filter = "grayscale(1)";
      c.drawImage(logoImg, (W - w) / 2, logoY + (box - h) / 2, w, h);
      c.restore();
      return;
    }
    const s = 44;
    const x = (W - s) / 2;
    c.save();
    c.strokeStyle = INK;
    c.lineWidth = 3;
    c.strokeRect(x, logoY, s, s);
    c.translate(x + (s - 26) / 2, logoY + (s - 26) / 2);
    c.scale(26 / 24, 26 / 24);
    c.lineWidth = 2;
    c.lineCap = "round";
    c.stroke(new Path2D(LOGO_PATH));
    c.restore();
  });
  y += logoImg ? 72 : 52;

  // shop header
  const shop = bill.shop;
  center(shop.name.toUpperCase(), 30, 800, 36);
  if (shop.tagline) center(shop.tagline.toUpperCase(), 15, 700, 21);
  gap(3);
  for (const l of addressOf(bill)) center(l, 16, 400, 21);
  if (shop.phone) {
    gap(3);
    center(`Phone: ${shop.phone}`, 21, 700, 27);
  }
  if (shop.gstin) center(`GSTIN : ${shop.gstin.toUpperCase()}`, 16, 400, 21);
  if (shop.fssai) center(`FSSAI Lic : ${shop.fssai}`, 16, 400, 21);
  gap(8);
  center(`BILL NO : ${bill.billNo}`, 21, 800, 27);
  center(bill.orderType.toUpperCase(), 21, 800, 27);
  gap(8);

  // customer, table / token, date
  const [placeLbl, placeVal] = placeOf(bill);
  const place = `${placeLbl} : ${placeVal}`;
  const placeW = width(place, 17);
  line(23, 17, [
    { s: `Customer : ${bill.customerName}`, x: PAD, maxW: W - PAD * 2 - placeW - 14 },
    { s: place, x: W - PAD, align: "right" },
  ]);
  line(23, 17, [{ s: `Date : ${bill.dateTime}`, x: PAD }]);
  dash();

  // items
  const colSub = W - PAD;
  const colQty = colSub - 112;
  const colPrice = colQty - 62;
  const nameW = colPrice - 92 - PAD;
  line(23, 17, [
    { s: "Item Name", x: PAD, weight: 700 },
    { s: "Price", x: colPrice, align: "right", weight: 700 },
    { s: "QTY", x: colQty, align: "right", weight: 700 },
    { s: "SUB", x: colSub, align: "right", weight: 700 },
  ]);
  dash();
  for (const l of bill.lines) {
    const names = wrap(l.name, nameW, 17);
    names.forEach((n, i) =>
      line(
        23,
        17,
        i === 0
          ? [
              { s: n, x: PAD },
              { s: amt(l.unitPrice), x: colPrice, align: "right" },
              { s: String(l.qty), x: colQty, align: "right" },
              { s: amt(l.total), x: colSub, align: "right" },
            ]
          : [{ s: n, x: PAD }],
      ),
    );
    gap(3);
  }
  dash();

  // tax block, right half
  const taxX = PAD + (W - PAD * 2) * 0.36;
  for (const [k, v] of taxRows(bill)) {
    line(23, 17, [
      { s: k, x: taxX },
      { s: v, x: W - PAD, align: "right" },
    ]);
  }
  dash();

  // big total
  const inset = (W - PAD * 2) * 0.1;
  line(36, 27, [
    { s: "TOTAL Rs", x: PAD + inset, weight: 800 },
    { s: amt(bill.grandTotal), x: W - PAD - inset, align: "right", weight: 800 },
  ]);
  dash();
  center(countLine(bill), 17, 400, 23);
  dash();

  // footer
  for (const l of FOOTER) center(l, 17, 400, 23);
  gap(8);
  center(amountLine(bill), 18, 700, 24);
  y += PAD;

  canvas.width = W * SCALE;
  canvas.height = Math.ceil(y * SCALE);
  ctx.scale(SCALE, SCALE);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, y);
  ctx.fillStyle = INK;
  for (const op of ops) op(ctx);

  const link = document.createElement("a");
  link.download = bill.fileName;
  link.href = canvas.toDataURL("image/png");
  link.click();
}
