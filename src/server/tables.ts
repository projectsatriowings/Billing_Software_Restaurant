// Tables, their QR codes, and who may use a table. Server-only.
//
// Every table's QR opens  <base>/t/<table>-<code>  (e.g. /t/3-h2w8zc).
// That link checks the secret code, gives the phone a table pass (cookie) and opens /table/<n>.
// Guest pages and APIs only work with a valid pass — typing /table/3 by hand isn't enough.
// "New code" on the counter makes every old QR (and pass) for that table stop working.

import { networkInterfaces } from "node:os";
import type { FloorStatus } from "@/lib/api-types";
import { MAX_ROOMS, freeSpot, layoutProblem, roundPos, snap, type FloorRoom, type PlacedTable } from "@/lib/layout";
import { planLimits } from "@/lib/plans";
import { guestWifi, shopName, tenantPrefix } from "./shop";
import { dayKey } from "./clock";
import { currentTenant } from "./db";
import { bad, parseTable } from "./http";
import { isStaffToken } from "./staff";
import { getTable, newCode, newTableConfig, placedTables, save, state, tableConfigs, viewCounter } from "./store";

export const TABLE_COOKIE = "abc_table";
const PASS_HOURS = 12;

const config = (table: number) => state().tableConfig.find((c) => c.table === table);
const today = () => dayKey();

/* ------------------------------------------------------------------ */
/* Access                                                              */
/* ------------------------------------------------------------------ */

type CookieGetter = (name: string) => string | undefined;

/** Does this phone hold a pass for this table's active session? Staff devices may open any table. */
export function canUseTable(get: CookieGetter, table: number) {
  if (isStaffToken(get("abc_staff"))) return true;
  const c = config(table);
  const sessionId = state().tables[table]?.sessionId;
  return Boolean(c && sessionId) && get(TABLE_COOKIE) === `${table}.${c!.code}.${sessionId}`;
}

export function tablePassCookie(table: number) {
  const c = config(table);
  if (!c) return null;
  const t = getTable(table);
  t.passIssued = true; // keep this session, or the pass would point at nothing on the next request
  const sessionId = t.sessionId;
  return `${TABLE_COOKIE}=${encodeURIComponent(`${table}.${c.code}.${sessionId}`)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${PASS_HOURS * 3600}`;
}

export function cookieGetter(req: Request): CookieGetter {
  const jar = new Map(
    (req.headers.get("cookie") ?? "").split(/;\s*/).filter(Boolean).map((p) => {
      const i = p.indexOf("=");
      return [p.slice(0, i), decodeURIComponent(p.slice(i + 1))] as const;
    }),
  );
  return (name) => jar.get(name);
}

/** For guest API routes: the table number, or an error response to send back. */
export function guestTable(req: Request, raw: string): number | Response {
  const table = parseTable(raw);
  if (!table || !config(table)) return bad("Unknown table", 404);
  if (!canUseTable(cookieGetter(req), table)) return bad("Scan the QR code on your table to order", 403);
  return table;
}

/** Handles a scanned QR slug like "3-h2w8zc": returns the table and the pass cookie, or null if the code is wrong/old. */
export function scan(slug: string) {
  const m = /^(\d{1,3})-([a-z0-9]{4,12})$/.exec(slug.toLowerCase());
  if (!m) return null;
  const table = Number(m[1]);
  const c = config(table);
  if (!c || c.code !== m[2]) return null;
  const day = today();
  c.scans = c.scans.day === day ? { day, count: c.scans.count + 1 } : { day, count: 1 };
  save();
  return {
    table,
    cookie: tablePassCookie(table)!,
  };
}

/* ------------------------------------------------------------------ */
/* QR address                                                          */
/* ------------------------------------------------------------------ */

export type AddressKind = "local" | "lan" | "public";

export function addressKind(url: string): AddressKind {
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {
    return "local";
  }
  if (host === "localhost" || host.endsWith(".localhost") || host === "[::1]" || host.startsWith("127.")) return "local";
  if (/^(10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host) || host.endsWith(".local")) return "lan";
  return "public";
}

/** The address the counter is opened on, e.g. http://localhost:3000 */
function originOf(req: Request) {
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "localhost:3000";
  const proto = req.headers.get("x-forwarded-proto") ?? (host.startsWith("localhost") || /^[\d.:]+$/.test(host) ? "http" : "https");
  return `${proto}://${host}`;
}

/** This computer's addresses on the shop Wi-Fi, same port as now. */
function lanAddresses(req: Request) {
  const port = new URL(originOf(req)).port;
  const out: string[] = [];
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family === "IPv4" && !a.internal && !a.address.startsWith("169.254.")) out.push(`http://${a.address}${port ? `:${port}` : ""}`);
    }
  }
  return out;
}

export function cleanBaseUrl(raw: string) {
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`);
  } catch {
    throw new Error("That doesn't look like a web address");
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("Use an http or https address");
  return u.origin;
}

/* ------------------------------------------------------------------ */
/* Counter: Tables & QR                                                */
/* ------------------------------------------------------------------ */

export interface TablesView {
  now: number;
  base: { url: string; kind: AddressKind; fromSettings: boolean };
  suggestions: string[];
  wifi: { ssid: string; password: string };
  restaurant: string;
  logo: string | null;
  tables: {
    table: number;
    seats: number;
    code: string;
    url: string;
    codeAt: number;
    printedAt: number | null;
    scansToday: number;
    status: FloorStatus;
  }[];
}

export function viewTables(req: Request, now = Date.now()): TablesView {
  const saved = state().settings.baseUrl;
  const url = saved ?? originOf(req);
  const status = new Map(viewCounter(now).tables.map((t) => [t.table, t.status]));
  const day = today();
  // a registered restaurant's QR codes carry its address (/r/<slug>), so a guest's phone opens
  // that restaurant's menu — not the demo store's
  const prefix = tenantPrefix();
  return {
    now,
    base: { url, kind: addressKind(url), fromSettings: Boolean(saved) },
    suggestions: lanAddresses(req).filter((s) => s !== url),
    wifi: guestWifi() ?? { ssid: "", password: "" },
    restaurant: shopName(),
    logo: state().settings.receipt?.logo ?? null,
    tables: tableConfigs().map((c) => ({
      table: c.table,
      seats: c.seats,
      code: c.code,
      url: `${url}${prefix}/t/${c.table}-${c.code}`,
      codeAt: c.codeAt,
      printedAt: c.printedAt,
      scansToday: c.scans.day === day ? c.scans.count : 0,
      status: status.get(c.table) ?? "free",
    })),
  };
}

const seatsOk = (n: unknown) => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 40;

/** Writes the automatic spots of never-placed tables, so adding one more doesn't move them. */
function pinPlaces() {
  for (const p of placedTables()) {
    const c = config(p.table);
    if (c) Object.assign(c, { room: p.room, x: p.x, z: p.z, turn: p.turn });
  }
}

/** A free spot in the table's room for a table that is new or just changed size. */
function findSpotFor(c: { table: number; seats: number; room: string; turn: 0 | 90 }) {
  const others = placedTables().filter((p) => p.room === c.room && p.table !== c.table);
  return freeSpot(others, c.seats, c.turn);
}

function assertTableLimit(nextCount: number) {
  const t = currentTenant();
  if (!t) return;
  const { maxTables } = planLimits(t.plan);
  if (maxTables !== null && nextCount > maxTables) {
    throw new Error(`Your ${t.plan} plan allows up to ${maxTables} tables — upgrade your plan to add more`);
  }
}

export function tablesAction(action: string, input: { table?: number; seats?: number; tables?: number[]; url?: string | null }) {
  const s = state();
  const c = input.table !== undefined ? config(input.table) : undefined;
  switch (action) {
    case "add": {
      const table = Number(input.table);
      if (!Number.isInteger(table) || table < 1 || table > 999) throw new Error("Table number must be 1–999");
      if (config(table)) throw new Error(`Table ${table} already exists`);
      if (!seatsOk(input.seats)) throw new Error("Seats must be 1–40");
      assertTableLimit(s.tableConfig.length + 1);
      pinPlaces();
      const added = newTableConfig(table, input.seats!);
      Object.assign(added, findSpotFor(added));
      s.tableConfig.push(added);
      break;
    }
    case "edit": {
      if (!c) throw new Error("Unknown table");
      if (!seatsOk(input.seats)) throw new Error("Seats must be 1–40");
      pinPlaces();
      c.seats = input.seats!;
      // a bigger table may now bump into a neighbour: move it to a free spot
      const room = placedTables().filter((p) => p.room === c.room);
      if (layoutProblem(room)) Object.assign(c, findSpotFor(c));
      break;
    }
    case "remove": {
      if (!c) throw new Error("Unknown table");
      const open = s.tables[c.table];
      if (open && open.rounds.length && !open.paidAt) throw new Error(`Table ${c.table} has an open bill — settle it first`);
      s.tableConfig = s.tableConfig.filter((x) => x !== c);
      break;
    }
    case "new-code":
      if (!c) throw new Error("Unknown table");
      c.code = newCode();
      c.codeAt = Date.now();
      c.printedAt = null;
      break;
    case "printed":
      for (const n of input.tables ?? []) {
        const x = config(n);
        if (x) x.printedAt = Date.now();
      }
      break;
    case "base": {
      const next = input.url ? cleanBaseUrl(input.url) : null;
      // a new address changes every QR, so the printed cards are out of date
      if (next !== s.settings.baseUrl) for (const x of s.tableConfig) x.printedAt = null;
      s.settings.baseUrl = next;
      break;
    }
    default:
      throw new Error("Unknown action");
  }
  save();
}

/* ------------------------------------------------------------------ */
/* Counter: floor plan (Edit layout)                                   */
/* ------------------------------------------------------------------ */

export interface LayoutInput {
  rooms?: unknown;
  tables?: unknown;
  /** table numbers that are new in this layout (get a fresh QR code) */
  added?: unknown;
  /** table numbers to take away (only when they have no open bill) */
  removed?: unknown;
}

const numberList = (x: unknown) => (Array.isArray(x) ? x.filter((n): n is number => Number.isInteger(n)) : []);

/**
 * Saves the floor plan from Edit layout in one go: rooms, and for the listed tables their seats,
 * room, spot and turn. Only tables in `removed` are taken away, so a table someone added on
 * another screen meanwhile is kept. Moving a table never changes its QR.
 */
export function saveLayout(input: LayoutInput) {
  const s = state();
  if (!Array.isArray(input.rooms) || !Array.isArray(input.tables)) throw new Error("Nothing to save");

  const rooms: FloorRoom[] = input.rooms.map((r) => {
    const id = String((r as FloorRoom)?.id ?? "");
    const name = String((r as FloorRoom)?.name ?? "").trim().replace(/\s+/g, " ");
    if (!/^[a-z0-9-]{1,24}$/.test(id)) throw new Error("Bad room");
    if (!name || name.length > 24) throw new Error("Room names need 1–24 letters");
    return { id, name };
  });
  if (!rooms.length) throw new Error("Keep at least one room");
  if (rooms.length > MAX_ROOMS) throw new Error(`At most ${MAX_ROOMS} rooms`);
  if (new Set(rooms.map((r) => r.id)).size !== rooms.length) throw new Error("Two rooms have the same id");
  if (new Set(rooms.map((r) => r.name.toLowerCase())).size !== rooms.length) throw new Error("Two rooms have the same name");
  const roomIds = new Set(rooms.map((r) => r.id));

  const tables: PlacedTable[] = input.tables.map((raw) => {
    const t = raw as Partial<PlacedTable>;
    const table = Number(t.table);
    if (!Number.isInteger(table) || table < 1 || table > 999) throw new Error("Table numbers must be 1–999");
    if (!seatsOk(t.seats)) throw new Error(`Table ${table}: seats must be 1–40`);
    if (!roomIds.has(String(t.room))) throw new Error(`Table ${table}: pick a room`);
    if (!Number.isFinite(t.x) || !Number.isFinite(t.z) || Math.abs(t.x!) > 400 || Math.abs(t.z!) > 400) throw new Error(`Table ${table}: bad position`);
    if (t.turn !== 0 && t.turn !== 90) throw new Error(`Table ${table}: bad turn`);
    return { table, seats: t.seats!, room: String(t.room), x: roundPos(snap(t.x!)), z: roundPos(snap(t.z!)), turn: t.turn };
  });
  if (new Set(tables.map((t) => t.table)).size !== tables.length) throw new Error("Two tables have the same number");

  const added = new Set(numberList(input.added));
  const removed = new Set(numberList(input.removed));
  const listed = new Set(tables.map((t) => t.table));
  for (const t of tables) {
    if (added.has(t.table) && config(t.table)) throw new Error(`Table ${t.table} already exists — give the new table another number`);
    if (!added.has(t.table) && !config(t.table)) throw new Error(`Table ${t.table} was removed on another screen — press Cancel and edit again`);
  }
  for (const n of removed) {
    if (listed.has(n)) continue;
    const open = s.tables[n];
    if (config(n) && open && open.rounds.length && !open.paidAt) throw new Error(`Table ${n} has an open bill — settle it before removing it`);
  }

  // tables this layout didn't touch keep their spot (their room falls back to the first one if it's gone)
  const untouched = placedTables()
    .filter((p) => !listed.has(p.table) && !removed.has(p.table))
    .map((p) => ({ ...p, room: roomIds.has(p.room) ? p.room : rooms[0].id }));
  const problem = layoutProblem([...tables, ...untouched]);
  if (problem) throw new Error(problem);
  if (added.size > 0) assertTableLimit(tables.length + untouched.length);

  s.tableConfig = s.tableConfig.filter((c) => listed.has(c.table) || !removed.has(c.table));
  for (const t of [...tables, ...untouched]) {
    let c = config(t.table);
    if (!c) {
      c = newTableConfig(t.table, t.seats);
      s.tableConfig.push(c);
    }
    Object.assign(c, { seats: t.seats, room: t.room, x: t.x, z: t.z, turn: t.turn });
  }
  s.settings.rooms = rooms;
  save();
}
