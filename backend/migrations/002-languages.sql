-- (cr-2) Four stored languages (architecture D20). SQLite cannot alter a CHECK, so `booking` and
-- `request` are rebuilt by the documented 12-step procedure. The runner (migrate.ts) turns foreign
-- keys off before the transaction (the pragma is ignored inside one; with them on, dropping
-- `booking` would null `request.booking_id`), and runs `PRAGMA foreign_key_check` before commit.
-- Same column order and values; every index of 001 is recreated.

CREATE TABLE booking_new (
  id INTEGER PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE CHECK (reference GLOB '[1-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]'),
  view_key TEXT NOT NULL UNIQUE,
  form_token TEXT UNIQUE,
  starts_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL CHECK (ends_at > starts_at),
  status TEXT NOT NULL DEFAULT 'booked' CHECK (status IN ('booked', 'cancelled')),
  confirmed_at INTEGER,
  cancelled_at INTEGER,
  cancelled_by TEXT CHECK (cancelled_by IN ('patient', 'staff')),
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  is_child INTEGER NOT NULL CHECK (is_child IN (0, 1)),
  age INTEGER,
  reason TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  heard_from TEXT,
  lang TEXT NOT NULL CHECK (lang IN ('fa', 'en', 'ar', 'tg')),
  source TEXT NOT NULL CHECK (source IN ('web', 'staff')),
  created_at INTEGER NOT NULL
) STRICT;
INSERT INTO booking_new SELECT id, reference, view_key, form_token, starts_at, ends_at, status,
  confirmed_at, cancelled_at, cancelled_by, name, phone, is_child, age, reason, note, heard_from,
  lang, source, created_at FROM booking;
DROP TABLE booking;
ALTER TABLE booking_new RENAME TO booking;
CREATE UNIQUE INDEX booking_one_per_time ON booking (starts_at) WHERE status = 'booked';
CREATE INDEX booking_starts ON booking (starts_at);
CREATE INDEX booking_phone ON booking (phone, starts_at);
CREATE INDEX booking_created ON booking (source, created_at);
CREATE INDEX booking_ends ON booking (ends_at);

CREATE TABLE request_new (
  id INTEGER PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE CHECK (reference GLOB '[1-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]'),
  view_key TEXT NOT NULL UNIQUE,
  form_token TEXT UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('call', 'abroad')),
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'called', 'closed')),
  cause TEXT NOT NULL CHECK (cause IN ('chosen', 'none_free', 'paused')),
  name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  country TEXT,
  country_other TEXT,
  reach_by TEXT NOT NULL DEFAULT 'call' CHECK (reach_by IN ('call', 'whatsapp', 'email')),
  reason TEXT NOT NULL,
  preferred_days TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  lang TEXT NOT NULL CHECK (lang IN ('fa', 'en', 'ar', 'tg')),
  created_at INTEGER NOT NULL,
  closed_at INTEGER,
  booking_id INTEGER REFERENCES booking (id) ON DELETE SET NULL,
  CHECK (phone IS NOT NULL OR email IS NOT NULL)
) STRICT;
INSERT INTO request_new SELECT id, reference, view_key, form_token, kind, status, cause, name, phone,
  email, country, country_other, reach_by, reason, preferred_days, note, lang, created_at,
  closed_at, booking_id FROM request;
DROP TABLE request;
ALTER TABLE request_new RENAME TO request;
CREATE INDEX request_status ON request (status, created_at);
CREATE INDEX request_phone ON request (phone, kind, status);
CREATE INDEX request_email ON request (email, kind, status);
CREATE INDEX request_created ON request (created_at);
