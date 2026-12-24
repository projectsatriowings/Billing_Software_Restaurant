// Shapes of the server's working data. Loaded from Postgres for each request (see db.ts),
// changed by the plain functions in store.ts / tables.ts / menu.ts / games.ts, then the
// changed rows are written back.

import type { PayMethod } from "@/lib/api-types";
import type { ShopReceiptSettings } from "@/lib/restaurant";
import type { Board, GameKind } from "@/lib/games-rules";
import type { FloorRoom, Turn } from "@/lib/layout";
import type { Category, MenuItem } from "@/lib/menu";
import type { Station } from "@/lib/stations";
import type { PayMode, PaymentSettings } from "@/lib/payments";

export interface StoredItem {
  id: string;
  menuId: string;
  qty: number;
  price: number;
  prep: number;
  /** when its kitchen section started cooking it (dishes from a "no cooking" section start when ordered) */
  startedAt?: number | null;
  /** when the cook ticked this dish as done */
  doneAt?: number | null;
  /** when the waiter took it from the pass (each section's part is picked up on its own) */
  pickedAt?: number | null;
}

export interface StoredRound {
  id: string;
  placedAt: number;
  by?: string;
  note?: string;
  // The round's times follow its dishes (see syncRound in store.ts):
  /** the first section started cooking */
  acceptedAt?: number | null;
  /** every dish done */
  readyAt?: number | null;
  /** every dish picked up from the pass */
  pickedAt?: number | null;
  items: StoredItem[];
}

export interface StoredRequest {
  id: string;
  kind: string;
  at: number;
  /** the counter / waiter handled it */
  doneAt?: number | null;
}

export interface StoredTable {
  sessionId: string;
  openedAt: number;
  rounds: StoredRound[];
  billRequestedAt: number | null;
  paidAt: number | null;
  payment: { method: PayMethod; amount: number; mode: PayMode; splits?: { method: PayMethod; amount: number }[] } | null;
  discount?: { type: "percent" | "flat"; value: number; reason?: string } | null;
  rating: { stars: number; comment: string } | null;
  requests: StoredRequest[];
  /** a guest pass (QR scan) points at this session, so it's saved even before anything is ordered */
  passIssued?: boolean;
}

/** A finished session: paid and moved off the table. */
export type HistoryEntry = StoredTable & { table: number; cleanedAt?: number; closedAt?: number };

/** A takeaway order billed at the counter: paid first, one round, closed when handed over. */
export type StoredTakeaway = StoredTable & {
  /** "Token #N" — starts at 1 each day */
  token: number;
  phone: string | null;
  /** handed over to the customer */
  closedAt: number | null;
};

/** A table the restaurant has, with the secret code printed in its QR. */
export interface TableConfig {
  table: number;
  seats: number;
  code: string;
  codeAt: number;
  printedAt: number | null;
  /** QR scans today */
  scans: { day: string; count: number };
  /** where it stands on the counter's floor plan (null = not placed yet, placed automatically) */
  room: string;
  x: number | null;
  z: number | null;
  turn: Turn;
}

export type StoredDish = MenuItem & { deleted?: boolean };
export type StoredCategory = Omit<Category, "items"> & { deleted?: boolean; items: StoredDish[] };

export interface Player {
  id: string;
  name: string;
  table: number;
  lastSeen: number;
}

export interface Room {
  id: string;
  kind: GameKind;
  status: "waiting" | "playing" | "finished";
  players: Player[]; // [0] plays X / first disc
  invitedId: string | null;
  board: Board;
  turn: 0 | 1;
  winner: 0 | 1 | null;
  draw: boolean;
  line: number[];
  lastMove: number | null;
  rematch: [boolean, boolean];
  forfeit: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface GamesState {
  players: Map<string, Player>;
  rooms: Map<string, Room>;
  /** table → games won today */
  wins: Map<number, number>;
  day: string;
}

export interface State {
  /** the open session at each table (by table number) */
  tables: Record<string, StoredTable>;
  /** closed sessions — only today's are loaded, and only when the screen needs them */
  history: HistoryEntry[];
  /** today's takeaway orders (and any older ones not handed over yet) */
  takeaway: StoredTakeaway[];
  soldOut: string[];
  tableConfig: TableConfig[];
  /** address printed in every QR; null = whatever address the counter is opened on */
  settings: {
    baseUrl: string | null;
    receipt: Partial<ShopReceiptSettings> | null;
    rooms: FloorRoom[] | null;
    stations: Station[] | null;
    /** guest Wi-Fi (null = the starting values from the environment) */
    wifi: { ssid: string; password: string; show: boolean } | null;
    /** how the shop takes payments (null = test mode) */
    payments: PaymentSettings | null;
    /** the kitchen screen's own sign-in (Shop ID + Kitchen PIN). Server-only: never sent to a browser. */
    kitchenLogin: KitchenLogin | null;
    /** when the counter's guide tour first opened for this shop (it starts by itself only once) */
    tourSeenAt?: number | null;
  };
  /** the live menu (edited on the counter's Menu page) */
  menu: StoredCategory[];
  /** table → last time a guest phone had its menu open */
  seen: Record<string, number>;
  /** table games — only loaded for the games API */
  games: GamesState | null;
}

/** The Kitchen PIN, hashed. `epoch` changes to sign out every kitchen screen. */
export type KitchenLogin = { pinHash: string; epoch: string; updatedAt: number };
