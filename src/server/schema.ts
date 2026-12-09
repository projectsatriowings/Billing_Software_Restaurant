// Database schema (PostgreSQL). Created automatically on first use — every statement is
// idempotent, so it's safe to run on every cold start. Bump SCHEMA_VERSION and add
// ALTER statements at the end when a table changes.
//
//   app_settings ─ key/value settings (QR base address, receipt header, floor rooms, first-run flags)
//   restaurant_tables ─ each table, its seats, the secret code printed in its QR and its spot on the floor plan
//   menu_categories ─< menu_items       (soft-deleted: old bills still need the names)
//   menu_photos ─ dish photos uploaded on the counter
//   table_sessions ─< order_rounds ─< order_items >─ menu_items   (a table's visit, or a takeaway order)
//   table_sessions ─< table_requests   (water, waiter, plates …)
//   guest_seen ─ last time a guest phone had a table's menu open
//   game_players, game_rooms, game_wins ─ the table games

export const SCHEMA_VERSION = 5;

export const SCHEMA_SQL = /* sql */ `
CREATE TABLE IF NOT EXISTS app_settings (
  key   text PRIMARY KEY,
  value jsonb NOT NULL
);

CREATE TABLE IF NOT EXISTS restaurant_tables (
  table_no    integer PRIMARY KEY CHECK (table_no BETWEEN 1 AND 999),
  seats       integer NOT NULL CHECK (seats BETWEEN 1 AND 40),
  code        text    NOT NULL CHECK (code ~ '^[a-z0-9]{4,12}$'),
  code_at     timestamptz NOT NULL,
  printed_at  timestamptz,
  scans_day   text    NOT NULL DEFAULT '',
  scans_count integer NOT NULL DEFAULT 0 CHECK (scans_count >= 0)
);

CREATE TABLE IF NOT EXISTS menu_categories (
  id       text PRIMARY KEY,
  name     text    NOT NULL CHECK (length(name) BETWEEN 1 AND 30),
  tint     text    NOT NULL,
  station  text    NOT NULL CHECK (station IN ('snacks', 'tandoor', 'mains', 'drinks')),
  position integer NOT NULL,
  deleted  boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS menu_items (
  id          text PRIMARY KEY,
  category_id text     NOT NULL REFERENCES menu_categories (id),
  position    integer  NOT NULL,
  name        text     NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  note        text     NOT NULL DEFAULT '' CHECK (length(note) <= 80),
  price       integer  NOT NULL CHECK (price BETWEEN 1 AND 100000),
  prep_min    integer  NOT NULL CHECK (prep_min BETWEEN 1 AND 120),
  is_veg      boolean  NOT NULL,
  spice       smallint NOT NULL CHECK (spice BETWEEN 0 AND 3),
  rating      numeric(2, 1) CHECK (rating BETWEEN 0 AND 5),
  image       text     NOT NULL,
  bestseller  boolean  NOT NULL DEFAULT false,
  hidden      boolean  NOT NULL DEFAULT false,
  sold_out    boolean  NOT NULL DEFAULT false,
  deleted     boolean  NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS menu_items_by_category ON menu_items (category_id, position);

CREATE TABLE IF NOT EXISTS menu_photos (
  name         text PRIMARY KEY CHECK (name ~ '^[a-f0-9]{12}\\.(jpg|png|webp)$'),
  content_type text  NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
  bytes        bytea NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS table_sessions (
  id                uuid PRIMARY KEY,
  table_no          integer NOT NULL CHECK (table_no BETWEEN 1 AND 999),
  opened_at         timestamptz NOT NULL,
  bill_requested_at timestamptz,
  paid_at           timestamptz,
  pay_method        text CHECK (pay_method IN ('upi', 'card', 'cash')),
  pay_amount        numeric(10, 2) CHECK (pay_amount >= 0),
  pay_mode          text CHECK (pay_mode = 'test'),
  rating_stars      smallint CHECK (rating_stars BETWEEN 1 AND 5),
  rating_comment    text CHECK (length(rating_comment) <= 500),
  discount          jsonb,
  closed_at         timestamptz,
  cleaned_at        timestamptz,
  CHECK ((pay_method IS NULL) = (paid_at IS NULL))
);
ALTER TABLE table_sessions ADD COLUMN IF NOT EXISTS discount jsonb;
-- one open (not yet closed) session per table
CREATE UNIQUE INDEX IF NOT EXISTS table_sessions_one_open ON table_sessions (table_no) WHERE closed_at IS NULL;
CREATE INDEX IF NOT EXISTS table_sessions_by_closed ON table_sessions (closed_at);

CREATE TABLE IF NOT EXISTS order_rounds (
  id          uuid PRIMARY KEY,
  session_id  uuid    NOT NULL REFERENCES table_sessions (id) ON DELETE CASCADE,
  position    integer NOT NULL,
  placed_at   timestamptz NOT NULL,
  by_name     text CHECK (length(by_name) <= 30),
  note        text CHECK (length(note) <= 200),
  accepted_at timestamptz,
  ready_at    timestamptz,
  picked_at   timestamptz
);
CREATE INDEX IF NOT EXISTS order_rounds_by_session ON order_rounds (session_id, position);

CREATE TABLE IF NOT EXISTS order_items (
  id       uuid PRIMARY KEY,
  round_id uuid    NOT NULL REFERENCES order_rounds (id) ON DELETE CASCADE,
  position integer NOT NULL,
  menu_id  text    NOT NULL REFERENCES menu_items (id),
  qty      integer NOT NULL CHECK (qty BETWEEN 1 AND 50),
  price    integer NOT NULL CHECK (price >= 0),
  prep_min integer NOT NULL CHECK (prep_min >= 0),
  done_at  timestamptz
);
CREATE INDEX IF NOT EXISTS order_items_by_round ON order_items (round_id, position);

CREATE TABLE IF NOT EXISTS table_requests (
  id         uuid PRIMARY KEY,
  session_id uuid NOT NULL REFERENCES table_sessions (id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (length(kind) BETWEEN 1 AND 30),
  at         timestamptz NOT NULL,
  done_at    timestamptz
);
CREATE INDEX IF NOT EXISTS table_requests_by_session ON table_requests (session_id, at);

CREATE TABLE IF NOT EXISTS guest_seen (
  table_no integer PRIMARY KEY CHECK (table_no BETWEEN 1 AND 999),
  seen_at  timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS game_players (
  id        text PRIMARY KEY,
  name      text    NOT NULL CHECK (length(name) BETWEEN 1 AND 20),
  table_no  integer NOT NULL CHECK (table_no BETWEEN 1 AND 999),
  last_seen timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS game_rooms (
  id         text PRIMARY KEY,
  kind       text  NOT NULL,
  status     text  NOT NULL CHECK (status IN ('waiting', 'playing', 'finished')),
  room       jsonb NOT NULL,
  updated_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS game_wins (
  day      text    NOT NULL,
  table_no integer NOT NULL CHECK (table_no BETWEEN 1 AND 999),
  wins     integer NOT NULL CHECK (wins >= 0),
  PRIMARY KEY (day, table_no)
);

-- v2: where each table stands on the counter's floor plan (null position = place it automatically)
ALTER TABLE restaurant_tables ADD COLUMN IF NOT EXISTS room  text NOT NULL DEFAULT 'main' CHECK (room ~ '^[a-z0-9-]{1,24}$');
ALTER TABLE restaurant_tables ADD COLUMN IF NOT EXISTS pos_x double precision CHECK (pos_x BETWEEN -500 AND 500);
ALTER TABLE restaurant_tables ADD COLUMN IF NOT EXISTS pos_z double precision CHECK (pos_z BETWEEN -500 AND 500);
ALTER TABLE restaurant_tables ADD COLUMN IF NOT EXISTS turn  smallint NOT NULL DEFAULT 0 CHECK (turn IN (0, 90));

-- v3: takeaway orders billed at the counter. They use the same session → rounds → items rows as a
-- table's visit, with kind = 'takeaway', no table number and a token number that starts at 1 each day.
ALTER TABLE table_sessions ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'table' CHECK (kind IN ('table', 'takeaway'));
ALTER TABLE table_sessions ADD COLUMN IF NOT EXISTS token integer CHECK (token BETWEEN 1 AND 9999);
ALTER TABLE table_sessions ADD COLUMN IF NOT EXISTS customer_phone text CHECK (customer_phone ~ '^[0-9+ ]{6,16}$');
ALTER TABLE table_sessions ALTER COLUMN table_no DROP NOT NULL;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'table_sessions_kind_shape' AND conrelid = 'table_sessions'::regclass) THEN
    ALTER TABLE table_sessions ADD CONSTRAINT table_sessions_kind_shape
      CHECK ((kind = 'table') = (table_no IS NOT NULL) AND (kind = 'takeaway') = (token IS NOT NULL));
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS table_sessions_takeaway ON table_sessions (opened_at) WHERE kind = 'takeaway';

-- v4: kitchen sections. The restaurant edits the list (app_settings 'stations'), so a category's section
-- is any section id, not one of four fixed ones. Each section's part of an order moves on its own, so a
-- dish has its own start and pick-up times (the round's times follow its dishes).
ALTER TABLE menu_categories DROP CONSTRAINT IF EXISTS menu_categories_station_check;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'menu_categories_station_id' AND conrelid = 'menu_categories'::regclass) THEN
    ALTER TABLE menu_categories ADD CONSTRAINT menu_categories_station_id CHECK (station ~ '^[a-z0-9-]{1,24}$');
  END IF;
END $$;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS started_at timestamptz;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS picked_at timestamptz;

-- v5: real payments recorded by the counter (money taken by the shop's own UPI ID, card machine or cash),
-- besides test-mode ones.
ALTER TABLE table_sessions DROP CONSTRAINT IF EXISTS table_sessions_pay_mode_check;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'table_sessions_pay_mode' AND conrelid = 'table_sessions'::regclass) THEN
    ALTER TABLE table_sessions ADD CONSTRAINT table_sessions_pay_mode CHECK (pay_mode IN ('test', 'counter'));
  END IF;
END $$;

-- v6: split payments (e.g. part cash, part UPI)
ALTER TABLE table_sessions ADD COLUMN IF NOT EXISTS pay_splits jsonb;
`;
