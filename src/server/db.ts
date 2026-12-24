// Postgres storage. Server-only.
//
// Every request runs inside withStore():
//   1. load the rows the request needs into a plain State object (one round trip),
//   2. run the normal app logic, which reads and changes that object via state(),
//   3. compare rows before/after and write only what changed.
// Requests that change things (POST …) hold a database-wide lock from step 1 to 3, so two
// phones ordering at the same moment can't overwrite each other — even on different servers.

import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { cookies, headers } from "next/headers";
import { connection } from "next/server";
import pg from "pg";
import { SEED_MENU } from "@/lib/menu";
import { stationOf } from "@/lib/stations";
import { dayKey, startOfDay } from "./clock";
import { resolveTenant, trialEnded, withDbRetry, type TenantRecord } from "./master";
import { SCHEMA_SQL, SCHEMA_VERSION } from "./schema";
import type { GamesState, HistoryEntry, Player, Room, State, StoredCategory, StoredTable, StoredTakeaway, TableConfig } from "./types";

/* ------------------------------------------------------------------ */
/* Connection                                                          */
/* ------------------------------------------------------------------ */

const LOCK_ID = 7_311_001; // pg_advisory_xact_lock key for "the restaurant's data"

const g = globalThis as unknown as {
  __abcPool?: pg.Pool;
  __abcReady?: Promise<void>;
  __abcTenantReady?: Map<string, Promise<void>>;
};

function pool() {
  if (g.__abcPool) return g.__abcPool;
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL is not set — add your Postgres (Neon) connection string to .env.local or the Vercel project settings");
  // pg treats sslmode=require as verify-full anyway; saying so avoids its warning
  const connectionString = raw.replace(/sslmode=(require|prefer|verify-ca)\b/, "sslmode=verify-full");
  const schema = process.env.DATABASE_SCHEMA; // tests use their own schema (needs a direct, non-pooled connection)
  g.__abcPool = new pg.Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    ...(schema ? { options: `-c search_path=${schema}` } : {}),
  });
  g.__abcPool.on("error", (e) => console.error("Postgres pool error", e));
  return g.__abcPool;
}

/**
 * A connection from the pool. A free Neon database sleeps when idle and the first
 * connection while it wakes up can fail or hang — so one failed attempt is retried.
 */
async function connect(targetPool: pg.Pool = pool()) {
  try {
    return await targetPool.connect();
  } catch (e) {
    console.warn("Postgres connect failed, retrying:", e instanceof Error ? e.message : e);
    await new Promise((r) => setTimeout(r, 300));
    return withDbRetry(() => targetPool.connect()); // short network drops get two more tries
  }
}

export async function query<R extends pg.QueryResultRow = pg.QueryResultRow>(text: string, values?: unknown[]) {
  const ctx = als.getStore();
  const target = ctx?.pool ?? pool();
  if (!ctx) await ready();
  const c = await connect(target);
  try {
    return await c.query<R>(text, values);
  } finally {
    c.release();
  }
}

/** Creates the tables and fills a brand-new database with the starting menu and tables. */
export async function ensureSchemaAndSeed(targetPool: pg.Pool, shopName?: string) {
  const schema = targetPool === g.__abcPool ? process.env.DATABASE_SCHEMA : undefined;
  const c = await connect(targetPool);
  try {
    // under the lock, so two servers starting at once don't both create tables / seed
    await c.query(`BEGIN; SELECT pg_advisory_xact_lock(${LOCK_ID})`);
    if (schema) await c.query(`CREATE SCHEMA IF NOT EXISTS ${ident(schema)}`);
    await c.query(SCHEMA_SQL);
    const seeded = await c.query(`SELECT 1 FROM app_settings WHERE key = 'seeded'`);
    if (!seeded.rowCount) {
      const now = Date.now();
      const s: State = {
        ...emptyState(),
        ...(shopName ? { settings: { ...emptyState().settings, receipt: { name: shopName } } } : {}),
        // only the built-in demo store gets the sample dishes; a registered restaurant starts
        // with an empty menu and builds its own in Counter → Menu
        menu: targetPool === g.__abcPool ? structuredClone(SEED_MENU).map((cat) => ({ ...cat, station: cat.station ?? stationOf(cat.id) })) : [],
        // the demo store gets five starter tables (1–4 seat 8, 5 seats 4; floor spots automatic);
        // a registered restaurant starts with none and adds its own in Counter → Tables & QR
        tableConfig: targetPool !== g.__abcPool ? [] : [8, 8, 8, 8, 4].map((seats, i) => ({ table: i + 1, seats, code: newCode(), codeAt: now, printedAt: null, scans: { day: "", count: 0 }, room: "main", x: null, z: null, turn: 0 as const })),
      };
      await write(c, diff(rowsOf(emptyState(), now), rowsOf(s, now)));
    }
    await upsert(c, "app_settings", ["key"], [
      { key: "seeded", value: "true" },
      { key: "schema_version", value: String(SCHEMA_VERSION) },
    ]);
    await c.query("COMMIT");
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

function ready() {
  g.__abcReady ??= ensureSchemaAndSeed(pool()).catch((e) => {
    g.__abcReady = undefined; // try again on the next request
    throw e;
  });
  return g.__abcReady;
}

function readyTenant(t: TenantRecord) {
  const map = (g.__abcTenantReady ??= new Map());
  let p = map.get(t.slug);
  if (!p) {
    p = ensureSchemaAndSeed(t.pool, t.name).catch((e) => {
      map.delete(t.slug);
      throw e;
    });
    map.set(t.slug, p);
  }
  return p;
}

const ident = (s: string) => {
  if (!/^[a-z_][a-z0-9_]{0,40}$/.test(s)) throw new Error("Bad schema name");
  return s;
};

const CODE_CHARS = "abcdefghjkmnpqrstuvwxyz23456789"; // no 0/o, 1/l/i look-alikes
export function newCode() {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
}

/* ------------------------------------------------------------------ */
/* The request's state                                                 */
/* ------------------------------------------------------------------ */

export interface Scope {
  /** also load today's closed sessions (counter + kitchen stats) */
  history?: boolean;
  /** also load the table games */
  games?: boolean;
  /** take the write lock (set automatically for POST/PUT/DELETE) */
  lock?: boolean;
}

const als = new AsyncLocalStorage<{ state: State; pool: pg.Pool; tenant?: TenantRecord }>();

/** The data for the current request. Only valid inside withStore(). */
export function state(): State {
  const ctx = als.getStore();
  if (!ctx) throw new Error("state() was used outside withStore()");
  return ctx.state;
}

export function currentTenant(): TenantRecord | undefined {
  return als.getStore()?.tenant;
}

async function resolveRequestTenant(): Promise<TenantRecord | undefined> {
  try {
    const h = await headers();
    const fromHeader = h.get("x-tenant-slug")?.trim().toLowerCase();
    const c = await cookies();
    const fromCookie = c.get("abc_tenant")?.value?.trim().toLowerCase();
    const slug = fromHeader || fromCookie;
    if (!slug) return undefined;
    return await resolveTenant(slug);
  } catch {
    return undefined;
  }
}

const emptyState = (): State => ({
  tables: {},
  history: [],
  takeaway: [],
  soldOut: [],
  tableConfig: [],
  settings: { baseUrl: null, receipt: null, rooms: null, stations: null, wifi: null, payments: null, kitchenLogin: null },
  menu: [],
  seen: {},
  games: null,
});

/** The restaurant's free trial is over: everything except sign-in and paying is closed. */
export class TrialEndedError extends Error {
  constructor() {
    super("This restaurant's free trial has ended — choose a plan to keep using it");
  }
}

/**
 * Runs `fn` with the restaurant's data loaded, then saves whatever it changed.
 * `explicit` picks the restaurant directly (sign-in, registration) instead of from the request,
 * and is allowed even when its trial has ended.
 */
export async function withStore<T>(scope: Scope, fn: () => T | Promise<T>, explicit?: TenantRecord): Promise<T> {
  await connection(); // request-time only: never baked into a prerendered page
  const tenant = explicit ?? (await resolveRequestTenant());
  if (tenant && !explicit && trialEnded(tenant)) throw new TrialEndedError();
  const targetPool = tenant ? tenant.pool : pool();
  if (tenant) await readyTenant(tenant);
  else await ready();

  const now = Date.now();
  const client = await connect(targetPool);
  let open = false;
  try {
    const load = loadSql(scope, now);
    const results = scope.lock
      ? await client.query(`BEGIN; SELECT pg_advisory_xact_lock(${LOCK_ID}); ${load}`)
      : await client.query(`BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; ${load} COMMIT;`);
    open = Boolean(scope.lock);
    const s = toState(results as unknown as pg.QueryResult[], scope, now);
    const before = rowsOf(s, now);

    const out = await als.run({ state: s, pool: targetPool, tenant }, fn);

    const failed = out instanceof Response && out.status >= 400;
    const changes = failed ? [] : diff(before, rowsOf(s, now));
    if (open) {
      await write(client, changes);
      await client.query("COMMIT");
      open = false;
    } else if (changes.length) {
      // a read that also records something (a guest phone checking in, a QR scan …)
      await client.query("BEGIN");
      open = true;
      await write(client, changes);
      await client.query("COMMIT");
      open = false;
    }
    return out;
  } catch (e) {
    if (open) await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/**
 * Wraps a route handler: loads the data first, saves changes after.
 * Writes (non-GET) always take the lock; pass lock: true for a GET that changes shared data.
 */
export function route<A extends [Request, ...unknown[]]>(scope: Scope, fn: (...args: A) => Response | Promise<Response>) {
  return async (...args: A) => {
    try {
      return await withStore({ ...scope, lock: scope.lock || !["GET", "HEAD"].includes(args[0].method) }, () => fn(...args));
    } catch (e) {
      if (e instanceof TrialEndedError) return Response.json({ error: e.message, trialEnded: true }, { status: 402 });
      throw e;
    }
  };
}

/* ------------------------------------------------------------------ */
/* Loading                                                             */
/* ------------------------------------------------------------------ */

const LOAD_NAMES = ["settings", "tables", "categories", "items", "sessions", "rounds", "orderItems", "requests", "seen", "players", "rooms", "wins"] as const;

function loadSql(scope: Scope, now: number) {
  // only whole numbers and a fixed-format date are put into this text — no user input
  const since = new Date(startOfDay(now)).toISOString();
  // today's takeaway orders are always loaded: the next token number depends on them
  const takeaway = `kind = 'takeaway' AND opened_at >= '${since}'::timestamptz`;
  const sessions = scope.history ? `closed_at IS NULL OR closed_at >= '${since}'::timestamptz OR (${takeaway})` : `closed_at IS NULL OR (${takeaway})`;
  const ids = `SELECT id FROM table_sessions WHERE ${sessions}`;
  return [
    `SELECT key, value FROM app_settings`,
    `SELECT * FROM restaurant_tables ORDER BY table_no`,
    `SELECT * FROM menu_categories ORDER BY position`,
    `SELECT * FROM menu_items ORDER BY category_id, position`,
    `SELECT * FROM table_sessions WHERE ${sessions} ORDER BY opened_at`,
    `SELECT * FROM order_rounds WHERE session_id IN (${ids}) ORDER BY session_id, position`,
    `SELECT i.* FROM order_items i JOIN order_rounds r ON r.id = i.round_id WHERE r.session_id IN (${ids}) ORDER BY i.round_id, i.position`,
    `SELECT * FROM table_requests WHERE session_id IN (${ids}) ORDER BY at`,
    `SELECT * FROM guest_seen`,
    scope.games ? `SELECT * FROM game_players` : `SELECT 1 WHERE false`,
    scope.games ? `SELECT * FROM game_rooms` : `SELECT 1 WHERE false`,
    scope.games ? `SELECT * FROM game_wins WHERE day = '${dayKey(now)}'` : `SELECT 1 WHERE false`,
  ].join(";\n") + ";";
}

/* eslint-disable @typescript-eslint/no-explicit-any -- raw database rows */
const ms = (d: Date | null | undefined) => (d ? d.getTime() : null);
const num = (v: string | number | null) => (v === null ? null : Number(v));

function toState(results: pg.QueryResult[], scope: Scope, now: number): State {
  // drop BEGIN / lock / COMMIT results; keep the SELECTs in LOAD_NAMES order
  const selects = results.filter((r) => r.command === "SELECT");
  const offset = scope.lock ? 1 : 0; // the pg_advisory_xact_lock SELECT
  const rows = Object.fromEntries(LOAD_NAMES.map((n, i) => [n, selects[offset + i].rows as any[]])) as Record<(typeof LOAD_NAMES)[number], any[]>;
  const s = emptyState();

  for (const r of rows.settings) {
    if (r.key === "base_url") s.settings.baseUrl = r.value ?? null;
    if (r.key === "receipt" && r.value && typeof r.value === "object") s.settings.receipt = r.value;
    if (r.key === "rooms" && Array.isArray(r.value) && r.value.length) s.settings.rooms = r.value;
    if (r.key === "stations" && Array.isArray(r.value) && r.value.length) s.settings.stations = r.value;
    if (r.key === "wifi" && r.value && typeof r.value === "object") s.settings.wifi = r.value;
    if (r.key === "payments" && r.value && typeof r.value === "object") s.settings.payments = r.value;
    if (r.key === "kitchen_login" && r.value && typeof r.value === "object") s.settings.kitchenLogin = r.value;
    if (r.key === "tour_seen" && typeof r.value === "number") s.settings.tourSeenAt = r.value;
  }

  s.tableConfig = rows.tables.map((r) => ({
    table: r.table_no,
    seats: r.seats,
    code: r.code,
    codeAt: ms(r.code_at)!,
    printedAt: ms(r.printed_at),
    scans: { day: r.scans_day, count: r.scans_count },
    room: r.room,
    x: r.pos_x ?? null,
    z: r.pos_z ?? null,
    turn: r.turn === 90 ? 90 : 0,
  }));

  const cats = new Map<string, StoredCategory>();
  for (const r of rows.categories) {
    cats.set(r.id, { id: r.id, name: r.name, tint: r.tint, station: r.station, ...(r.deleted ? { deleted: true } : {}), items: [] });
  }
  for (const r of [...rows.items].sort((a, b) => a.position - b.position)) {
    cats.get(r.category_id)?.items.push({
      id: r.id,
      prep: r.prep_min,
      name: r.name,
      note: r.note,
      price: r.price,
      isVeg: r.is_veg,
      spice: r.spice,
      rating: num(r.rating),
      image: r.image,
      bestseller: r.bestseller,
      hidden: r.hidden,
      ...(r.deleted ? { deleted: true } : {}),
    });
    if (r.sold_out) s.soldOut.push(r.id);
  }
  s.menu = [...cats.values()];

  const sessions = new Map<string, StoredTable & { table: number; closedAt: number | null; cleanedAt: number | null; token: number | null; phone: string | null }>();
  for (const r of rows.sessions) {
    sessions.set(r.id, {
      table: r.table_no,
      token: r.kind === "takeaway" ? r.token : null,
      phone: r.customer_phone ?? null,
      sessionId: r.id,
      openedAt: ms(r.opened_at)!,
      rounds: [],
      billRequestedAt: ms(r.bill_requested_at),
      paidAt: ms(r.paid_at),
      payment: r.pay_method
        ? {
            method: r.pay_method,
            amount: Number(r.pay_amount),
            mode: r.pay_mode === "counter" ? "counter" : "test",
            ...(Array.isArray(r.pay_splits) && r.pay_splits.length ? { splits: r.pay_splits } : {}),
          }
        : null,
      discount: r.discount ?? null,
      rating: r.rating_stars ? { stars: r.rating_stars, comment: r.rating_comment ?? "" } : null,
      requests: [],
      closedAt: ms(r.closed_at),
      cleanedAt: ms(r.cleaned_at),
    });
  }
  const rounds = new Map<string, StoredTable["rounds"][number]>();
  for (const r of rows.rounds) {
    const round = {
      id: r.id,
      placedAt: ms(r.placed_at)!,
      ...(r.by_name ? { by: r.by_name } : {}),
      ...(r.note ? { note: r.note } : {}),
      acceptedAt: ms(r.accepted_at),
      readyAt: ms(r.ready_at),
      pickedAt: ms(r.picked_at),
      items: [],
    };
    rounds.set(r.id, round);
    sessions.get(r.session_id)?.rounds.push(round);
  }
  for (const r of rows.orderItems) {
    rounds.get(r.round_id)?.items.push({
      id: r.id, menuId: r.menu_id, qty: r.qty, price: r.price, prep: r.prep_min,
      startedAt: ms(r.started_at), doneAt: ms(r.done_at), pickedAt: ms(r.picked_at),
    });
  }
  // orders from before each dish had its own times: the whole round started / was picked up together
  for (const r of rounds.values()) {
    if (r.acceptedAt && r.items.every((i) => !i.startedAt)) for (const i of r.items) i.startedAt = r.acceptedAt;
    if (r.pickedAt && r.items.every((i) => !i.pickedAt)) for (const i of r.items) i.pickedAt = r.pickedAt;
  }
  for (const r of rows.requests) sessions.get(r.session_id)?.requests.push({ id: r.id, kind: r.kind, at: ms(r.at)!, doneAt: ms(r.done_at) });

  for (const x of sessions.values()) {
    const { table, closedAt, cleanedAt, token, phone, ...t } = x;
    if (token !== null) s.takeaway.push({ ...t, token, phone, closedAt } satisfies StoredTakeaway);
    else if (closedAt === null) s.tables[table] = t;
    else s.history.push({ ...t, table, closedAt, ...(cleanedAt ? { cleanedAt } : {}) } as HistoryEntry);
  }

  for (const r of rows.seen) s.seen[r.table_no] = ms(r.seen_at)!;

  if (scope.games) {
    const players = new Map<string, Player>(rows.players.map((r) => [r.id, { id: r.id, name: r.name, table: r.table_no, lastSeen: ms(r.last_seen)! }]));
    const rooms = new Map<string, Room>();
    for (const r of rows.rooms) {
      const room = r.room as Room;
      // share the player objects, as the game code expects
      room.players = room.players.map((p) => players.get(p.id) ?? { ...p, lastSeen: 0 });
      rooms.set(r.id, room);
    }
    const games: GamesState = { players, rooms, wins: new Map(rows.wins.map((r) => [r.table_no, r.wins])), day: dayKey(now) };
    s.games = games;
  }
  return s;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/* ------------------------------------------------------------------ */
/* Saving                                                              */
/* ------------------------------------------------------------------ */

type Row = Record<string, unknown>;
type Rows = Map<string, Row>;
interface TableRows {
  table: string;
  key: string[];
  rows: Rows;
  /** rows that disappear are deleted (otherwise they're left alone) */
  deletable?: boolean;
}

const date = (v: number | null | undefined) => (v === null || v === undefined ? null : new Date(v));

/** Everything in the state as database rows, table by table, in foreign-key order. */
function rowsOf(s: State, now: number): TableRows[] {
  const map = <T>(list: T[], key: (x: T) => string, row: (x: T) => Row): Rows => new Map(list.map((x) => [key(x), row(x)]));

  const settings = new Map<string, Row>([["base_url", { key: "base_url", value: JSON.stringify(s.settings.baseUrl) }]]);
  if (s.settings.receipt) settings.set("receipt", { key: "receipt", value: JSON.stringify(s.settings.receipt) });
  if (s.settings.rooms) settings.set("rooms", { key: "rooms", value: JSON.stringify(s.settings.rooms) });
  if (s.settings.stations) settings.set("stations", { key: "stations", value: JSON.stringify(s.settings.stations) });
  if (s.settings.wifi) settings.set("wifi", { key: "wifi", value: JSON.stringify(s.settings.wifi) });
  if (s.settings.payments) settings.set("payments", { key: "payments", value: JSON.stringify(s.settings.payments) });
  if (s.settings.kitchenLogin) settings.set("kitchen_login", { key: "kitchen_login", value: JSON.stringify(s.settings.kitchenLogin) });
  if (s.settings.tourSeenAt) settings.set("tour_seen", { key: "tour_seen", value: JSON.stringify(s.settings.tourSeenAt) });
  const tables = map(s.tableConfig, (c) => String(c.table), (c) => ({
    table_no: c.table,
    seats: c.seats,
    code: c.code,
    code_at: date(c.codeAt),
    printed_at: date(c.printedAt),
    scans_day: c.scans.day,
    scans_count: c.scans.count,
    room: c.room,
    pos_x: c.x,
    pos_z: c.z,
    turn: c.turn,
  }));

  const soldOut = new Set(s.soldOut);
  const categories = new Map<string, Row>();
  const items = new Map<string, Row>();
  s.menu.forEach((c, ci) => {
    categories.set(c.id, { id: c.id, name: c.name, tint: c.tint, station: c.station ?? stationOf(c.id), position: ci, deleted: Boolean(c.deleted) });
    c.items.forEach((i, ii) =>
      items.set(i.id, {
        id: i.id,
        category_id: c.id,
        position: ii,
        name: i.name,
        note: i.note,
        price: i.price,
        prep_min: i.prep,
        is_veg: i.isVeg,
        spice: i.spice,
        rating: i.rating ?? null,
        image: i.image,
        bestseller: Boolean(i.bestseller),
        hidden: Boolean(i.hidden),
        sold_out: soldOut.has(i.id),
        deleted: Boolean(i.deleted),
      }),
    );
  });

  const sessions = new Map<string, Row>();
  const rounds = new Map<string, Row>();
  const orderItems = new Map<string, Row>();
  const requests = new Map<string, Row>();
  const addSession = (t: StoredTable, table: number | null, closedAt: number | null, cleanedAt: number | null, takeaway?: StoredTakeaway) => {
    sessions.set(t.sessionId, {
      id: t.sessionId,
      table_no: table,
      kind: takeaway ? "takeaway" : "table",
      token: takeaway?.token ?? null,
      customer_phone: takeaway?.phone ?? null,
      opened_at: date(t.openedAt),
      bill_requested_at: date(t.billRequestedAt),
      paid_at: date(t.paidAt),
      pay_method: t.payment?.method ?? null,
      pay_amount: t.payment ? t.payment.amount.toFixed(2) : null,
      pay_mode: t.payment?.mode ?? null,
      pay_splits: t.payment?.splits?.length ? JSON.stringify(t.payment.splits) : null,
      discount: t.discount ? JSON.stringify(t.discount) : null,
      rating_stars: t.rating?.stars ?? null,
      rating_comment: t.rating ? t.rating.comment : null,
      closed_at: date(closedAt),
      cleaned_at: date(cleanedAt),
    });
    t.rounds.forEach((r, ri) => {
      rounds.set(r.id, {
        id: r.id,
        session_id: t.sessionId,
        position: ri,
        placed_at: date(r.placedAt),
        by_name: r.by ?? null,
        note: r.note ?? null,
        accepted_at: date(r.acceptedAt),
        ready_at: date(r.readyAt),
        picked_at: date(r.pickedAt),
      });
      r.items.forEach((it, ii) =>
        orderItems.set(it.id, {
          id: it.id, round_id: r.id, position: ii, menu_id: it.menuId, qty: it.qty, price: it.price, prep_min: it.prep,
          started_at: date(it.startedAt), done_at: date(it.doneAt), picked_at: date(it.pickedAt),
        }),
      );
    });
    for (const q of t.requests) requests.set(q.id, { id: q.id, session_id: t.sessionId, kind: q.kind, at: date(q.at), done_at: date(q.doneAt) });
  };
  for (const h of s.history) addSession(h, h.table, h.closedAt ?? now, h.cleanedAt ?? null);
  for (const o of s.takeaway) addSession(o, null, o.closedAt, null, o);
  for (const [n, t] of Object.entries(s.tables)) {
    // an untouched table (nothing ordered or asked, no guest pass) isn't worth a row
    if (!t.rounds.length && !t.requests.length && !t.paidAt && !t.billRequestedAt && !t.passIssued) continue;
    addSession(t, Number(n), null, null);
  }

  const seen = map(Object.entries(s.seen), ([n]) => n, ([n, at]) => ({ table_no: Number(n), seen_at: date(at) }));

  const out: TableRows[] = [
    { table: "app_settings", key: ["key"], rows: settings },
    { table: "restaurant_tables", key: ["table_no"], rows: tables, deletable: true },
    { table: "menu_categories", key: ["id"], rows: categories },
    { table: "menu_items", key: ["id"], rows: items },
    { table: "table_sessions", key: ["id"], rows: sessions },
    // cancelled orders and removed dishes are deleted (only rows loaded for this request can go)
    { table: "order_rounds", key: ["id"], rows: rounds, deletable: true },
    { table: "order_items", key: ["id"], rows: orderItems, deletable: true },
    { table: "table_requests", key: ["id"], rows: requests },
    { table: "guest_seen", key: ["table_no"], rows: seen, deletable: true },
  ];
  if (s.games) {
    const gm = s.games;
    out.push(
      {
        table: "game_players",
        key: ["id"],
        deletable: true,
        rows: map([...gm.players.values()], (p) => p.id, (p) => ({ id: p.id, name: p.name, table_no: p.table, last_seen: date(p.lastSeen) })),
      },
      {
        table: "game_rooms",
        key: ["id"],
        deletable: true,
        rows: map([...gm.rooms.values()], (r) => r.id, (r) => ({
          id: r.id,
          kind: r.kind,
          status: r.status,
          // players are stored without lastSeen (that lives in game_players) so polling doesn't rewrite rooms
          room: JSON.stringify({ ...r, players: r.players.map(({ id, name, table }) => ({ id, name, table })) }),
          updated_at: date(r.updatedAt),
        })),
      },
      {
        table: "game_wins",
        key: ["day", "table_no"],
        rows: map([...gm.wins.entries()], ([t]) => `${gm.day}|${t}`, ([t, w]) => ({ day: gm.day, table_no: t, wins: w })),
      },
    );
  }
  return out;
}

interface Change {
  table: string;
  key: string[];
  updates: Row[];
  inserts: Row[];
  deletes: Row[];
}

const same = (a: Row, b: Row) => JSON.stringify(a) === JSON.stringify(b);

function diff(before: TableRows[], after: TableRows[]): Change[] {
  const out: Change[] = [];
  for (const a of after) {
    const b = before.find((x) => x.table === a.table)?.rows ?? new Map<string, Row>();
    const updates: Row[] = [];
    const inserts: Row[] = [];
    for (const [k, row] of a.rows) {
      const old = b.get(k);
      if (!old) inserts.push(row);
      else if (!same(old, row)) updates.push(row);
    }
    const deletes = a.deletable ? [...b].filter(([k]) => !a.rows.has(k)).map(([, row]) => row) : [];
    if (updates.length || inserts.length || deletes.length) out.push({ table: a.table, key: a.key, updates, inserts, deletes });
  }
  return out;
}

async function write(c: pg.PoolClient, changes: Change[]) {
  // children are deleted before parents; parents are written before children
  for (const ch of [...changes].reverse()) {
    if (!ch.deletes.length) continue;
    const where = ch.deletes.map((_, i) => `(${ch.key.map((k, j) => `${k} = $${i * ch.key.length + j + 1}`).join(" AND ")})`).join(" OR ");
    await c.query(`DELETE FROM ${ch.table} WHERE ${where}`, ch.deletes.flatMap((r) => ch.key.map((k) => r[k])));
  }
  for (const ch of changes) {
    // update existing rows first (e.g. close a table's old session) before adding new ones
    await upsert(c, ch.table, ch.key, ch.updates);
    await upsert(c, ch.table, ch.key, ch.inserts);
  }
}

async function upsert(c: pg.PoolClient, table: string, key: string[], rows: Row[]) {
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200);
    const cols = Object.keys(chunk[0]);
    const values: unknown[] = [];
    const tuples = chunk.map((r) => `(${cols.map((col) => (values.push(r[col]), `$${values.length}`)).join(", ")})`);
    const set = cols.filter((col) => !key.includes(col)).map((col) => `${col} = EXCLUDED.${col}`);
    await c.query(
      `INSERT INTO ${table} (${cols.join(", ")}) VALUES ${tuples.join(", ")} ON CONFLICT (${key.join(", ")}) ${set.length ? `DO UPDATE SET ${set.join(", ")}` : "DO NOTHING"}`,
      values,
    );
  }
}

export const uuid = () => randomUUID();
export type { TableConfig };
