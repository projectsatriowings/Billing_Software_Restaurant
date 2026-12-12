// How the shop takes payments, and the UPI "pay to" link. Shared by the server and the screens.
//
// Without a payment gateway the app never touches money: UPI goes straight from the guest's UPI app
// to the bank account behind the shop's UPI ID, card goes through the shop's own card machine, and
// cash to the counter. Staff then mark the bill paid. The app never stores bank account numbers.

import type { PayMethod } from "./api-types";

/** "test" = demo payment, no money moved · "counter" = staff confirmed they received the money */
export type PayMode = "test" | "counter";

export type PosProvider = "pinelabs" | "paytm" | "razorpay" | "mswipe" | "other";
export type PosConnection = "wifi" | "bluetooth" | "usb" | "manual";

export interface PosDeviceSettings {
  /** whether a POS card machine is connected/paired */
  connected: boolean;
  /** e.g. Pine Labs, Paytm EDC, Razorpay POS, Mswipe */
  provider: PosProvider;
  /** friendly name shown at the counter, e.g. "Counter EDC #1" */
  deviceName: string;
  /** Terminal ID (TID) printed on merchant slips */
  terminalId: string;
  /** how the POS device connects to the counter */
  connection: PosConnection;
  /** local IP:port when connection === "wifi" */
  host: string;
  /** epoch ms when the terminal was last connected/tested */
  lastCheckedAt: number | null;
}

export const POS_PROVIDERS: { id: PosProvider; label: string }[] = [
  { id: "pinelabs", label: "Pine Labs" },
  { id: "paytm", label: "Paytm EDC" },
  { id: "razorpay", label: "Razorpay POS" },
  { id: "mswipe", label: "Mswipe" },
  { id: "other", label: "Other EDC" },
];

export const POS_CONNECTIONS: { id: PosConnection; label: string }[] = [
  { id: "wifi", label: "Wi-Fi / LAN" },
  { id: "bluetooth", label: "Bluetooth" },
  { id: "usb", label: "USB" },
  { id: "manual", label: "Standalone" },
];

export const DEFAULT_POS: PosDeviceSettings = {
  connected: false,
  provider: "pinelabs",
  deviceName: "",
  terminalId: "",
  connection: "wifi",
  host: "",
  lastCheckedAt: null,
};

export const posProviderLabel = (id: PosProvider) => POS_PROVIDERS.find((p) => p.id === id)?.label ?? "POS";

export interface PaymentSettings {
  /** false = test mode (demo payments) · true = real payments, confirmed by the counter */
  live: boolean;
  /** the shop's UPI ID, e.g. abcrestaurant@okhdfcbank — guests' UPI payments go to its bank account */
  upiId: string;
  /** the name UPI apps show the guest */
  payeeName: string;
  /** which ways the shop takes money */
  methods: Record<PayMethod, boolean>;
  /** connected POS card machine for Card payments */
  pos?: PosDeviceSettings;
}

export const DEFAULT_PAYMENTS: PaymentSettings = {
  live: false,
  upiId: "",
  payeeName: "",
  methods: { upi: true, card: true, cash: true },
  pos: DEFAULT_POS,
};

export const canUsePos = (p: PaymentSettings) => Boolean(p.methods.card && p.pos?.connected && p.pos.terminalId.trim());

export const PAY_METHODS: { id: PayMethod; label: string }[] = [
  { id: "upi", label: "UPI" },
  { id: "card", label: "Card" },
  { id: "cash", label: "Cash" },
];

/** name@bank — letters, digits, dot, dash, underscore before the @ */
export const UPI_ID = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,63}$/;

/** UPI can be shown as a QR / app link only with a UPI ID to pay to. */
export const canShowUpi = (p: PaymentSettings) => p.methods.upi && UPI_ID.test(p.upiId);

/** The standard UPI payment link (opens GPay, PhonePe, Paytm … with the amount filled in); also the QR's content. */
export function upiLink(p: PaymentSettings, amount: number, note: string) {
  const parts = [
    `pa=${p.upiId}`, // checked by UPI_ID, so no escaping needed (some apps reject %40)
    `pn=${encodeURIComponent(p.payeeName || p.upiId)}`,
    `am=${(Math.round(amount * 100) / 100).toFixed(2)}`,
    "cu=INR",
    `tn=${encodeURIComponent(note.replace(/[^ -~]+/g, "-").slice(0, 50))}`, // plain ASCII: some UPI apps reject other characters
  ];
  return `upi://pay?${parts.join("&")}`;
}

/** The label under a payment: "test mode" or "confirmed at the counter". */
export const payModeLabel = (mode: PayMode | undefined) => (mode === "counter" ? "confirmed at the counter" : "test mode");

/* ------------------------------------------------------------------ */
/* Smart UPI: open the guest's own UPI app with the bill amount filled  */
/* ------------------------------------------------------------------ */

export type UpiAppId = "gpay" | "phonepe" | "paytm" | "bhim";

/**
 * The popular UPI apps. A web page can't see which apps a phone has, so:
 *  - Android: each button opens that app directly (`intent:` with its package); "Other UPI apps"
 *    opens the phone's own list of every UPI app it has;
 *  - iPhone: each button opens that app by its own link (BHIM has none on iPhone, so it's left out there).
 */
export const UPI_APPS: { id: UpiAppId; name: string; android: string; ios: string | null; badge: string; color: string }[] = [
  { id: "gpay", name: "Google Pay", android: "com.google.android.apps.nbu.paisa.user", ios: "gpay://upi/pay", badge: "G", color: "#1a73e8" },
  { id: "phonepe", name: "PhonePe", android: "com.phonepe.app", ios: "phonepe://pay", badge: "Pe", color: "#5f259f" },
  { id: "paytm", name: "Paytm", android: "net.one97.paytm", ios: "paytmmp://pay", badge: "P", color: "#00b9f1" },
  { id: "bhim", name: "BHIM", android: "in.org.npci.upiapp", ios: null, badge: "B", color: "#f47920" },
];

export type PhoneKind = "android" | "ios" | "other";

/** Android / iPhone / anything else (a laptop: show the QR). */
export function phoneKind(ua: string): PhoneKind {
  if (/android/i.test(ua)) return "android";
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && /mobile/i.test(ua))) return "ios";
  return "other";
}

/** The link that opens one UPI app with the shop, amount and note filled in — or null where that app has no link. */
export function upiAppLink(app: (typeof UPI_APPS)[number], kind: PhoneKind, p: PaymentSettings, amount: number, note: string): string | null {
  const query = upiLink(p, amount, note).slice("upi://pay?".length);
  if (kind === "android") return `intent://pay?${query}#Intent;scheme=upi;package=${app.android};end`;
  if (kind === "ios" && app.ios) return `${app.ios}?${query}`;
  return null;
}
