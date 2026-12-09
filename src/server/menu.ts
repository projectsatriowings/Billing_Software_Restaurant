// The live menu: kept in Postgres (menu_categories / menu_items / menu_photos) and edited on
// the counter's Menu page. Server-only.
//
// Deleting a dish or category only marks it deleted: orders and bills from before still need
// its name and photo. Hidden dishes stay in the manager but guests don't see them.

import { randomUUID } from "node:crypto";
import { TINTS, type Category, type MenuDish, type MenuView } from "@/lib/menu";
import { DEFAULT_STATIONS, STATION_ID, stationOf, type Station, type StationId } from "@/lib/stations";
import { currentTenant, query, state } from "./db";
import type { StoredCategory, StoredDish } from "./types";

export type { StoredCategory, StoredDish };
const save = () => {}; // changes are saved when the request finishes (db.ts)

export const NO_PHOTO = "/menu/no-photo.png";
const PHOTO_URL = "/api/menu/photo/";

const categories = () => state().menu;
const liveCategories = () => categories().filter((c) => !c.deleted);

/** Any dish ever on the menu (deleted ones too — old bills need them). */
export function findDish(id: string): MenuDish | undefined {
  for (const c of categories()) {
    const d = c.items.find((i) => i.id === id);
    if (d) return { ...d, tint: c.tint, categoryId: c.id };
  }
  return undefined;
}

/** Dishes guests can order right now (ignores sold out). */
export function isOrderable(id: string) {
  for (const c of liveCategories()) {
    const d = c.items.find((i) => i.id === id);
    if (d) return !d.deleted && !d.hidden;
  }
  return false;
}

/** The kitchen sections, in order (the restaurant's own list, or the starting four). */
export const stations = (): Station[] => state().settings.stations ?? DEFAULT_STATIONS;

/** Which section makes a category's dishes (the first section if its own was removed). */
export function stationFor(categoryId: string): Station {
  const list = stations();
  const id = categories().find((c) => c.id === categoryId)?.station ?? stationOf(categoryId);
  return list.find((s) => s.id === id) ?? list[0];
}

/** Every dish that's on the menu (hidden ones too) — the kitchen's sold-out list. */
export const menuDishes = () => liveCategories().flatMap((c) => c.items.filter((i) => !i.deleted).map((i) => ({ ...i, tint: c.tint, categoryId: c.id })));

const clean = (c: StoredCategory): Category => ({
  id: c.id,
  name: c.name,
  tint: c.tint,
  station: stationFor(c.id).id,
  items: c.items.filter((i) => !i.deleted).map((i) => {
    const copy: StoredDish = { ...i };
    delete copy.deleted;
    return copy;
  }),
});

/** What guests see: only shown dishes, only categories that have some. */
export function guestMenu(now = Date.now()): MenuView {
  const cats = liveCategories()
    .map((c) => ({ ...clean(c), items: clean(c).items.filter((i) => !i.hidden) }))
    .filter((c) => c.items.length > 0);
  return { now, categories: cats, soldOut: [...state().soldOut] };
}

export interface MenuAdminView extends MenuView {
  /** kitchen sections, with how many categories use each */
  stations: (Station & { categories: number })[];
  counts: { dishes: number; soldOut: number; hidden: number };
}

/** What the counter's Menu page sees: everything except deleted. */
export function adminMenu(now = Date.now()): MenuAdminView {
  const cats = liveCategories().map(clean);
  const all = cats.flatMap((c) => c.items);
  const soldOut = state().soldOut.filter((id) => all.some((d) => d.id === id));
  return {
    now,
    categories: cats,
    soldOut,
    stations: stations().map((s) => ({ ...s, categories: cats.filter((c) => c.station === s.id).length })),
    counts: { dishes: all.length, soldOut: soldOut.length, hidden: all.filter((d) => d.hidden).length },
  };
}

/* ------------------------------------------------------------------ */
/* Editing                                                             */
/* ------------------------------------------------------------------ */

export interface DishInput {
  name?: string;
  note?: string;
  price?: number;
  categoryId?: string;
  isVeg?: boolean;
  prep?: number;
  spice?: number;
  bestseller?: boolean;
  hidden?: boolean;
  image?: string;
}

const slug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "item";

function uniqueId(base: string, taken: Set<string>) {
  let id = slug(base);
  for (let n = 2; taken.has(id); n++) id = `${slug(base)}-${n}`;
  return id;
}

const allDishIds = () => new Set(categories().flatMap((c) => c.items.map((i) => i.id)));

function validImage(url: string) {
  if (url === NO_PHOTO) return true;
  if (/^https:\/\/images\.unsplash\.com\/photo-[\w-]+\?w=800&q=80&auto=format&fit=crop$/.test(url)) return true;
  const m = url.match(new RegExp(`^${PHOTO_URL}(?:t([a-f0-9]{32})_)?[a-f0-9]{12}\\.(jpg|png|webp)$`));
  if (!m) return false;
  // a registered restaurant's photo must be its own
  return !m[1] || m[1] === currentTenant()?.id.replace(/-/g, "");
}

function readDish(input: DishInput, base?: StoredDish) {
  const name = (input.name ?? base?.name ?? "").trim();
  if (name.length < 2 || name.length > 60) throw new Error("Dish name should be 2–60 letters");
  const note = (input.note ?? base?.note ?? "").trim();
  if (note.length > 80) throw new Error("Keep the short line under 80 letters");
  const price = Number(input.price ?? base?.price);
  if (!Number.isInteger(price) || price < 1 || price > 100_000) throw new Error("Price should be a whole number of rupees");
  const prep = Number(input.prep ?? base?.prep ?? 10);
  if (!Number.isInteger(prep) || prep < 1 || prep > 120) throw new Error("Ready in should be 1–120 minutes");
  const spice = Number(input.spice ?? base?.spice ?? 0);
  if (![0, 1, 2, 3].includes(spice)) throw new Error("Pick a spice level");
  const image = input.image ?? base?.image ?? NO_PHOTO;
  if (!validImage(image)) throw new Error("That photo can't be used — upload it again");
  return {
    name,
    note,
    price,
    prep,
    spice,
    image,
    isVeg: input.isVeg ?? base?.isVeg ?? true,
    bestseller: input.bestseller ?? base?.bestseller ?? false,
    hidden: input.hidden ?? base?.hidden ?? false,
  };
}

function liveCategory(id: string | undefined) {
  const c = liveCategories().find((x) => x.id === id);
  if (!c) throw new Error("Pick a category");
  return c;
}

function locate(id: string | undefined) {
  for (const c of liveCategories()) {
    const i = c.items.findIndex((d) => d.id === id && !d.deleted);
    if (i >= 0) return { c, i, d: c.items[i] };
  }
  throw new Error("That dish isn't on the menu any more");
}

const stationOk = (s: unknown): s is StationId => stations().some((x) => x.id === s);

function stationName(input: string | undefined, except?: Station) {
  const name = (input ?? "").trim();
  if (name.length < 2 || name.length > 24) throw new Error("Section name should be 2–24 letters");
  if (stations().some((x) => x !== except && x.name.toLowerCase() === name.toLowerCase())) throw new Error(`There's already a ${name} section`);
  return name;
}

export function menuAction(
  action: string,
  input: { id?: string; dish?: DishInput; soldOut?: boolean; name?: string; station?: string; ids?: string[]; cook?: boolean },
): string | void {
  const s = state();
  switch (action) {
    case "add-dish": {
      const c = liveCategory(input.dish?.categoryId);
      const d = readDish(input.dish ?? {});
      const id = uniqueId(d.name, allDishIds());
      c.items.push({ id, rating: null, ...d });
      save();
      return id;
    }
    case "edit-dish": {
      const { c, i, d } = locate(input.id);
      const next = { ...d, ...readDish(input.dish ?? {}, d) };
      const to = input.dish?.categoryId && input.dish.categoryId !== c.id ? liveCategory(input.dish.categoryId) : c;
      if (to === c) c.items[i] = next;
      else {
        c.items.splice(i, 1);
        to.items.push(next);
      }
      break;
    }
    case "delete-dish": {
      const { d } = locate(input.id);
      d.deleted = true;
      s.soldOut = s.soldOut.filter((x) => x !== d.id);
      break;
    }
    case "sold-out": {
      const { d } = locate(input.id);
      s.soldOut = input.soldOut ? [...new Set([...s.soldOut, d.id])] : s.soldOut.filter((x) => x !== d.id);
      break;
    }
    case "add-category": {
      const name = (input.name ?? "").trim();
      if (name.length < 2 || name.length > 30) throw new Error("Category name should be 2–30 letters");
      if (liveCategories().some((c) => c.name.toLowerCase() === name.toLowerCase())) throw new Error(`There's already a ${name} category`);
      const id = uniqueId(name, new Set(categories().map((c) => c.id)));
      s.menu.push({ id, name, tint: TINTS[s.menu.length % TINTS.length], station: stationOk(input.station) ? input.station : stations()[0].id, items: [] });
      save();
      return id;
    }
    case "edit-category": {
      const c = liveCategory(input.id);
      const name = (input.name ?? c.name).trim();
      if (name.length < 2 || name.length > 30) throw new Error("Category name should be 2–30 letters");
      if (liveCategories().some((x) => x !== c && x.name.toLowerCase() === name.toLowerCase())) throw new Error(`There's already a ${name} category`);
      c.name = name;
      if (stationOk(input.station)) c.station = input.station;
      break;
    }
    case "delete-category": {
      const c = liveCategory(input.id);
      const left = c.items.filter((d) => !d.deleted).length;
      if (left) throw new Error(`Move or delete its ${left} ${left === 1 ? "dish" : "dishes"} first`);
      c.deleted = true;
      break;
    }
    case "order-categories": {
      const ids = input.ids ?? [];
      const live = liveCategories();
      if (ids.length !== live.length || !live.every((c) => ids.includes(c.id))) throw new Error("The menu changed — try again");
      const rank = new Map(ids.map((id, i) => [id, i]));
      s.menu.sort((a, b) => (rank.get(a.id) ?? 999) - (rank.get(b.id) ?? 999));
      break;
    }
    // kitchen sections — each category picks one; the kitchen screen has a tab for each
    case "add-station": {
      const list = stations();
      if (list.length >= 12) throw new Error("That's the most sections (12)");
      const name = stationName(input.name);
      const id = uniqueId(name, new Set(list.map((x) => x.id))).slice(0, 24);
      if (!STATION_ID.test(id)) throw new Error("Use letters or numbers in the name");
      s.settings.stations = [...list, { id, name, cook: input.cook !== false }];
      save();
      return id;
    }
    case "edit-station": {
      const list = stations().map((x) => ({ ...x }));
      const st = list.find((x) => x.id === input.station);
      if (!st) throw new Error("That section is gone");
      if (input.name !== undefined) st.name = stationName(input.name, stations().find((x) => x.id === st.id));
      if (typeof input.cook === "boolean") st.cook = input.cook;
      s.settings.stations = list;
      break;
    }
    case "one-kitchen": {
      // no sections: one kitchen screen makes everything
      s.settings.stations = [{ id: "kitchen", name: "Kitchen", cook: true }];
      for (const c of s.menu) c.station = "kitchen";
      break;
    }
    case "delete-station": {
      const list = stations();
      if (!list.some((x) => x.id === input.station)) throw new Error("That section is gone");
      if (list.length <= 1) throw new Error("Keep at least one section");
      const using = liveCategories().filter((c) => stationFor(c.id).id === input.station);
      if (using.length) throw new Error(`Move ${using.map((c) => c.name).join(", ")} to another section first`);
      s.settings.stations = list.filter((x) => x.id !== input.station);
      break;
    }
    default:
      throw new Error("Unknown action");
  }
  save();
}

/* ------------------------------------------------------------------ */
/* Photos                                                              */
/* ------------------------------------------------------------------ */

const TYPES = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" } as const;

function sniff(b: Uint8Array): keyof typeof TYPES | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  if (String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP") return "webp";
  return null;
}

export const MAX_PHOTO_BYTES = 4 * 1024 * 1024;

/** Saves an uploaded dish photo (in the database) and returns the address to use as the dish's image. */
export async function savePhoto(bytes: Uint8Array) {
  if (bytes.length > MAX_PHOTO_BYTES) throw new Error("That photo is too big (max 4 MB)");
  const ext = sniff(bytes);
  if (!ext) throw new Error("Use a JPG, PNG or WebP photo");
  const name = `${randomUUID().replace(/-/g, "").slice(0, 12)}.${ext}`;
  await query(`INSERT INTO menu_photos (name, content_type, bytes) VALUES ($1, $2, $3)`, [name, TYPES[ext], Buffer.from(bytes)]);
  // a registered restaurant's photo address names the restaurant, so it can be shown without
  // the browser's cookies (the image resizer fetches it on the server)
  const t = currentTenant();
  return `${PHOTO_URL}${t ? `t${t.id.replace(/-/g, "")}_` : ""}${name}`;
}

/** Splits a photo address's file part into the restaurant ID (if any) and the stored file name. */
export function parsePhotoName(file: string): { tenantId: string | null; name: string } | null {
  const m = file.match(/^(?:t([a-f0-9]{32})_)?([a-f0-9]{12}\.(?:jpg|png|webp))$/);
  if (!m) return null;
  const h = m[1];
  const tenantId = h ? `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}` : null;
  return { tenantId, name: m[2] };
}

/** Reads an uploaded photo by its stored file name, or null. */
export async function readPhoto(name: string) {
  if (!/^[a-f0-9]{12}\.(jpg|png|webp)$/.test(name)) return null;
  const r = await query<{ bytes: Buffer; content_type: string }>(`SELECT bytes, content_type FROM menu_photos WHERE name = $1`, [name]);
  return r.rows[0] ? { bytes: r.rows[0].bytes, type: r.rows[0].content_type } : null;
}
