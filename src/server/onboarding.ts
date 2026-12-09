// First-launch registration: checks the shop + login details, creates the restaurant (its own
// database, 7-day trial) and fills in its bill settings, tables and UPI. Server-only.

import { cleanLogo } from "@/lib/restaurant";
import { checkPasswordRules, EMAIL_RE, hashPassword } from "./auth";
import { ensureSchemaAndSeed, state, withStore } from "./db";
import { ensureMasterReady, masterQuery, registerTenant, type TenantRecord } from "./master";
import { savePayments } from "./shop";
import { newTableConfig } from "./store";

export const PLACE_TYPES = ["Restaurant", "Cafe", "Bakery & sweets", "Fast food / Quick service", "Bar & lounge", "Cloud kitchen", "Food court stall", "Other"] as const;

export interface RegistrationInput {
  shop: {
    name?: string;
    slug?: string;
    tagline?: string;
    phone?: string;
    tables?: number;
    placeType?: string;
    logo?: string;
    address?: string;
    city?: string;
    pinCode?: string;
    gstin?: string;
    fssai?: string;
    billPrefix?: string;
    serviceChargePct?: number;
    upiId?: string;
  };
  account: { name?: string; email?: string; password?: string };
}

const str = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
export const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;
const RESERVED = new Set(["admin", "api", "register", "login", "setup", "counter", "kitchen", "table", "scan", "r", "t", "www"]);

/** Is this web address (URL name) free to use? */
export async function slugStatus(raw: string): Promise<{ ok: boolean; message: string }> {
  const slug = raw.trim().toLowerCase();
  if (slug.length < 2) return { ok: false, message: "At least 2 characters" };
  if (!SLUG_RE.test(slug)) return { ok: false, message: "Use small letters, numbers and dashes" };
  if (RESERVED.has(slug)) return { ok: false, message: "That name is reserved — try another" };
  await ensureMasterReady();
  const hit = await masterQuery(`SELECT 1 FROM tenants WHERE slug = $1`, [slug]);
  return hit.rowCount ? { ok: false, message: "Already taken — try another" } : { ok: true, message: "Available" };
}

/** Everything the form sends, checked and cleaned. Throws a message for the first problem. */
export function checkRegistration(input: RegistrationInput) {
  const s = input.shop ?? {};
  const a = input.account ?? {};
  const name = str(s.name, 60);
  const slug = str(s.slug, 40).toLowerCase();
  const phone = str(s.phone, 20);
  const tables = Math.round(Number(s.tables));
  const address = str(s.address, 120);
  const city = str(s.city, 40);
  const pinCode = str(s.pinCode, 6);
  const gstin = str(s.gstin, 15).toUpperCase();
  const fssai = str(s.fssai, 14).replace(/\D/g, "");
  const sc = Number(s.serviceChargePct ?? 0);
  const upiId = str(s.upiId, 60);
  const placeType = PLACE_TYPES.includes(s.placeType as (typeof PLACE_TYPES)[number]) ? String(s.placeType) : "Restaurant";
  const initials = name.split(/\s+/).map((w) => w[0] ?? "").join("").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
  const billPrefix = (str(s.billPrefix, 10).toUpperCase().replace(/[^A-Z0-9]/g, "") || initials || "BILL").slice(0, 10);

  if (name.length < 2) throw new Error("Enter your shop name");
  if (!SLUG_RE.test(slug) || RESERVED.has(slug)) throw new Error("Choose a web address with small letters, numbers and dashes");
  if (!/^[+\d][\d\s-]{6,18}$/.test(phone)) throw new Error("Enter the shop phone number");
  if (!Number.isInteger(tables) || tables < 1 || tables > 100) throw new Error("Number of tables should be 1–100");
  if (address.length < 3) throw new Error("Enter the shop address");
  if (city.length < 2) throw new Error("Enter the city");
  if (!/^\d{6}$/.test(pinCode)) throw new Error("PIN code should be 6 digits");
  if (gstin && !/^[0-9]{2}[A-Z0-9]{13}$/.test(gstin)) throw new Error("GSTIN should be 15 letters and numbers");
  if (fssai && fssai.length !== 14) throw new Error("FSSAI licence number should be 14 digits");
  if (!Number.isFinite(sc) || sc < 0 || sc > 25) throw new Error("Service charge should be 0–25 %");
  if (upiId && !/^[\w.-]{2,}@[a-zA-Z]{2,}$/.test(upiId)) throw new Error("UPI ID looks like name@bank");
  const logo = cleanLogo(s.logo);

  const ownerName = str(a.name, 60);
  const email = str(a.email, 100).toLowerCase();
  const password = String(a.password ?? "");
  if (ownerName.length < 2) throw new Error("Enter your name");
  if (!EMAIL_RE.test(email)) throw new Error("Enter a valid email — you sign in with it");
  checkPasswordRules(password);

  return {
    shop: { name, slug, tagline: str(s.tagline, 80), phone, tables, placeType, logo, address, city, pinCode, gstin, fssai, billPrefix, serviceChargePct: sc, upiId },
    account: { ownerName, email, password },
  };
}

/** Creates the restaurant and fills in its settings. Returns its record. */
export async function registerRestaurant(input: RegistrationInput): Promise<TenantRecord> {
  const { shop, account } = checkRegistration(input);
  const t = await registerTenant(
    {
      name: shop.name,
      slug: shop.slug,
      ownerName: account.ownerName,
      ownerEmail: account.email,
      passwordHash: hashPassword(account.password),
      placeType: shop.placeType,
      plan: "starter",
      status: "trial",
      source: "signup",
    },
    ensureSchemaAndSeed,
  );

  await withStore(
    { lock: true },
    () => {
      const s = state();
      s.settings.receipt = {
        name: shop.name,
        tagline: shop.tagline,
        address: `${shop.address}\n${shop.city} ${shop.pinCode}`,
        phone: shop.phone,
        gstin: shop.gstin,
        fssai: shop.fssai,
        billPrefix: shop.billPrefix,
        serviceChargePct: shop.serviceChargePct,
        ...(shop.logo ? { logo: shop.logo } : {}),
      };
      // the starter tables become the number they asked for (4 seats each; they can change it later)
      s.tableConfig = s.tableConfig.filter((c) => c.table <= shop.tables);
      for (let n = 1; n <= shop.tables; n++) if (!s.tableConfig.some((c) => c.table === n)) s.tableConfig.push(newTableConfig(n, 4));
      if (shop.upiId) {
        try {
          savePayments({ upiId: shop.upiId, payeeName: shop.name });
        } catch {
          /* a UPI ID the payments screen doesn't accept: they can add it there later */
        }
      }
    },
    t,
  );
  return t;
}
