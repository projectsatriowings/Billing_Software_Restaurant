// Restaurant details shown to customers and printed on thermal bills.
// Stored per-tenant in the database and edited from /counter Shop Settings & Payments & Wi-Fi.

export interface ShopReceiptSettings {
  name: string;
  tagline: string;
  address: string;
  phone: string;
  gstin: string;
  /** FSSAI food licence number — Indian restaurant bills print it under the GSTIN */
  fssai: string;
  billPrefix: string;
  cgstPct: number;
  sgstPct: number;
  serviceChargePct: number;
  /** shop logo as a small data: URL (PNG / JPEG / WebP) — printed on bills, shown on sign-in */
  logo?: string;
  /** primary accent color (#RRGGBB) — suggested from the shop logo */
  themeColor?: string;
  /** dark colour (#RRGGBB) used instead of black: sidebar, dark buttons, text */
  darkColor?: string;
}

const LOGO_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const HEX_RE = /^#[0-9a-f]{6}$/i;
export const MAX_LOGO_CHARS = 300_000;

/** A valid logo, undefined for "no logo"; throws for something that isn't a small image. */
export function cleanLogo(v: unknown): string | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  if (typeof v !== "string" || !LOGO_RE.test(v)) throw new Error("The logo should be a PNG or JPG picture");
  if (v.length > MAX_LOGO_CHARS) throw new Error("The logo picture is too big — use a smaller one");
  return v;
}

export const DEFAULT_RECEIPT_SETTINGS: ShopReceiptSettings = {
  name: "ABC Restaurant",
  tagline: "GOOD FOOD. GREAT MEMORIES.",
  address: "",
  phone: "",
  gstin: "",
  fssai: "",
  billPrefix: "ABC",
  cgstPct: 2.5,
  sgstPct: 2.5,
  serviceChargePct: 5,
};

export function resolveReceiptSettings(override?: Partial<ShopReceiptSettings> | null): ShopReceiptSettings {
  const sc = override?.serviceChargePct;
  const cgst = override?.cgstPct;
  const sgst = override?.sgstPct;
  const clampPct = (val: unknown, max: number, fallback: number) =>
    typeof val === "number" && Number.isFinite(val) ? Math.min(max, Math.max(0, val)) : fallback;
  return {
    name: override?.name?.trim() || DEFAULT_RECEIPT_SETTINGS.name,
    tagline: override?.tagline !== undefined ? override.tagline.trim() : DEFAULT_RECEIPT_SETTINGS.tagline,
    address: override?.address !== undefined ? override.address.trim() : DEFAULT_RECEIPT_SETTINGS.address,
    phone: override?.phone !== undefined ? override.phone.trim() : DEFAULT_RECEIPT_SETTINGS.phone,
    gstin: override?.gstin !== undefined ? override.gstin.trim() : DEFAULT_RECEIPT_SETTINGS.gstin,
    fssai: override?.fssai !== undefined ? override.fssai.trim() : DEFAULT_RECEIPT_SETTINGS.fssai,
    billPrefix: override?.billPrefix?.trim() || DEFAULT_RECEIPT_SETTINGS.billPrefix,
    cgstPct: clampPct(cgst, 28, DEFAULT_RECEIPT_SETTINGS.cgstPct),
    sgstPct: clampPct(sgst, 28, DEFAULT_RECEIPT_SETTINGS.sgstPct),
    serviceChargePct: clampPct(sc, 25, DEFAULT_RECEIPT_SETTINGS.serviceChargePct),
    ...(typeof override?.logo === "string" && LOGO_RE.test(override.logo) ? { logo: override.logo } : {}),
    ...(typeof override?.themeColor === "string" && HEX_RE.test(override.themeColor.trim()) ? { themeColor: override.themeColor.trim().toLowerCase() } : {}),
    ...(typeof override?.darkColor === "string" && HEX_RE.test(override.darkColor.trim()) ? { darkColor: override.darkColor.trim().toLowerCase() } : {}),
  };
}

export const RESTAURANT = {
  name: DEFAULT_RECEIPT_SETTINGS.name,
  wifi: {
    ssid: "Guest_WiFi",
    password: "",
  },
};

/** Standard Wi-Fi QR payload — phone cameras offer to join the network when they scan it. */
export const wifiQrPayload = (ssid: string, password: string) => {
  const esc = (s: string) => s.replace(/([\\;,:"])/g, "\\$1");
  return `WIFI:T:WPA;S:${esc(ssid)};P:${esc(password)};;`;
};
