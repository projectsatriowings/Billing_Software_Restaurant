// Shapes the server sends to the customer screens (safe to import on the client).

import type { ItemStatus } from "./order";
import type { FloorRoom, Spot } from "./layout";
import type { ShopReceiptSettings } from "./restaurant";

export interface LiveItem {
  id: string;
  menuId: string;
  roundId: string;
  name: string;
  note: string;
  image: string;
  tint: string;
  qty: number;
  price: number;
  isVeg: boolean;
  spice: number;
  status: ItemStatus;
  /** epoch ms — when the kitchen starts it, when it's ready, when it reaches the table */
  cookAt: number;
  readyAt: number;
  servedAt: number;
}

export interface LiveRound {
  id: string;
  code: string;
  placedAt: number;
  by?: string;
  note?: string;
  items: LiveItem[];
}

export interface BillDiscount {
  type: "percent" | "flat";
  value: number;
  amount: number;
  reason?: string;
}

export type PayMethod = "upi" | "card" | "cash";

export interface PaymentSplit {
  method: PayMethod;
  amount: number;
}

export interface TableView {
  /** server clock, to line up client countdowns */
  now: number;
  table: number;
  sessionId: string;
  rounds: LiveRound[];
  billRequestedAt: number | null;
  paidAt: number | null;
  payment: { method: PayMethod; amount: number; mode: import("./payments").PayMode; splits?: PaymentSplit[] } | null;
  rating: { stars: number; comment: string } | null;
  lastWaiterCallAt: number | null;
  shop: ShopReceiptSettings;
  customerName: string;
  discount: BillDiscount | null;
  /** how the shop takes payments (UPI ID for the pay-to link, which methods, test or real) */
  payments: import("./payments").PaymentSettings;
  /** real payments: the guest said how they're paying / that they've paid by UPI — the counter confirms */
  payClaim: { method: PayMethod; at: number } | null;
}

export interface RoomPlayer {
  id: string;
  name: string;
  table: number;
}

export interface RoomView {
  id: string;
  kind: import("./games-rules").GameKind;
  status: "waiting" | "playing" | "finished";
  /** [0] plays X / first disc */
  players: RoomPlayer[];
  invited: RoomPlayer | null;
  board: number[];
  turn: 0 | 1;
  winner: 0 | 1 | null;
  draw: boolean;
  line: number[];
  lastMove: number | null;
  /** which seat this phone is (null = watching) */
  youAre: 0 | 1 | null;
  rematch: [boolean, boolean];
  forfeit: boolean;
  updatedAt: number;
}

export interface LobbyView {
  now: number;
  me: RoomPlayer | null;
  /** other players with the Play screen open right now */
  online: (RoomPlayer & { busy: boolean })[];
  /** games waiting for anyone to join */
  open: RoomView[];
  /** games someone started for me */
  invites: RoomView[];
  /** the game I'm in (waiting, playing or just finished) */
  room: RoomView | null;
  wins: { table: number; wins: number }[];
  /** the shop's guest Wi-Fi (null when it isn't shared) */
  wifi: { ssid: string; password: string } | null;
}

/** One kitchen section's part of an order round (each section starts and readies only its own part). */
export interface KitchenTicket {
  /** `${roundId}:${station}` */
  id: string;
  roundId: string;
  /** the kitchen section this part belongs to */
  station: import("./stations").StationId;
  stationName: string;
  /** false = a "no cooking" section: its dishes are ready as soon as they're ordered */
  cook: boolean;
  /** 0 for a takeaway order */
  table: number;
  /** takeaway token number (null for a table's order) */
  takeaway: number | null;
  code: string;
  /** 1 = first order for the table, 2 = second round, … */
  round: number;
  placedAt: number;
  acceptedAt: number | null;
  readyAt: number | null;
  note: string | null;
  by: string | null;
  /** longest dish prep time in this part */
  targetMs: number;
  status: "new" | "cooking" | "ready";
  items: {
    id: string;
    menuId: string;
    name: string;
    qty: number;
    isVeg: boolean;
    station: import("./stations").StationId;
    doneAt: number | null;
  }[];
}

export interface KitchenView {
  now: number;
  tickets: KitchenTicket[];
  servedToday: number;
  avgCookMs: number | null;
  soldOut: string[];
  menu: { id: string; name: string; station: import("./stations").StationId }[];
  /** the kitchen sections, in order — one tab each */
  stations: import("./stations").Station[];
}

/** What a table looks like from the counter. */
export type FloorStatus = "free" | "seated" | "ordered" | "cooking" | "ready" | "eating" | "bill" | "cleaning";

export interface CounterRound {
  id: string;
  code: string;
  placedAt: number;
  status: "new" | "cooking" | "ready" | "served";
  items: { id: string; menuId: string; name: string; qty: number; price: number }[];
}

export interface CounterTable {
  table: number;
  sessionId: string;
  customerName: string;
  status: FloorStatus;
  /** when this table entered its current status (epoch ms) */
  since: number;
  rounds: number;
  items: number;
  /** grand total incl. GST & service charge minus discount, rupees */
  total: number;
  subtotal: number;
  gst: number;
  serviceCharge: number;
  discount: BillDiscount | null;
  lines: { name: string; qty: number; price: number }[];
  activeRounds: CounterRound[];
  billRequestedAt: number | null;
  paidAt: number | null;
  payment: { method: PayMethod; amount: number; mode: import("./payments").PayMode; splits?: PaymentSplit[] } | null;
  /** waiter / water / plates … that nobody has handled yet */
  requests: { kind: string; at: number }[];
  /** orders with a part waiting at the pass for a waiter */
  readyRounds: string[];
  /** each kitchen section's part that's ready on the pass ("Pani Puri ×2" at "Chaat & Snacks") */
  readyParts: { roundId: string; station: string; dishes: string[] }[];
  /** null when the table was removed but still has an open order */
  seats: number | null;
  place: (Spot & { room: string }) | null;
  /** every dish ordered this visit, oldest first */
  dishes: { id: string; name: string; image: string; qty: number; price: number; round: number; status: CounterOrder["status"] }[];
  notes: string[];
  /** first order placed / first cooking / everything ready / everything served (epoch ms) */
  timeline: { ordered: number | null; cooking: number | null; ready: number | null; served: number | null };
}

export interface CounterOrder {
  roundId: string;
  table: number;
  placedAt: number;
  name: string;
  qty: number;
  more: number;
  image: string;
  status: "new" | "cooking" | "ready" | "served";
}

export interface CounterView {
  now: number;
  shop: ShopReceiptSettings;
  payments: import("./payments").PaymentSettings;
  rooms: FloorRoom[];
  tables: CounterTable[];
  recent: CounterOrder[];
  today: {
    sales: number;
    orders: number;
    tablesServed: number;
    avgBill: number | null;
    /** average time from "start cooking" to "all ready", today */
    avgCookMs: number | null;
    /** paid sales per hour for the last 6 hours, oldest first */
    hourly: { hour: number; sales: number }[];
    lastPayment: { table: number; method: PayMethod; amount: number; at: number } | null;
  };
  /** orders in the kitchen right now */
  kitchen: { new: number; cooking: number; ready: number };
  /** orderable dishes so the counter can add items to a table */
  menu: { id: string; name: string; price: number }[];
  /** today's takeaway orders not handed over yet, oldest first */
  takeaway: TakeawayOrder[];
}

/** A takeaway order billed at the counter (paid first — test mode or confirmed by staff — then cooked). */
export interface TakeawayOrder {
  /** session id */
  id: string;
  token: number;
  roundId: string;
  name: string | null;
  phone: string | null;
  note: string | null;
  placedAt: number;
  status: CounterOrder["status"];
  acceptedAt: number | null;
  readyAt: number | null;
  /** handed over to the customer */
  handedAt: number | null;
  lines: { name: string; qty: number; price: number }[];
  items: number;
  subtotal: number;
  gst: number;
  total: number;
  paidAt: number;
  payment: { method: PayMethod; amount: number; mode: import("./payments").PayMode };
}

/** What the counter's Takeaway page shows. */
export interface TakeawayView {
  now: number;
  shop: ShopReceiptSettings;
  payments: import("./payments").PaymentSettings;
  /** today's takeaway orders, newest first */
  orders: TakeawayOrder[];
  nextToken: number;
  menu: import("./menu").MenuView;
  /** set after "place": the order just billed */
  placed?: TakeawayOrder;
}

export interface ReportsView {
  now: number;
  dayLabel: string;
  summary: {
    sales: number;
    subtotal: number;
    gst: number;
    serviceCharge: number;
    discount: number;
    orders: number;
    tablesServed: number;
    avgBill: number | null;
  };
  byPayment: { method: PayMethod; count: number; amount: number }[];
  byItem: { menuId: string; name: string; qty: number; revenue: number }[];
  hourly: { hour: number; sales: number }[];
}
