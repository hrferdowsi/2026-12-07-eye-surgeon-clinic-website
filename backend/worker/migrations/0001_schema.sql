-- The D1 schema (cr-7-T2; changes/cr-7/plan.md section 1, "D1 schema and migrations"): the final
-- schema that backend/migrations 001 and 002 produce together, written once because D1 starts
-- empty. Each statement is the text SQLite stores for the Node database, so the schema guard
-- (worker/test/schema.test.ts) compares them exactly: "booking" and "request" are quoted because
-- 002 rebuilt them with ALTER TABLE ... RENAME. Times are UTC seconds; phone numbers E.164.

CREATE TABLE staff_account (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  paused_until INTEGER,
  created_at INTEGER NOT NULL
) STRICT;

CREATE TABLE session (
  id INTEGER PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  account_id INTEGER NOT NULL REFERENCES staff_account (id) ON DELETE CASCADE,
  csrf TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
) STRICT;
CREATE INDEX session_account ON session (account_id);
CREATE INDEX session_last_seen ON session (last_seen_at);

CREATE TABLE "booking" (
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
CREATE UNIQUE INDEX booking_one_per_time ON booking (starts_at) WHERE status = 'booked';
CREATE INDEX booking_starts ON booking (starts_at);
CREATE INDEX booking_phone ON booking (phone, starts_at);
CREATE INDEX booking_created ON booking (source, created_at);
CREATE INDEX booking_ends ON booking (ends_at);

CREATE TABLE "request" (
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
CREATE INDEX request_status ON request (status, created_at);
CREATE INDEX request_phone ON request (phone, kind, status);
CREATE INDEX request_email ON request (email, kind, status);
CREATE INDEX request_created ON request (created_at);

CREATE TABLE closure (
  id INTEGER PRIMARY KEY,
  starts_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL CHECK (ends_at > starts_at),
  note TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES staff_account (id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL
) STRICT;
CREATE INDEX closure_starts ON closure (starts_at);

CREATE TABLE attempt (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('check', 'sign-in', 'booking', 'request')),
  subject TEXT NOT NULL,
  at INTEGER NOT NULL
) STRICT;
CREATE INDEX attempt_subject ON attempt (kind, subject, at);
CREATE INDEX attempt_at ON attempt (at);
