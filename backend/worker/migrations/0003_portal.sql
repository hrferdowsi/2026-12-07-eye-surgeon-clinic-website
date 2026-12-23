-- The clinic portal's data (cr-8-T3; architecture section 3.9 "Migrations", section 4 "(cr-8) The
-- portal's data", D36 to D41). Worker only (D40): from here the D1 schema is the Worker's own, and
-- the schema guard compares only 0001 and 0002 with the Node schema. No table is rebuilt (D36):
-- staff_account is renamed and extended, booking and closure gain nullable columns, attempt and
-- staff_notice (rows that live a day or one request) are dropped and made again. Times are UTC
-- seconds, phones E.164, dates of birth Gregorian YYYY-MM-DD. Every row a person writes carries
-- its author (or created_by) and acting_admin (null unless the admin was acting, R58, D41).
-- A trigger body is kept on one line: the test helper splits statements at a ';' that ends a line.

-- Logins for every role (R50, R56, R57). SQLite carries session's and closure's foreign keys over
-- to the new name. The cr-7 user name stays the sign-in until the login sets an email.
ALTER TABLE staff_account RENAME TO login;
ALTER TABLE login RENAME COLUMN username TO sign_in;
ALTER TABLE login ADD COLUMN role TEXT NOT NULL DEFAULT 'patient' CHECK (role IN ('admin', 'doctor', 'assistant', 'patient'));
ALTER TABLE login ADD COLUMN email TEXT CHECK (email IS NULL OR email = lower(email));
ALTER TABLE login ADD COLUMN name_fa TEXT NOT NULL DEFAULT '';
ALTER TABLE login ADD COLUMN name_en TEXT NOT NULL DEFAULT '';
ALTER TABLE login ADD COLUMN must_change INTEGER NOT NULL DEFAULT 0 CHECK (must_change IN (0, 1));
ALTER TABLE login ADD COLUMN otp_expires_at INTEGER;
ALTER TABLE login ADD COLUMN status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled'));
ALTER TABLE login ADD COLUMN last_sign_in_at INTEGER;
ALTER TABLE login ADD COLUMN created_by INTEGER REFERENCES login (id);
CREATE UNIQUE INDEX login_email ON login (email) WHERE email IS NOT NULL;
CREATE INDEX login_role ON login (role, status);
-- Existing staff become admins and keep their user name, which is also shown as their name.
UPDATE login SET role = 'admin', name_fa = sign_in, name_en = sign_in;

-- Calendars (D39). Doctor 1 is Dr Ferdousi; its names and hours come from the configuration (R5,
-- R20a), so they are not copied here.
CREATE TABLE doctor (
  id INTEGER PRIMARY KEY,
  login_id INTEGER UNIQUE REFERENCES login (id),
  title TEXT NOT NULL CHECK (title IN ('doctor', 'optometrist')),
  name_fa TEXT NOT NULL DEFAULT '',
  name_en TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at INTEGER NOT NULL
) STRICT;
INSERT INTO doctor (id, title, active, created_at) VALUES (1, 'doctor', 1, unixepoch());

CREATE TABLE doctor_hours (
  id INTEGER PRIMARY KEY,
  doctor_id INTEGER NOT NULL REFERENCES doctor (id) ON DELETE CASCADE,
  weekday TEXT NOT NULL CHECK (weekday IN ('sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri')),
  opens TEXT NOT NULL CHECK (opens GLOB '[0-2][0-9]:[0-5][0-9]'),
  closes TEXT NOT NULL CHECK (closes GLOB '[0-2][0-9]:[0-5][0-9]' AND closes > opens),
  slot_minutes INTEGER NOT NULL CHECK (slot_minutes BETWEEN 5 AND 240)
) STRICT;
CREATE INDEX doctor_hours_doctor ON doctor_hours (doctor_id, weekday);

-- Patient records (R59 to R64). No medical content here (R60).
CREATE TABLE patient (
  id INTEGER PRIMARY KEY,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  father_name TEXT NOT NULL DEFAULT '',
  national_code TEXT CHECK (national_code IS NULL OR national_code GLOB '[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]'),
  passport_no TEXT,
  nationality TEXT NOT NULL DEFAULT '',
  birth_date TEXT CHECK (birth_date IS NULL OR birth_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  sex TEXT CHECK (sex IS NULL OR sex IN ('female', 'male')),
  mobile TEXT,
  landline TEXT,
  email TEXT CHECK (email IS NULL OR email = lower(email)),
  province TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  postal_code TEXT NOT NULL DEFAULT '',
  em_name TEXT NOT NULL DEFAULT '',
  em_rel TEXT NOT NULL DEFAULT '',
  em_tel TEXT,
  insurer TEXT NOT NULL DEFAULT '',
  insurance_no TEXT NOT NULL DEFAULT '',
  supp_insurer TEXT NOT NULL DEFAULT '',
  supp_no TEXT NOT NULL DEFAULT '',
  lang TEXT CHECK (lang IS NULL OR lang IN ('fa', 'en', 'ar', 'tg')),
  referral_source TEXT,
  referral_name TEXT NOT NULL DEFAULT '',
  verified INTEGER NOT NULL DEFAULT 0 CHECK (verified IN (0, 1)),
  possible_duplicate INTEGER NOT NULL DEFAULT 0 CHECK (possible_duplicate IN (0, 1)),
  consent_at INTEGER,
  consent_by INTEGER REFERENCES login (id),
  pathway_stage TEXT NOT NULL DEFAULT 'none' CHECK (pathway_stage IN ('none', 'consultation', 'recommended', 'surgery_booked', 'operated', 'follow_up_done')),
  archived_at INTEGER,
  merged_into INTEGER REFERENCES patient (id),
  created_at INTEGER NOT NULL,
  created_by INTEGER REFERENCES login (id),
  acting_admin INTEGER REFERENCES login (id)
) STRICT;
CREATE INDEX patient_name_key ON patient (name_key);
CREATE INDEX patient_mobile ON patient (mobile);
CREATE INDEX patient_email ON patient (email);
CREATE INDEX patient_national_code ON patient (national_code);
CREATE INDEX patient_passport ON patient (passport_no);

-- Every patient number ever issued, to a record or to a guardian-only login (D38). Never reused.
CREATE TABLE issued_number (
  number TEXT PRIMARY KEY CHECK (number GLOB '[1-9][0-9][0-9][0-9][0-9][0-9][0-9]'),
  patient_id INTEGER REFERENCES patient (id),
  login_id INTEGER REFERENCES login (id),
  issued_at INTEGER NOT NULL,
  CHECK (patient_id IS NOT NULL OR login_id IS NOT NULL)
) STRICT;
CREATE INDEX issued_number_patient ON issued_number (patient_id);

-- Logins and records (R65, answer 13): a unique pair, at most one self link per login.
CREATE TABLE login_patient (
  id INTEGER PRIMARY KEY,
  login_id INTEGER NOT NULL REFERENCES login (id),
  patient_id INTEGER NOT NULL REFERENCES patient (id),
  relationship TEXT NOT NULL CHECK (relationship IN ('self', 'mother', 'father', 'guardian', 'spouse', 'child', 'other')),
  created_at INTEGER NOT NULL,
  created_by INTEGER REFERENCES login (id),
  acting_admin INTEGER REFERENCES login (id),
  UNIQUE (login_id, patient_id)
) STRICT;
CREATE UNIQUE INDEX login_patient_one_self ON login_patient (login_id) WHERE relationship = 'self';
CREATE INDEX login_patient_patient ON login_patient (patient_id);

-- Bookings (D36, D39, R71, R91, R92): nullable columns; booking.status keeps its two values.
ALTER TABLE booking ADD COLUMN doctor_id INTEGER REFERENCES doctor (id);
ALTER TABLE booking ADD COLUMN patient_id INTEGER REFERENCES patient (id);
ALTER TABLE booking ADD COLUMN visit_state TEXT CHECK (visit_state IS NULL OR visit_state IN ('arrived', 'in_exam', 'seen', 'no_show'));
ALTER TABLE booking ADD COLUMN arrived_at INTEGER;
ALTER TABLE booking ADD COLUMN in_exam_at INTEGER;
ALTER TABLE booking ADD COLUMN seen_at INTEGER;
ALTER TABLE booking ADD COLUMN patient_number_hint TEXT;
ALTER TABLE booking ADD COLUMN surgery_hint TEXT CHECK (surgery_hint IS NULL OR surgery_hint IN ('yes', 'no', 'unsure'));
ALTER TABLE booking ADD COLUMN referral_name TEXT;
ALTER TABLE booking ADD COLUMN booked_by INTEGER REFERENCES login (id);
UPDATE booking SET doctor_id = 1;
DROP INDEX booking_one_per_time;
CREATE UNIQUE INDEX booking_one_per_doctor_time ON booking (doctor_id, starts_at) WHERE status = 'booked';
CREATE INDEX booking_patient ON booking (patient_id, starts_at);

-- Closures: an optional doctor; none means the whole office, as before.
ALTER TABLE closure ADD COLUMN doctor_id INTEGER REFERENCES doctor (id);

-- Sessions (R55, R58, D41). Every cr-7 session ends: staff sign in again (P5). Their one-shot
-- notices go with them (ON DELETE CASCADE).
DELETE FROM session;
ALTER TABLE session ADD COLUMN current_patient INTEGER REFERENCES patient (id);
ALTER TABLE session ADD COLUMN acting_as INTEGER REFERENCES login (id);
ALTER TABLE session ADD COLUMN acting_reason TEXT;
ALTER TABLE session ADD COLUMN acting_since INTEGER;
CREATE INDEX session_created ON session (created_at);

-- The one-shot notice of the session's next page (P12, PortalChromeVM.notice), now with the
-- portal's notices beside cr-7's two. Empty after the sessions above ended.
DROP TABLE staff_notice;
CREATE TABLE staff_notice (
  session_id INTEGER PRIMARY KEY REFERENCES session (id) ON DELETE CASCADE,
  notice TEXT NOT NULL CHECK (notice IN ('corrected', 'deleted', 'password_changed', 'cancelled', 'sent', 'change_sent', 'person_added', 'booked', 'thanks', 'checked_in', 'state_set', 'payment_saved', 'fee_saved', 'saved', 'verified', 'linked', 'unlinked', 'request_sent', 'decided', 'merged', 'archived', 'restored', 'act_ended', 'login_disabled', 'login_enabled', 'hours_saved'))
) STRICT;

-- Notes, messages and the conversation (R73 to R78).
CREATE TABLE note (
  id INTEGER PRIMARY KEY,
  patient_id INTEGER NOT NULL REFERENCES patient (id),
  kind TEXT NOT NULL CHECK (kind IN ('general', 'private')),
  heading TEXT NOT NULL DEFAULT '',
  text TEXT NOT NULL,
  author INTEGER NOT NULL REFERENCES login (id),
  acting_admin INTEGER REFERENCES login (id),
  created_at INTEGER NOT NULL,
  edited_at INTEGER,
  withdrawn_at INTEGER,
  shared_at INTEGER,
  shared_by INTEGER REFERENCES login (id)
) STRICT;
CREATE INDEX note_patient ON note (patient_id, kind, created_at);
CREATE INDEX note_author ON note (author);

CREATE TABLE staff_message (
  id INTEGER PRIMARY KEY,
  thread_id INTEGER REFERENCES staff_message (id),
  patient_id INTEGER REFERENCES patient (id),
  sender INTEGER NOT NULL REFERENCES login (id),
  acting_admin INTEGER REFERENCES login (id),
  addressee INTEGER REFERENCES login (id),
  text TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  edited_at INTEGER,
  withdrawn_at INTEGER
) STRICT;
CREATE INDEX staff_message_thread ON staff_message (thread_id, created_at);
CREATE INDEX staff_message_sender ON staff_message (sender, created_at);
CREATE INDEX staff_message_addressee ON staff_message (addressee, created_at);
CREATE INDEX staff_message_patient ON staff_message (patient_id);

CREATE TABLE message_read (
  message_id INTEGER NOT NULL REFERENCES staff_message (id),
  login_id INTEGER NOT NULL REFERENCES login (id),
  read_at INTEGER NOT NULL,
  PRIMARY KEY (message_id, login_id)
) STRICT;

CREATE TABLE patient_message (
  id INTEGER PRIMARY KEY,
  patient_id INTEGER NOT NULL REFERENCES patient (id),
  author INTEGER NOT NULL REFERENCES login (id),
  acting_admin INTEGER REFERENCES login (id),
  is_question INTEGER NOT NULL DEFAULT 0 CHECK (is_question IN (0, 1)),
  text TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  staff_read_at INTEGER,
  edited_at INTEGER,
  withdrawn_at INTEGER
) STRICT;
CREATE INDEX patient_message_patient ON patient_message (patient_id, created_at);

-- Every earlier version of an edited entry (R75, R79). Append-only (D37).
CREATE TABLE entry_version (
  id INTEGER PRIMARY KEY,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('note', 'staff_message', 'patient_message', 'payment')),
  entry_id INTEGER NOT NULL,
  version INTEGER NOT NULL CHECK (version >= 1),
  text TEXT NOT NULL,
  edited_at INTEGER NOT NULL,
  editor INTEGER NOT NULL REFERENCES login (id),
  acting_admin INTEGER REFERENCES login (id),
  UNIQUE (entry_type, entry_id, version)
) STRICT;

-- Payments and fee adjustments (cr-8-7, R79, R80). Money is whole toman (P17).
CREATE TABLE payment (
  id INTEGER PRIMARY KEY,
  booking_id INTEGER NOT NULL UNIQUE REFERENCES booking (id),
  state TEXT NOT NULL CHECK (state IN ('paid', 'part', 'unpaid')),
  amount INTEGER CHECK (amount IS NULL OR amount >= 0),
  method TEXT CHECK (method IS NULL OR method IN ('cash', 'card_machine', 'card_to_card', 'other')),
  receipt TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  author INTEGER NOT NULL REFERENCES login (id),
  acting_admin INTEGER REFERENCES login (id),
  created_at INTEGER NOT NULL,
  edited_at INTEGER
) STRICT;

CREATE TABLE fee_adjustment (
  id INTEGER PRIMARY KEY,
  booking_id INTEGER NOT NULL UNIQUE REFERENCES booking (id),
  kind TEXT NOT NULL CHECK (kind IN ('free', 'adjust')),
  amount INTEGER CHECK (amount IS NULL OR amount >= 0),
  percent INTEGER CHECK (percent IS NULL OR percent BETWEEN 0 AND 100),
  reason TEXT NOT NULL,
  author INTEGER NOT NULL REFERENCES login (id),
  acting_admin INTEGER REFERENCES login (id),
  created_at INTEGER NOT NULL
) STRICT;

-- Requests to the admin and patients' change requests (cr-8-8, R81 to R83).
CREATE TABLE admin_request (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('general', 'archive', 'delete', 'merge', 'detail_change')),
  raised_by INTEGER NOT NULL REFERENCES login (id),
  acting_admin INTEGER REFERENCES login (id),
  patient_id INTEGER REFERENCES patient (id),
  other_patient_id INTEGER REFERENCES patient (id),
  reason TEXT NOT NULL DEFAULT '',
  proposed TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'declined')),
  reply TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  decided_at INTEGER,
  decided_by INTEGER REFERENCES login (id)
) STRICT;
CREATE INDEX admin_request_status ON admin_request (status, kind, created_at);
CREATE INDEX admin_request_raised ON admin_request (raised_by, created_at);

CREATE TABLE admin_request_event (
  id INTEGER PRIMARY KEY,
  request_id INTEGER NOT NULL REFERENCES admin_request (id),
  action TEXT NOT NULL,
  author INTEGER NOT NULL REFERENCES login (id),
  acting_admin INTEGER REFERENCES login (id),
  at INTEGER NOT NULL
) STRICT;
CREATE INDEX admin_request_event_request ON admin_request_event (request_id, at);

-- The surgical pathway, follow-ups and satisfaction (cr-8-12, R93 to R96).
CREATE TABLE pathway_event (
  id INTEGER PRIMARY KEY,
  patient_id INTEGER NOT NULL REFERENCES patient (id),
  stage TEXT NOT NULL CHECK (stage IN ('none', 'consultation', 'recommended', 'surgery_booked', 'operated', 'follow_up_done')),
  surgery_date TEXT CHECK (surgery_date IS NULL OR surgery_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  place_key TEXT,
  procedure TEXT NOT NULL DEFAULT '',
  at INTEGER NOT NULL,
  author INTEGER NOT NULL REFERENCES login (id),
  acting_admin INTEGER REFERENCES login (id)
) STRICT;
CREATE INDEX pathway_event_patient ON pathway_event (patient_id, at);

CREATE TABLE follow_up (
  id INTEGER PRIMARY KEY,
  patient_id INTEGER NOT NULL REFERENCES patient (id),
  kind TEXT NOT NULL CHECK (kind IN ('post_op', 'requested')),
  due_on TEXT NOT NULL CHECK (due_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  booking_id INTEGER REFERENCES booking (id),
  created_at INTEGER NOT NULL,
  created_by INTEGER NOT NULL REFERENCES login (id),
  acting_admin INTEGER REFERENCES login (id)
) STRICT;
CREATE INDEX follow_up_due ON follow_up (booking_id, due_on);
CREATE INDEX follow_up_patient ON follow_up (patient_id);

CREATE TABLE satisfaction (
  id INTEGER PRIMARY KEY,
  booking_id INTEGER NOT NULL UNIQUE REFERENCES booking (id),
  doctor_id INTEGER NOT NULL REFERENCES doctor (id),
  answer TEXT NOT NULL CHECK (answer IN ('good', 'could_be_better', 'poor')),
  comment TEXT NOT NULL DEFAULT '',
  at INTEGER NOT NULL
) STRICT;

-- The audit log (R88, D37): names of fields, never values. No foreign keys, so a line outlives
-- what it names. actor is null for a sign-in with an unknown login.
CREATE TABLE audit (
  id INTEGER PRIMARY KEY,
  at INTEGER NOT NULL,
  actor INTEGER,
  acting_admin INTEGER,
  action TEXT NOT NULL,
  patient_id INTEGER,
  target_login INTEGER,
  fields TEXT NOT NULL DEFAULT ''
) STRICT;
CREATE INDEX audit_at ON audit (at);
CREATE INDEX audit_actor ON audit (actor, at);
CREATE INDEX audit_patient ON audit (patient_id, at);
CREATE INDEX audit_action ON audit (action, at);

-- Append-only (D37): no Worker path, a bug included, can change or delete these rows.
CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit BEGIN SELECT RAISE(ABORT, 'audit is append-only'); END;
CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit BEGIN SELECT RAISE(ABORT, 'audit is append-only'); END;
CREATE TRIGGER entry_version_no_update BEFORE UPDATE ON entry_version BEGIN SELECT RAISE(ABORT, 'entry_version is append-only'); END;
CREATE TRIGGER entry_version_no_delete BEFORE DELETE ON entry_version BEGIN SELECT RAISE(ABORT, 'entry_version is append-only'); END;

-- Attempts live a day; made again with the new kinds (R52 sign-up, one-time password issue).
DROP TABLE attempt;
CREATE TABLE attempt (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('check', 'sign-in', 'booking', 'request', 'signup', 'otp')),
  subject TEXT NOT NULL,
  at INTEGER NOT NULL
) STRICT;
CREATE INDEX attempt_subject ON attempt (kind, subject, at);
CREATE INDEX attempt_at ON attempt (at);
