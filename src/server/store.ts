// Tables, orders, the kitchen, bills and the counter. Server-only.
//
// Storage: Postgres (see db.ts). Route handlers run inside withStore(), which loads the data,
// lets these plain functions read and change it through state(), and saves what changed.
//
// Order flow (driven by the kitchen screen). An order is split by kitchen section (chaat counter,
// main kitchen, dessert counter …); each section's part moves on its own:
//   placed ──Start cooking──▶ cooking ──tick each dish / Mark all ready──▶ ready ──Picked up──▶ served
// A "no cooking" section's dishes are ready as soon as they're ordered.

import { randomUUID } from "node:crypto";
import type { ItemStatus } from "@/lib/order";
import type { BillDiscount, CounterOrder, CounterRound, CounterTable, CounterView, FloorStatus, KitchenTicket, KitchenView, LiveRound, PayMethod, PaymentSplit, ReportsView, TableView, TakeawayOrder, TakeawayView } from "@/lib/api-types";
import { DEFAULT_ROOMS, autoPlace, type FloorRoom } from "@/lib/layout";
import { billOf, formatINR } from "@/lib/order";
import { cleanLogo, resolveReceiptSettings, type ShopReceiptSettings } from "@/lib/restaurant";
import { startOfDay, startOfHour } from "./clock";
import { newCode, state } from "./db";
import { findDish, guestMenu, isOrderable, menuDishes, stationFor, stations } from "./menu";
import type { Station } from "@/lib/stations";
import { checkMethod, paymentSettings } from "./shop";
import type { StoredItem, StoredRound, StoredTable, StoredTakeaway, TableConfig } from "./types";

export { newCode, state };
export type { TableConfig };

const MIN = 60_000;
/** Until the kitchen starts an order, customers see this much waiting time added to the dish's prep time. */
const EXPECTED_ACCEPT_MS = 1 * MIN;
/** Rough time from "ready" to "on the table", used only for the customer's estimate. */
const EXPECTED_SERVE_MS = 1 * MIN;
/** Delay after "Picked up" before the customer tracking page shows "Served". */
const SERVE_DELAY_MS = 10_000;

export function newTableConfig(table: number, seats: number): TableConfig {
  return { table, seats, code: newCode(), codeAt: Date.now(), printedAt: null, scans: { day: "", count: 0 }, room: DEFAULT_ROOMS[0].id, x: null, z: null, turn: 0 };
}

export const tableConfigs = () => [...state().tableConfig].sort((a, b) => a.table - b.table);

/** The rooms of the floor plan (a new restaurant has one: "Main dining"). */
export const floorRooms = (): FloorRoom[] => state().settings.rooms ?? DEFAULT_ROOMS;

/** Every table with its spot on the floor plan; tables that were never placed get a free spot. */
export function placedTables() {
  const rooms = floorRooms();
  const ids = new Set(rooms.map((r) => r.id));
  return autoPlace(tableConfigs().map((c) => ({ ...c, room: ids.has(c.room) ? c.room : rooms[0].id })));
}

/** Changes are written to the database when the request finishes (see withStore in db.ts). */
export function save() {}

/* ------------------------------------------------------------------ */
/* Tables (customer side)                                              */
/* ------------------------------------------------------------------ */

function freshTable(): StoredTable {
  return {
    sessionId: randomUUID(), openedAt: Date.now(), rounds: [],
    billRequestedAt: null, paidAt: null, payment: null, discount: null, rating: null, requests: [],
  };
}

/** A customer phone has this table's page open. */
export function touchTable(table: number) {
  state().seen[table] = Date.now();
}

/** Guest left the page: clear "seated" immediately if they haven't placed an order yet. */
export function leaveTable(table: number) {
  const s = state();
  const t = s.tables[table];
  if (t && (t.rounds.length > 0 || t.requests.length > 0 || t.billRequestedAt)) return;
  if (s.seen[table] !== undefined) {
    delete s.seen[table];
    save();
  }
}

export function getTable(table: number): StoredTable {
  const s = state();
  return (s.tables[table] ??= freshTable());
}

/** After payment the next order starts a new session (the old one goes to history). */
function openTableForOrder(table: number): StoredTable {
  const s = state();
  const t = getTable(table);
  if (t.paidAt) {
    s.history.push({ ...t, table });
    s.tables[table] = freshTable();
  }
  return s.tables[table];
}

function itemStatus(it: StoredItem, now: number): ItemStatus {
  if (it.pickedAt && now - it.pickedAt >= SERVE_DELAY_MS) return "served";
  if (it.doneAt) return "ready";
  if (it.startedAt) return "cooking";
  return "queued";
}

export function viewTable(table: number, now = Date.now()): TableView {
  const t = getTable(table);
  const rounds: LiveRound[] = t.rounds.map((r) => {
    return {
      id: r.id,
      code: r.id.slice(0, 4).toUpperCase(),
      placedAt: r.placedAt,
      by: r.by,
      ...(r.note ? { note: r.note } : {}),
      items: r.items.flatMap((it) => {
        const m = findDish(it.menuId);
        if (!m) return [];
        // real times where its kitchen section has acted, estimates where it hasn't yet
        const cookAt = it.startedAt ?? r.placedAt + EXPECTED_ACCEPT_MS;
        const readyAt = it.doneAt ?? cookAt + it.prep * MIN;
        const servedAt = it.pickedAt ? it.pickedAt + SERVE_DELAY_MS : readyAt + EXPECTED_SERVE_MS;
        return [{
          id: it.id, menuId: it.menuId, roundId: r.id, name: m.name, note: m.note, image: m.image, tint: m.tint,
          qty: it.qty, price: it.price, isVeg: m.isVeg, spice: m.spice,
          status: itemStatus(it, now), cookAt, readyAt, servedAt,
        }];
      }),
    };
  });
  const waiterCalls = t.requests.filter((r) => r.kind === "waiter");
  const customerName = t.rounds.find((r) => r.by?.trim())?.by?.trim() || "Dine In Guest";
  const shop = resolveReceiptSettings(state().settings.receipt);
  const allLines = rounds.flatMap((r) => r.items);
  const b = billOf(allLines, shop.serviceChargePct, t.discount, { cgstPct: shop.cgstPct, sgstPct: shop.sgstPct });
  const discount: BillDiscount | null = t.discount && b.discountAmount > 0 ? { ...t.discount, amount: b.discountAmount } : null;
  return {
    now, table, sessionId: t.sessionId, rounds,
    billRequestedAt: t.billRequestedAt, paidAt: t.paidAt, payment: t.payment, rating: t.rating,
    lastWaiterCallAt: waiterCalls.at(-1)?.at ?? null,
    shop,
    customerName,
    discount,
    payments: paymentSettings(),
    payClaim: payClaimOf(t),
  };
}

/** Real payments: the guest's latest "I'm paying by …" that the counter hasn't settled yet. */
function payClaimOf(t: StoredTable) {
  const r = t.paidAt ? undefined : t.requests.findLast((q) => q.kind.startsWith("pay-") && !q.doneAt);
  if (!r) return null;
  const raw = r.kind.slice(4);
  const method = (raw.includes("+") ? raw.split("+")[0] : raw) as PayMethod;
  return { method, at: r.at };
}

/**
 * Real payments (not test mode): the guest says how they're paying — UPI already sent to the shop's
 * UPI ID, or card / cash to the waiter. Nothing is marked paid: the counter checks and collects.
 */
export function claimPayment(table: number, method: PayMethod, splits?: PaymentSplit[]) {
  const t = getTable(table);
  if (t.rounds.length === 0) throw new Error("Nothing to pay yet");
  if (t.paidAt) return;
  let kind = `pay-${method}`;
  if (splits?.length) {
    const valid = validateSplits(totalOf(table), splits);
    kind = `pay-${valid.map((s) => s.method).join("+")}`;
  } else {
    checkMethod(method);
  }
  const now = Date.now();
  for (const q of t.requests) if (q.kind.startsWith("pay-") && !q.doneAt) q.doneAt = now;
  t.requests.push({ id: randomUUID(), kind, at: now });
  t.billRequestedAt ??= now;
  save();
}

/* ------------------------------------------------------------------ */
/* Kitchen sections: each one's part of a round moves on its own      */
/* ------------------------------------------------------------------ */

/** The kitchen section that makes a dish. */
function sectionOf(menuId: string): Station {
  const m = findDish(menuId);
  return m ? stationFor(m.categoryId) : stations()[0];
}

/** A new dish line. A "no cooking" section's dish is ready the moment it's ordered. */
function newItem(menuId: string, qty: number, price: number, prep: number, at: number): StoredItem {
  const cook = sectionOf(menuId).cook;
  return { id: randomUUID(), menuId, qty, price, prep, startedAt: cook ? null : at, doneAt: cook ? null : at, pickedAt: null };
}

/** A round split by kitchen section, in the sections' order. */
function partsOf(r: StoredRound): { station: Station; items: StoredItem[] }[] {
  const by = new Map<string, { station: Station; items: StoredItem[] }>();
  for (const it of r.items) {
    const station = sectionOf(it.menuId);
    const part = by.get(station.id) ?? { station, items: [] };
    part.items.push(it);
    by.set(station.id, part);
  }
  const order = stations().map((s) => s.id);
  return [...by.values()].sort((a, b) => order.indexOf(a.station.id) - order.indexOf(b.station.id));
}

/** Where one section's part of an order is. */
function partStatus(items: StoredItem[]): "new" | "cooking" | "ready" | "picked" {
  if (items.every((i) => i.pickedAt)) return "picked";
  if (items.every((i) => i.doneAt)) return "ready";
  if (items.some((i) => i.startedAt)) return "cooking";
  return "new";
}

/** Keeps the round's own times in step with its dishes (the counter, reports and stats read them). */
function syncRound(r: StoredRound) {
  const started = r.items.flatMap((i) => (i.startedAt ? [i.startedAt] : []));
  r.acceptedAt = started.length ? Math.min(...started) : null;
  r.readyAt = r.items.length && r.items.every((i) => i.doneAt) ? Math.max(...r.items.map((i) => i.doneAt!)) : null;
  r.pickedAt = r.items.length && r.items.every((i) => i.pickedAt) ? Math.max(...r.items.map((i) => i.pickedAt!)) : null;
}

/** The dishes of a cart, checked against the live menu (prices come from the menu, not the phone). */
function cartItems(lines: Record<string, number>, at: number): StoredItem[] {
  const soldOut = new Set(state().soldOut);
  const items: StoredItem[] = [];
  for (const [menuId, raw] of Object.entries(lines ?? {})) {
    const m = findDish(menuId);
    const qty = Math.floor(Number(raw));
    if (!m || !Number.isFinite(qty) || qty < 1 || qty > 50) continue;
    if (!isOrderable(menuId)) throw new Error(`Sorry — ${m.name} is no longer on the menu. Remove it from your cart.`);
    if (soldOut.has(menuId)) throw new Error(`Sorry — ${m.name} just sold out. Remove it from your cart.`);
    items.push(newItem(menuId, qty, m.price, m.prep, at));
  }
  if (items.length === 0) throw new Error("Your cart is empty");
  return items;
}

export function placeOrder(table: number, lines: Record<string, number>, by?: string, note?: string) {
  const now = Date.now();
  const items = cartItems(lines, now);
  const t = openTableForOrder(table);
  if (t.billRequestedAt) t.billRequestedAt = null; // ordering more re-opens the bill
  for (const q of t.requests) if (q.kind.startsWith("pay-") && !q.doneAt) q.doneAt = now;
  const r: StoredRound = {
    id: randomUUID(), placedAt: now, by: by?.slice(0, 30), note: note?.trim().slice(0, 200) || undefined,
    acceptedAt: null, readyAt: null, pickedAt: null, items,
  };
  syncRound(r);
  t.rounds.push(r);
  save();
}

export function addRequest(table: number, kind: string) {
  getTable(table).requests.push({ id: randomUUID(), kind: kind.slice(0, 30), at: Date.now() });
  save();
}

export function requestBill(table: number) {
  const t = getTable(table);
  if (t.rounds.length === 0) throw new Error("Nothing to bill yet");
  // the guest asks for the bill after eating: every dish has to have reached the table
  if (!t.billRequestedAt && t.rounds.some((r) => r.items.some((it) => !it.pickedAt))) throw new Error("You can ask for the bill once your food is served");
  t.billRequestedAt ??= Date.now();
  save();
}

export function totalOf(table: number) {
  const t = getTable(table);
  const shop = resolveReceiptSettings(state().settings.receipt);
  const allItems = t.rounds.flatMap((r) => r.items);
  return billOf(allItems, shop.serviceChargePct, t.discount, { cgstPct: shop.cgstPct, sgstPct: shop.sgstPct }).total;
}

function validateSplits(total: number, splits: PaymentSplit[]): PaymentSplit[] {
  if (splits.length < 2) throw new Error("Choose two payment methods to split");
  const seen = new Set<PayMethod>();
  const normalized: PaymentSplit[] = [];
  let sum = 0;
  for (const s of splits) {
    checkMethod(s.method);
    if (seen.has(s.method)) throw new Error("Choose two different payment methods");
    seen.add(s.method);
    const amount = Math.round(Number(s.amount) * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0) throw new Error("Each split amount must be greater than zero");
    normalized.push({ method: s.method, amount });
    sum += amount;
  }
  if (Math.abs(sum - total) > 0.01) throw new Error("Split amounts must add up to the bill total");
  return normalized;
}

/**
 * Marks the bill paid. Test mode: a demo payment, no money moves. Real payments: the counter confirms
 * money it has received (to the shop's UPI ID, its card machine or cash) — no gateway yet.
 */
export function pay(table: number, method: PayMethod, splits?: PaymentSplit[]) {
  const t = getTable(table);
  if (t.rounds.length === 0) throw new Error("Nothing to pay");
  if (t.paidAt) return;
  const total = totalOf(table);
  const mode = paymentSettings().live ? "counter" : "test";
  if (splits?.length) {
    const valid = validateSplits(total, splits);
    t.payment = { method: valid[0].method, amount: total, mode, splits: valid };
  } else {
    checkMethod(method);
    t.payment = { method, amount: total, mode };
  }
  const now = Date.now();
  t.billRequestedAt ??= now;
  t.paidAt = now;
  for (const q of t.requests) if (q.kind.startsWith("pay-") && !q.doneAt) q.doneAt = now; // the guest's "I'm paying by …" is settled
  save();
}

export function rate(table: number, stars: number, comment: string) {
  const t = getTable(table);
  t.rating = { stars: Math.min(5, Math.max(1, Math.round(stars))), comment: comment.slice(0, 500) };
  save();
}

/* ------------------------------------------------------------------ */
/* Menu availability                                                   */
/* ------------------------------------------------------------------ */

export const soldOutList = () => [...state().soldOut];

export function setAvailable(menuId: string, available: boolean) {
  if (!menuDishes().some((d) => d.id === menuId)) throw new Error("Unknown dish");
  const s = state();
  s.soldOut = available ? s.soldOut.filter((id) => id !== menuId) : [...new Set([...s.soldOut, menuId])];
  save();
}

/* ------------------------------------------------------------------ */
/* Kitchen                                                             */
/* ------------------------------------------------------------------ */

/** The order round, the session it belongs to (a table's or a takeaway order) and its position. */
function findRound(roundId: string): { t: StoredTable; r: StoredRound; index: number; takeaway?: StoredTakeaway } {
  for (const t of Object.values(state().tables)) {
    const index = t.rounds.findIndex((x) => x.id === roundId);
    if (index >= 0) return { t, r: t.rounds[index], index };
  }
  for (const o of state().takeaway) {
    const index = o.rounds.findIndex((x) => x.id === roundId);
    if (index >= 0) return { t: o, r: o.rounds[index], index, takeaway: o };
  }
  throw new Error("That order is gone");
}

/**
 * A kitchen action on one section's part of an order (`station`), or on the whole order when no
 * section is given (the counter's "Picked up", the takeaway "Handed over").
 */
export function kitchenAction(action: string, roundId: string, itemId?: string, station?: string) {
  const { t, r, index, takeaway } = findRound(roundId);
  const now = Date.now();
  const mine = station ? r.items.filter((i) => sectionOf(i.menuId).id === station) : r.items;
  if (!mine.length) throw new Error("That order is gone");
  switch (action) {
    case "start":
      for (const i of mine) i.startedAt ??= now;
      break;
    case "toggle-item": {
      const it = mine.find((i) => i.id === itemId);
      if (!it) throw new Error("Unknown dish");
      for (const i of mine) i.startedAt ??= now;
      it.doneAt = it.doneAt ? null : now;
      break;
    }
    case "all-ready":
      // only this section's dishes — another section's dishes stay as they are
      for (const i of mine) {
        i.startedAt ??= now;
        i.doneAt ??= now;
      }
      break;
    case "picked": {
      // a section's part goes out only when all of it is ready
      const parts = station ? [mine] : partsOf(r).map((p) => p.items);
      const ready = parts.filter((p) => partStatus(p) === "ready");
      if (!ready.length) throw new Error("Mark the order ready first");
      for (const p of ready) for (const i of p) i.pickedAt ??= now;
      break;
    }
    case "back-to-cooking":
      for (const i of mine) {
        i.startedAt ??= now;
        i.doneAt = null;
        i.pickedAt = null;
      }
      break;
    case "cancel": {
      if (takeaway) throw new Error("A takeaway order is already paid — it can't be cancelled here");
      if (t.paidAt) throw new Error("Table already paid");
      if (mine.some((i) => i.pickedAt)) throw new Error("Already served");
      r.items = r.items.filter((i) => !mine.includes(i));
      if (!r.items.length) t.rounds.splice(index, 1);
      break;
    }
    default:
      throw new Error("Unknown action");
  }
  syncRound(r);
  // a takeaway order is done once the customer has all of it
  if (takeaway) takeaway.closedAt = takeaway.rounds.every((x) => x.pickedAt) ? (takeaway.closedAt ?? now) : null;
  save();
}

const startOfToday = () => startOfDay();

export function viewKitchen(now = Date.now()): KitchenView {
  const tickets: KitchenTicket[] = [];
  let servedToday = 0;
  const cookTimes: number[] = [];
  const today = startOfToday();
  const allRounds: { table: number; r: StoredRound; i: number; past: boolean; takeaway: number | null }[] = [
    // a paid table has nothing left to cook, so its unpicked rounds don't show as tickets
    ...Object.entries(state().tables).flatMap(([table, t]) => t.rounds.map((r, i) => ({ table: Number(table), r, i, past: Boolean(t.paidAt), takeaway: null }))),
    ...state().history.flatMap((h) => h.rounds.map((r, i) => ({ table: h.table, r, i, past: true, takeaway: null }))),
    // takeaway is paid first, so it stays a ticket until it's handed over
    ...state().takeaway.flatMap((o) => o.rounds.map((r, i) => ({ table: 0, r, i, past: o.closedAt !== null, takeaway: o.token }))),
  ];

  for (const { table, r, i, past, takeaway } of allRounds) {
    if (r.pickedAt) {
      if (r.pickedAt >= today) servedToday += 1;
      if (r.pickedAt >= today && r.acceptedAt && r.readyAt) cookTimes.push(r.readyAt - r.acceptedAt);
      continue;
    }
    if (r.readyAt && r.readyAt >= today && r.acceptedAt) cookTimes.push(r.readyAt - r.acceptedAt);
    if (past) continue;
    // one ticket per kitchen section: the chaat counter sees only its part of the order
    for (const { station, items } of partsOf(r)) {
      const status = partStatus(items);
      if (status === "picked") continue;
      const started = items.flatMap((it) => (it.startedAt ? [it.startedAt] : []));
      tickets.push({
        id: `${r.id}:${station.id}`,
        roundId: r.id,
        station: station.id,
        stationName: station.name,
        cook: station.cook,
        table,
        takeaway,
        code: r.id.slice(0, 4).toUpperCase(),
        round: i + 1,
        placedAt: r.placedAt,
        acceptedAt: started.length ? Math.min(...started) : null,
        readyAt: status === "ready" ? Math.max(...items.map((it) => it.doneAt!)) : null,
        note: r.note ?? null,
        by: r.by ?? null,
        targetMs: Math.max(...items.map((it) => it.prep)) * MIN,
        status,
        items: items.flatMap((it) => {
          const m = findDish(it.menuId);
          return m ? [{ id: it.id, menuId: it.menuId, name: m.name, qty: it.qty, isVeg: m.isVeg, station: station.id, doneAt: it.doneAt ?? null }] : [];
        }),
      });
    }
  }
  tickets.sort((a, b) => a.placedAt - b.placedAt);

  return {
    now,
    tickets,
    servedToday,
    avgCookMs: cookTimes.length ? cookTimes.reduce((a, b) => a + b, 0) / cookTimes.length : null,
    soldOut: soldOutList(),
    menu: menuDishes().map((m) => ({ id: m.id, name: m.name, station: stationFor(m.categoryId).id })),
    stations: stations(),
  };
}

/* ------------------------------------------------------------------ */
/* Counter (cashier)                                                   */
/* ------------------------------------------------------------------ */

const SEEN_MS = 45_000;

function roundStatus(r: StoredRound): CounterOrder["status"] {
  if (r.pickedAt) return "served";
  if (r.readyAt) return "ready";
  if (r.items.some((i) => i.startedAt && !i.doneAt)) return "cooking";
  return "new";
}

/** A dish's own status (its kitchen section moves on its own). */
const dishStatus = (it: StoredItem): CounterOrder["status"] => (it.pickedAt ? "served" : it.doneAt ? "ready" : it.startedAt ? "cooking" : "new");

/** The sections' parts of a table's orders that are ready on the pass, waiting for the waiter. */
function readyParts(rounds: StoredRound[]) {
  return rounds.flatMap((r) =>
    partsOf(r)
      .filter((p) => partStatus(p.items) === "ready")
      .map((p) => ({ roundId: r.id, station: p.station.name, since: Math.max(...p.items.map((i) => i.doneAt!)), dishes: p.items.map((i) => `${findDish(i.menuId)?.name ?? "Dish"} ×${i.qty}`) })),
  );
}

function counterTable(table: number, t: StoredTable | undefined, now: number, place: CounterTable["place"], seats: number | null): CounterTable {
  const lines = new Map<string, { name: string; qty: number; price: number }>();
  const allItems: { qty: number; price: number }[] = [];
  let items = 0;
  for (const r of t?.rounds ?? []) {
    for (const it of r.items) {
      const m = findDish(it.menuId);
      const name = m?.name ?? "Dish";
      const key = `${it.menuId}@${it.price}`;
      const line = lines.get(key) ?? { name, qty: 0, price: it.price };
      line.qty += it.qty;
      lines.set(key, line);
      allItems.push({ qty: it.qty, price: it.price });
      items += it.qty;
    }
  }
  const shop = resolveReceiptSettings(state().settings.receipt);
  const b = billOf(allItems, shop.serviceChargePct, t?.discount, { cgstPct: shop.cgstPct, sgstPct: shop.sgstPct });
  const discount: BillDiscount | null = t?.discount && b.discountAmount > 0 ? { ...t.discount, amount: b.discountAmount } : null;
  const rounds = t?.rounds ?? [];
  const lastSeen = state().seen[table] ?? 0;
  const ready = readyParts(rounds);
  const readyRounds = [...new Set(ready.map((p) => p.roundId))];
  const openItems = rounds.flatMap((r) => r.items.map((it) => ({ r, it })));
  const activeRounds: CounterRound[] = rounds.map((r) => ({
    id: r.id,
    code: r.id.slice(0, 4).toUpperCase(),
    placedAt: r.placedAt,
    status: roundStatus(r),
    items: r.items.map((it) => ({
      id: it.id,
      menuId: it.menuId,
      name: findDish(it.menuId)?.name ?? "Dish",
      qty: it.qty,
      price: it.price,
    })),
  }));

  let status: FloorStatus = "free";
  let since = t?.openedAt ?? now;
  if (t && rounds.length) {
    const last = rounds.at(-1)!;
    if (t.paidAt) [status, since] = ["cleaning", t.paidAt];
    else if (t.billRequestedAt) [status, since] = ["bill", t.billRequestedAt];
    // by dish, since each kitchen section's part moves on its own
    else if (ready.length) [status, since] = ["ready", Math.min(...ready.map((p) => p.since))];
    else if (openItems.some(({ it }) => it.startedAt && !it.doneAt)) [status, since] = ["cooking", Math.min(...openItems.filter(({ it }) => it.startedAt && !it.doneAt).map(({ it }) => it.startedAt!))];
    else if (openItems.some(({ it }) => !it.startedAt)) [status, since] = ["ordered", Math.min(...openItems.filter(({ it }) => !it.startedAt).map(({ r }) => r.placedAt))];
    else [status, since] = ["eating", last.pickedAt ?? last.placedAt];
  } else if (now - lastSeen < SEEN_MS) {
    [status, since] = ["seated", t?.openedAt ?? lastSeen];
  }

  return {
    table,
    sessionId: t?.sessionId ?? "",
    customerName: rounds.find((r) => r.by?.trim())?.by?.trim() || "Dine In Guest",
    status,
    since,
    rounds: rounds.length,
    items,
    subtotal: b.subtotal,
    gst: b.gst,
    serviceCharge: b.serviceCharge,
    discount,
    total: b.total,
    lines: [...lines.values()],
    activeRounds,
    billRequestedAt: t?.billRequestedAt ?? null,
    paidAt: t?.paidAt ?? null,
    payment: t?.payment ?? null,
    requests: (t?.requests ?? []).filter((r) => !r.doneAt && !t?.paidAt).map(({ kind, at }) => ({ kind, at })),
    readyRounds,
    readyParts: ready.map(({ roundId, station, dishes }) => ({ roundId, station, dishes })),
    seats,
    place,
    dishes: rounds.flatMap((r, i) => r.items.flatMap((it) => {
      const m = findDish(it.menuId);
      return m ? [{ id: it.id, name: m.name, image: m.image, qty: it.qty, price: it.price, round: i + 1, status: dishStatus(it) }] : [];
    })),
    notes: rounds.flatMap((r) => (r.note?.trim() ? [r.note.trim()] : [])),
    timeline: {
      ordered: rounds[0]?.placedAt ?? null,
      cooking: rounds.map((r) => r.acceptedAt ?? null).find((x) => x) ?? null,
      ready: rounds.length && rounds.every((r) => r.readyAt) ? Math.max(...rounds.map((r) => r.readyAt!)) : null,
      served: rounds.length && rounds.every((r) => r.pickedAt) ? Math.max(...rounds.map((r) => r.pickedAt!)) : null,
    },
  };
}

export function viewCounter(now = Date.now()): CounterView {
  const s = state();
  const numbers = new Set<number>(s.tableConfig.map((c) => c.table));
  for (const [n, t] of Object.entries(s.tables)) if (t.rounds.length) numbers.add(Number(n));
  for (const n of Object.keys(s.seen)) numbers.add(Number(n));
  const placed = new Map(placedTables().map((c) => [c.table, c]));
  const tables = [...numbers].sort((a, b) => a - b).map((n) => {
    const c = placed.get(n);
    return counterTable(n, s.tables[n], now, c ? { room: c.room, x: c.x, z: c.z, turn: c.turn } : null, c?.seats ?? null);
  });

  const today = startOfToday();
  const sessions = [...Object.entries(s.tables).map(([n, t]) => ({ ...t, table: Number(n) })), ...s.history];
  const paidToday = sessions.filter((t) => t.paidAt && t.paidAt >= today && t.payment);
  // takeaway (table 0) counts in sales and orders, not in tables served
  const takeawayToday = s.takeaway.filter((o) => o.paidAt && o.paidAt >= today && o.payment).map((o) => ({ ...o, table: 0 }));
  const paidAll = [...paidToday, ...takeawayToday];
  const sales = paidAll.reduce((sum, t) => sum + (t.payment?.amount ?? 0), 0);
  const roundsToday = [...sessions, ...takeawayToday].flatMap((t) => t.rounds.filter((r) => r.placedAt >= today).map((r) => ({ table: t.table, r })));

  const hourStart = startOfHour(now);
  const hourly = Array.from({ length: 6 }, (_, i) => {
    const from = hourStart - (5 - i) * 3_600_000;
    return {
      hour: Math.round((from - startOfDay(from)) / 3_600_000),
      sales: paidAll.filter((t) => t.paidAt! >= from && t.paidAt! < from + 3_600_000).reduce((sum, t) => sum + (t.payment?.amount ?? 0), 0),
    };
  });

  const recent: CounterOrder[] = roundsToday
    .filter(({ table }) => table > 0)
    .sort((a, b) => b.r.placedAt - a.r.placedAt)
    .slice(0, 8)
    .flatMap(({ table, r }) => {
      const first = findDish(r.items[0]?.menuId ?? "");
      if (!first) return [];
      return [{
        roundId: r.id, table, placedAt: r.placedAt, name: first.name, qty: r.items[0].qty,
        more: r.items.length - 1, image: first.image, status: roundStatus(r),
      }];
    });

  // kitchen tickets: one per section's part of each open order
  const open = [...Object.values(s.tables).filter((t) => !t.paidAt), ...s.takeaway.filter((o) => o.closedAt === null)]
    .flatMap((t) => t.rounds.flatMap((r) => partsOf(r).map((p) => partStatus(p.items))));
  const cookTimes = roundsToday.flatMap(({ r }) => (r.acceptedAt && r.readyAt ? [r.readyAt - r.acceptedAt] : []));
  const last = paidToday.sort((a, b) => b.paidAt! - a.paidAt!)[0];

  return {
    now,
    shop: resolveReceiptSettings(s.settings.receipt),
    payments: paymentSettings(),
    rooms: floorRooms(),
    tables,
    recent,
    kitchen: {
      new: open.filter((p) => p === "new").length,
      cooking: open.filter((p) => p === "cooking").length,
      ready: open.filter((p) => p === "ready").length,
    },
    menu: menuDishes()
      .filter((d) => isOrderable(d.id))
      .map((d) => ({ id: d.id, name: d.name, price: d.price })),
    today: {
      lastPayment: last?.payment ? { table: last.table, method: last.payment.method, amount: last.payment.amount, at: last.paidAt! } : null,
      sales: Math.round(sales * 100) / 100,
      orders: roundsToday.length,
      tablesServed: paidToday.length,
      avgBill: paidAll.length ? Math.round(sales / paidAll.length) : null,
      avgCookMs: cookTimes.length ? cookTimes.reduce((a, b) => a + b, 0) / cookTimes.length : null,
      hourly,
    },
    takeaway: s.takeaway.filter((o) => o.closedAt === null).sort((a, b) => a.openedAt - b.openedAt).map(takeawayOrder),
  };
}

/** Cashier actions. Payments are test mode unless the shop switched on real payments (staff confirm the money). */
export function counterAction(
  action: string,
  input: {
    table?: number;
    method?: PayMethod;
    splits?: PaymentSplit[];
    at?: number;
    roundId?: string;
    itemId?: string;
    menuId?: string;
    qty?: number;
    status?: "new" | "cooking" | "ready" | "served";
    discount?: { type: "percent" | "flat"; value: number; reason?: string } | null;
    receipt?: Partial<ShopReceiptSettings>;
  },
) {
  const s = state();
  const table = input.table ?? 0;
  const now = Date.now();
  switch (action) {
    case "pay":
      if (!input.method && !input.splits?.length) throw new Error("Choose how they paid");
      pay(table, input.method ?? input.splits![0].method, input.splits);
      return;
    case "cleaned": {
      const t = s.tables[table];
      if (!t?.paidAt) throw new Error("Collect the payment first");
      // close the session so the next guests start with an empty table
      s.history.push({ ...t, table, cleanedAt: now });
      s.tables[table] = freshTable();
      delete s.seen[table];
      break;
    }
    case "tour-seen":
      // the guide tour opened for this shop: it never starts by itself again, on any device
      s.settings.tourSeenAt ??= now;
      break;
    case "request-done": {
      const r = s.tables[table]?.requests.find((q) => q.at === input.at && !q.doneAt);
      if (!r) throw new Error("Already handled");
      // the guest's "I'm paying by …" ends only when the bill is settled, or the guest would see "Pay now" again
      if (r.kind.startsWith("pay-")) throw new Error("Settle the bill to finish this — the guest is waiting to pay");
      r.doneAt = now;
      break;
    }
    case "all-requests-done":
      for (const r of s.tables[table]?.requests ?? []) if (!r.kind.startsWith("pay-")) r.doneAt ??= now;
      break;
    case "picked":
      if (!input.roundId) throw new Error("Missing order");
      kitchenAction("picked", input.roundId);
      return;
    case "set-round-status": {
      if (!input.roundId || !input.status) throw new Error("Missing order status");
      const { r } = findRound(input.roundId);
      // the whole order, every kitchen section's part
      for (const it of r.items) {
        if (input.status === "new") {
          it.startedAt = null;
          it.doneAt = null;
          it.pickedAt = null;
        } else if (input.status === "cooking") {
          it.startedAt ??= now;
          it.doneAt = null;
          it.pickedAt = null;
        } else if (input.status === "ready") {
          it.startedAt ??= now;
          it.doneAt ??= now;
          it.pickedAt = null;
        } else if (input.status === "served") {
          it.startedAt ??= now;
          it.doneAt ??= now;
          it.pickedAt = now - SERVE_DELAY_MS;
        }
      }
      syncRound(r);
      break;
    }
    case "update-item-qty": {
      if (!input.roundId || !input.itemId) throw new Error("Missing item");
      const { t, r, index } = findRound(input.roundId);
      if (t.paidAt) throw new Error("Table already paid");
      const qty = Math.floor(Number(input.qty));
      if (!Number.isFinite(qty)) throw new Error("Invalid quantity");
      const idx = r.items.findIndex((i) => i.id === input.itemId);
      if (idx < 0) throw new Error("Item not found");
      if (qty <= 0) r.items.splice(idx, 1);
      else r.items[idx].qty = Math.min(50, qty);
      if (r.items.length === 0) t.rounds.splice(index, 1);
      else syncRound(r);
      break;
    }
    case "add-item": {
      if (!input.menuId) throw new Error("Choose a dish");
      const m = findDish(input.menuId);
      if (!m || !isOrderable(m.id)) throw new Error("Dish is unavailable");
      const qty = Math.min(50, Math.max(1, Math.floor(Number(input.qty ?? 1))));
      const t = getTable(table);
      if (t.paidAt) throw new Error("Table already paid");
      const targetRound = (input.roundId ? t.rounds.find((r) => r.id === input.roundId) : undefined) ?? t.rounds.at(-1);
      if (targetRound) {
        // add to the same dish only if its section hasn't started it, so the extra gets cooked too
        const existing = targetRound.items.find((i) => i.menuId === m.id && i.price === m.price && !i.startedAt);
        if (existing) existing.qty = Math.min(50, existing.qty + qty);
        else targetRound.items.push(newItem(m.id, qty, m.price, m.prep, now));
        syncRound(targetRound);
      } else {
        const r: StoredRound = {
          id: randomUUID(),
          placedAt: now,
          acceptedAt: null,
          readyAt: null,
          pickedAt: null,
          items: [newItem(m.id, qty, m.price, m.prep, now)],
        };
        syncRound(r);
        t.rounds.push(r);
      }
      break;
    }
    case "cancel-round": {
      if (!input.roundId) throw new Error("Missing order");
      const { t, index } = findRound(input.roundId);
      if (t.paidAt) throw new Error("Table already paid");
      t.rounds.splice(index, 1);
      break;
    }
    case "set-discount": {
      const t = s.tables[table];
      if (!t) throw new Error("No open session");
      if (t.paidAt) throw new Error("Table already paid");
      const d = input.discount;
      if (d && d.value > 0) {
        const value = Number(d.value);
        if (!Number.isFinite(value)) throw new Error("Enter the discount as a number");
        if (d.type === "percent" && value > 100) throw new Error("A discount can't be more than 100%");
        if (d.type !== "percent") {
          const shop = resolveReceiptSettings(state().settings.receipt);
          const full = billOf(t.rounds.flatMap((r) => r.items), shop.serviceChargePct, null, { cgstPct: shop.cgstPct, sgstPct: shop.sgstPct }).total;
          if (value > full) throw new Error(`A discount can't be more than the bill (${formatINR(full)})`);
        }
      }
      if (!d || d.value <= 0) t.discount = null;
      else t.discount = { type: d.type === "percent" ? "percent" : "flat", value: Math.max(0, Number(d.value)), reason: d.reason?.trim().slice(0, 60) || undefined };
      break;
    }
    case "save-receipt": {
      const r = input.receipt ?? {};
      const sc = Number(r.serviceChargePct);
      const cgst = Number(r.cgstPct);
      const sgst = Number(r.sgstPct);
      const prevLogo = s.settings.receipt?.logo;
      s.settings.receipt = {
        name: String(r.name ?? "").trim().slice(0, 60),
        tagline: String(r.tagline ?? "").trim().slice(0, 80),
        address: String(r.address ?? "").trim().slice(0, 160),
        phone: String(r.phone ?? "").trim().slice(0, 30),
        gstin: String(r.gstin ?? "").trim().slice(0, 30),
        fssai: String(r.fssai ?? "").replace(/[^0-9]/g, "").slice(0, 14),
        billPrefix: String(r.billPrefix ?? "").trim().toUpperCase().slice(0, 10),
        cgstPct: Number.isFinite(cgst) ? Math.min(28, Math.max(0, cgst)) : 2.5,
        sgstPct: Number.isFinite(sgst) ? Math.min(28, Math.max(0, sgst)) : 2.5,
        serviceChargePct: Number.isFinite(sc) ? Math.min(25, Math.max(0, sc)) : 5,
      };
      // logo: left out = keep the current one, "" = remove it
      const logo = r.logo === undefined ? prevLogo : cleanLogo(r.logo);
      if (logo) s.settings.receipt.logo = logo;
      const tc = r.themeColor === undefined ? s.settings.receipt?.themeColor : String(r.themeColor ?? "").trim();
      if (tc && /^#[0-9a-f]{6}$/i.test(tc)) s.settings.receipt.themeColor = tc.toLowerCase();
      const dc = r.darkColor === undefined ? s.settings.receipt?.darkColor : String(r.darkColor ?? "").trim();
      if (dc && /^#[0-9a-f]{6}$/i.test(dc)) s.settings.receipt.darkColor = dc.toLowerCase();
      break;
    }
    default:
      throw new Error("Unknown action");
  }
  save();
}

/* ------------------------------------------------------------------ */
/* Takeaway (billed at the counter)                                    */
/* ------------------------------------------------------------------ */

function takeawayOrder(o: StoredTakeaway): TakeawayOrder {
  const r = o.rounds[0];
  const lines = new Map<string, { name: string; qty: number; price: number }>();
  let subtotal = 0;
  let items = 0;
  for (const it of r?.items ?? []) {
    const key = `${it.menuId}@${it.price}`;
    const line = lines.get(key) ?? { name: findDish(it.menuId)?.name ?? "Dish", qty: 0, price: it.price };
    line.qty += it.qty;
    lines.set(key, line);
    subtotal += it.price * it.qty;
    items += it.qty;
  }
  const gst = Math.round(subtotal * 0.05 * 100) / 100;
  return {
    id: o.sessionId,
    token: o.token,
    roundId: r?.id ?? "",
    name: r?.by ?? null,
    phone: o.phone,
    note: r?.note ?? null,
    placedAt: r?.placedAt ?? o.openedAt,
    status: r ? roundStatus(r) : "served",
    acceptedAt: r?.acceptedAt ?? null,
    readyAt: r?.readyAt ?? null,
    handedAt: r?.pickedAt ?? null,
    lines: [...lines.values()],
    items,
    subtotal,
    gst,
    total: Math.round((subtotal + gst) * 100) / 100,
    paidAt: o.paidAt ?? o.openedAt,
    payment: o.payment ?? { method: "cash", amount: 0, mode: "test" },
  };
}

/** Takeaway token numbers start at 1 each day (restaurant time). */
function nextToken(now = Date.now()) {
  const today = startOfToday();
  return Math.max(0, ...state().takeaway.filter((o) => o.openedAt >= today && o.openedAt <= now).map((o) => o.token)) + 1;
}

/**
 * Bills a takeaway order at the counter: the customer pays first (test mode, or real money the counter has taken),
 * then it goes to the kitchen as "Takeaway #token".
 */
export function placeTakeaway(input: { lines: Record<string, number>; method: PayMethod; name?: string; phone?: string; note?: string }): TakeawayOrder {
  const now = Date.now();
  const items = cartItems(input.lines, now);
  const phone = String(input.phone ?? "").replace(/[^0-9+ ]/g, "").trim();
  if (phone && !/^[0-9+ ]{6,16}$/.test(phone)) throw new Error("That phone number doesn't look right");
  checkMethod(input.method);
  const token = nextToken(now);
  if (token > 9999) throw new Error("Too many takeaway orders today");
  const subtotal = items.reduce((a, i) => a + i.price * i.qty, 0);
  const amount = Math.round(subtotal * 1.05 * 100) / 100;
  const o: StoredTakeaway = {
    sessionId: randomUUID(),
    openedAt: now,
    rounds: [{
      id: randomUUID(), placedAt: now, by: String(input.name ?? "").trim().slice(0, 30) || undefined, note: String(input.note ?? "").trim().slice(0, 200) || undefined,
      acceptedAt: null, readyAt: null, pickedAt: null, items,
    }],
    billRequestedAt: now,
    paidAt: now,
    payment: { method: input.method, amount, mode: paymentSettings().live ? "counter" : "test" },
    rating: null,
    requests: [],
    token,
    phone: phone || null,
    closedAt: null,
  };
  syncRound(o.rounds[0]);
  state().takeaway.push(o);
  save();
  return takeawayOrder(o);
}

export function viewTakeaway(now = Date.now()): TakeawayView {
  const s = state();
  const today = startOfToday();
  return {
    now,
    shop: resolveReceiptSettings(s.settings.receipt),
    payments: paymentSettings(),
    orders: s.takeaway.filter((o) => o.openedAt >= today || o.closedAt === null).sort((a, b) => b.openedAt - a.openedAt).map(takeawayOrder),
    nextToken: nextToken(now),
    menu: guestMenu(now),
  };
}

export function viewReports(now = Date.now()): ReportsView {
  const s = state();
  const today = startOfToday();
  const shop = resolveReceiptSettings(s.settings.receipt);
  // takeaway orders (table 0) count in sales, payments and items, but not in tables served; no service charge on them
  const sessions = [...Object.entries(s.tables).map(([n, t]) => ({ ...t, table: Number(n) })), ...s.history, ...s.takeaway.map((o) => ({ ...o, table: 0 }))];
  const paidToday = sessions.filter((t) => t.paidAt && t.paidAt >= today && t.payment);
  const roundsToday = sessions.flatMap((t) => t.rounds.filter((r) => r.placedAt >= today));

  let sales = 0;
  let subtotal = 0;
  let gst = 0;
  let serviceCharge = 0;
  let discount = 0;

  const paymentMap = new Map<PayMethod, { count: number; amount: number }>([
    ["upi", { count: 0, amount: 0 }],
    ["card", { count: 0, amount: 0 }],
    ["cash", { count: 0, amount: 0 }],
  ]);
  const itemMap = new Map<string, { menuId: string; name: string; qty: number; revenue: number }>();

  for (const t of paidToday) {
    const items = t.rounds.flatMap((r) => r.items);
    const b = billOf(items, t.table === 0 ? 0 : shop.serviceChargePct, t.discount, { cgstPct: shop.cgstPct, sgstPct: shop.sgstPct });
    const paidAmt = t.payment?.amount ?? b.total;
    sales += paidAmt;
    subtotal += b.subtotal;
    gst += b.gst;
    serviceCharge += b.serviceCharge;
    discount += b.discountAmount;

    if (t.payment) {
      if (t.payment.splits?.length) {
        for (const sp of t.payment.splits) {
          const p = paymentMap.get(sp.method);
          if (p) {
            p.count += 1;
            p.amount += sp.amount;
          }
        }
      } else {
        const p = paymentMap.get(t.payment.method);
        if (p) {
          p.count += 1;
          p.amount += paidAmt;
        }
      }
    }
    for (const it of items) {
      const name = findDish(it.menuId)?.name ?? "Dish";
      const cur = itemMap.get(it.menuId) ?? { menuId: it.menuId, name, qty: 0, revenue: 0 };
      cur.qty += it.qty;
      cur.revenue += it.qty * it.price;
      itemMap.set(it.menuId, cur);
    }
  }

  const hourStart = startOfHour(now);
  const hourly = Array.from({ length: 12 }, (_, i) => {
    const from = hourStart - (11 - i) * 3_600_000;
    return {
      hour: Math.round((from - startOfDay(from)) / 3_600_000),
      sales: paidToday.filter((t) => t.paidAt! >= from && t.paidAt! < from + 3_600_000).reduce((sum, t) => sum + (t.payment?.amount ?? 0), 0),
    };
  });

  return {
    now,
    dayLabel: new Date(now).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" }),
    summary: {
      sales: Math.round(sales * 100) / 100,
      subtotal: Math.round(subtotal * 100) / 100,
      gst: Math.round(gst * 100) / 100,
      serviceCharge: Math.round(serviceCharge * 100) / 100,
      discount: Math.round(discount * 100) / 100,
      orders: roundsToday.length,
      tablesServed: paidToday.filter((t) => t.table > 0).length,
      avgBill: paidToday.length ? Math.round(sales / paidToday.length) : null,
    },
    byPayment: [...paymentMap.entries()].map(([method, v]) => ({ method, count: v.count, amount: Math.round(v.amount * 100) / 100 })),
    byItem: [...itemMap.values()].sort((a, b) => b.revenue - a.revenue || b.qty - a.qty),
    hourly,
  };
}
