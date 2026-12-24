// The shop's own settings kept on the counter's "Payments & Wi-Fi" page: guest Wi-Fi and how the
// shop takes payments. Server-only.

import type { PayMethod } from "@/lib/api-types";
import {
  canShowUpi,
  DEFAULT_PAYMENTS,
  DEFAULT_POS,
  POS_CONNECTIONS,
  POS_PROVIDERS,
  UPI_ID,
  type PaymentSettings,
  type PosConnection,
  type PosDeviceSettings,
  type PosProvider,
} from "@/lib/payments";
import { RESTAURANT, resolveReceiptSettings, type ShopReceiptSettings } from "@/lib/restaurant";
import { currentTenant, state } from "./db";

export interface WifiSettings {
  ssid: string;
  password: string;
  /** show it to guests (games page) and on table QR cards */
  show: boolean;
}

export const wifiSettings = (): WifiSettings =>
  state().settings.wifi ?? {
    ssid: currentTenant() ? "" : RESTAURANT.wifi.ssid,
    password: RESTAURANT.wifi.password,
    show: !currentTenant(),
  };

/** What guests see, or null when the shop doesn't share its Wi-Fi. */
export function guestWifi() {
  const w = wifiSettings();
  return w.show && w.ssid ? { ssid: w.ssid, password: w.password } : null;
}

export function paymentSettings(): PaymentSettings {
  const p = state().settings.payments;
  if (!p) return DEFAULT_PAYMENTS;
  return {
    ...DEFAULT_PAYMENTS,
    ...p,
    methods: { ...DEFAULT_PAYMENTS.methods, ...p.methods },
    pos: { ...DEFAULT_POS, ...p.pos },
  };
}

/** Throws when the shop has switched this way of paying off or UPI is not configured in live mode. */
export function checkMethod(method: PayMethod) {
  const p = paymentSettings();
  if (!p.methods[method]) throw new Error(`${method.toUpperCase()} isn't taken here — choose another way to pay`);
  if (method === "upi" && p.live && !canShowUpi(p)) {
    throw new Error("UPI not set up — add your UPI ID in Payments & Wi-Fi");
  }
}

export interface ShopSettingsView {
  now: number;
  shopName: string;
  wifi: WifiSettings;
  payments: PaymentSettings;
  /** the shop details printed on bills (Counter → Shop settings) */
  receipt: ShopReceiptSettings;
  /** a registered restaurant (has its own login and web address), not the demo store */
  registered: boolean;
}

/** The shop's name as guests should see it: its bill settings, else the registered name, else the demo store's. */
export const shopName = () => state().settings.receipt?.name?.trim() || currentTenant()?.name || RESTAURANT.name;

/** "/r/<slug>" for a registered restaurant (its guest links and QR codes), "" for the demo store. */
export const tenantPrefix = () => {
  const t = currentTenant();
  return t ? `/r/${t.slug}` : "";
};

export const viewShopSettings = (now = Date.now()): ShopSettingsView => ({
  now,
  shopName: shopName(),
  wifi: wifiSettings(),
  payments: paymentSettings(),
  receipt: { ...resolveReceiptSettings(state().settings.receipt), name: shopName() },
  registered: Boolean(currentTenant()),
});

export function saveWifi(input: Partial<WifiSettings>) {
  const ssid = String(input.ssid ?? "").trim();
  const password = String(input.password ?? "");
  const show = input.show !== false;
  if (show && (ssid.length < 1 || ssid.length > 32)) throw new Error("Wi-Fi name should be 1–32 letters");
  if (password.length > 63) throw new Error("Wi-Fi password can be at most 63 letters");
  if (password && password.length < 8) throw new Error("Wi-Fi passwords are at least 8 letters (leave it empty for an open network)");
  state().settings.wifi = { ssid: ssid.slice(0, 32), password, show };
}

const PROVIDERS = new Set<PosProvider>(POS_PROVIDERS.map((p) => p.id));
const CONNECTIONS = new Set<PosConnection>(POS_CONNECTIONS.map((c) => c.id));

function cleanPos(input: Partial<PosDeviceSettings>, prev: PosDeviceSettings): PosDeviceSettings {
  const connected = Boolean(input.connected);
  const provider = input.provider && PROVIDERS.has(input.provider) ? input.provider : prev.provider;
  const connection = input.connection && CONNECTIONS.has(input.connection) ? input.connection : prev.connection;
  const deviceName = String(input.deviceName ?? prev.deviceName).trim().slice(0, 40);
  const terminalId = String(input.terminalId ?? prev.terminalId).trim().slice(0, 24);
  const host = String(input.host ?? prev.host).trim().slice(0, 64);

  if (connected) {
    if (!terminalId || !/^[a-zA-Z0-9_-]{3,24}$/.test(terminalId)) {
      throw new Error("Enter a valid Terminal ID (TID) — 3 to 24 letters or digits");
    }
    if (connection === "wifi" && !host) {
      throw new Error("Enter the POS device IP / port (e.g. 192.168.1.45:8080)");
    }
  }

  return {
    connected,
    provider,
    deviceName: deviceName || "Counter POS",
    terminalId,
    connection,
    host,
    lastCheckedAt: connected ? Date.now() : prev.lastCheckedAt,
  };
}

export function savePayments(input: Partial<PaymentSettings>) {
  const current = paymentSettings();
  const upiId = String(input.upiId ?? "").trim();
  const payeeName = String(input.payeeName ?? "").trim();
  const m = input.methods ?? DEFAULT_PAYMENTS.methods;
  const methods = { upi: m.upi !== false, card: m.card !== false, cash: m.cash !== false };
  if (!methods.upi && !methods.card && !methods.cash) throw new Error("Keep at least one way to pay");
  if (upiId && !UPI_ID.test(upiId)) throw new Error("That UPI ID doesn't look right — it's like name@bank");
  if (payeeName.length > 50) throw new Error("Keep the payee name under 50 letters");
  const live = Boolean(input.live);
  if (live && methods.upi && !upiId) throw new Error("Add your UPI ID to accept UPI payments.");
  const pos = input.pos ? cleanPos(input.pos, current.pos ?? DEFAULT_POS) : (current.pos ?? DEFAULT_POS);
  state().settings.payments = { live, upiId, payeeName: payeeName || "", methods, pos };
}

export function savePos(input: Partial<PosDeviceSettings>) {
  const current = paymentSettings();
  const pos = cleanPos(input, current.pos ?? DEFAULT_POS);
  state().settings.payments = { ...current, pos };
}
