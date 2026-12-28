-- cr-11-T103 (architecture 3.11, section 4; D58, D59; openapi.yaml P12, Q20, Q21). The online
-- services' switches, opened days, the mark on a visit and the longer list of notices.

-- One row for each service, place and language; no row means on. Which rows and languages exist
-- is SWITCH_ROWS of @clinic/shared, so none is listed here.
CREATE TABLE site_switch (
  feature TEXT NOT NULL,
  place TEXT NOT NULL,
  lang TEXT NOT NULL,
  is_on INTEGER NOT NULL CHECK (is_on IN (0, 1)),
  changed_at INTEGER NOT NULL,
  changed_by INTEGER NOT NULL REFERENCES login (id),
  acting_admin INTEGER REFERENCES login (id),
  PRIMARY KEY (feature, place, lang)
) STRICT;

-- A day opened for one calendar, in place of its weekly hours. `date` is the Tehran day.
CREATE TABLE opening (
  id INTEGER PRIMARY KEY,
  doctor_id INTEGER NOT NULL REFERENCES doctor (id) ON DELETE CASCADE,
  date TEXT NOT NULL CHECK (date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  opens TEXT NOT NULL CHECK (opens GLOB '[0-2][0-9]:[0-5][0-9]'),
  closes TEXT NOT NULL CHECK (closes GLOB '[0-2][0-9]:[0-5][0-9]' AND closes > opens),
  note TEXT NOT NULL DEFAULT '',
  created_by INTEGER NOT NULL REFERENCES login (id),
  acting_admin INTEGER REFERENCES login (id),
  created_at INTEGER NOT NULL
) STRICT;
CREATE UNIQUE INDEX opening_doctor_date ON opening (doctor_id, date);

-- The closure a visit cannot take place because of. Reopening the day removes the mark.
ALTER TABLE booking ADD COLUMN closure_id INTEGER REFERENCES closure (id) ON DELETE SET NULL;
CREATE INDEX booking_closure ON booking (closure_id) WHERE closure_id IS NOT NULL;

-- Every notice word, and the visit a notice speaks of. Made again, as in 0014 and 0016.
DROP TABLE staff_notice;
CREATE TABLE staff_notice (
  session_id INTEGER PRIMARY KEY REFERENCES session (id) ON DELETE CASCADE,
  notice TEXT NOT NULL CHECK (notice IN ('corrected', 'deleted', 'password_changed', 'cancelled', 'sent', 'change_sent', 'person_added', 'booked', 'thanks', 'checked_in', 'state_set', 'payment_saved', 'fee_saved', 'saved', 'verified', 'linked', 'unlinked', 'request_sent', 'decided', 'merged', 'archived', 'restored', 'act_ended', 'login_disabled', 'login_enabled', 'hours_saved', 'account_linked', 'erase_asked', 'erased', 'email_set', 'email_added', 'email_record_only', 'day_closed', 'day_opened', 'day_reopened', 'opening_removed', 'visit_moved', 'visit_unlinked', 'visit_relinked', 'switches_saved')),
  booking_id INTEGER REFERENCES booking (id) ON DELETE SET NULL
) STRICT;

-- (cr-11-T15, R61) The similar step also matches the English spelling.
CREATE INDEX patient_name_key_en ON patient (name_key_en);
