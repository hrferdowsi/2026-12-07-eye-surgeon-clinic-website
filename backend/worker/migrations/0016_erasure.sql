-- cr-11-T43 (R103, D51; architecture 3.10 Deleting, Migrations). Deleting a patient's
-- information: only columns and a table are added, so the previous Worker runs on this schema.

-- The record of an erasure: how it was asked, when, by whom and how far it went. No name.
CREATE TABLE patient_erasure (
  patient_id INTEGER PRIMARY KEY REFERENCES patient (id),
  scope TEXT NOT NULL CHECK (scope IN ('sealed', 'all')),
  asked_by TEXT NOT NULL CHECK (asked_by IN ('phone', 'desk', 'portal')),
  at INTEGER NOT NULL,
  author INTEGER NOT NULL REFERENCES login (id)
) STRICT;

-- A sealed record also has deleted_at, so every read that leaves deleted ones out leaves it out.
ALTER TABLE patient ADD COLUMN sealed_at INTEGER;
ALTER TABLE admin_request ADD COLUMN erase INTEGER NOT NULL DEFAULT 0 CHECK (erase IN (0, 1));

-- Earlier versions stay append-only (D37): no update ever, and a delete only for an entry of a
-- record erased with scope 'all'. The entry is looked up in its own table, so a version must be
-- deleted while that entry (and, for a payment, its visit) still names the record.
DROP TRIGGER entry_version_no_delete;
CREATE TRIGGER entry_version_no_delete BEFORE DELETE ON entry_version
  WHEN NOT EXISTS (SELECT 1 FROM patient_erasure e WHERE e.scope = 'all' AND e.patient_id = CASE OLD.entry_type
    WHEN 'note' THEN (SELECT patient_id FROM note WHERE id = OLD.entry_id)
    WHEN 'patient_message' THEN (SELECT patient_id FROM patient_message WHERE id = OLD.entry_id)
    WHEN 'staff_message' THEN (SELECT coalesce(m.patient_id, r.patient_id) FROM staff_message m
      LEFT JOIN staff_message r ON r.id = m.thread_id WHERE m.id = OLD.entry_id)
    WHEN 'payment' THEN (SELECT b.patient_id FROM payment p JOIN booking b ON b.id = p.booking_id
      WHERE p.id = OLD.entry_id)
  END)
  BEGIN SELECT RAISE(ABORT, 'entry_version is append-only'); END;

-- The one-shot notices of cr-11's erasure and email actions. A CHECK cannot be altered, so the
-- table is made again, as in 0014; its rows live for one request, none is copied.
DROP TABLE staff_notice;
CREATE TABLE staff_notice (
  session_id INTEGER PRIMARY KEY REFERENCES session (id) ON DELETE CASCADE,
  notice TEXT NOT NULL CHECK (notice IN ('corrected', 'deleted', 'password_changed', 'cancelled', 'sent', 'change_sent', 'person_added', 'booked', 'thanks', 'checked_in', 'state_set', 'payment_saved', 'fee_saved', 'saved', 'verified', 'linked', 'unlinked', 'request_sent', 'decided', 'merged', 'archived', 'restored', 'act_ended', 'login_disabled', 'login_enabled', 'hours_saved', 'account_linked', 'erase_asked', 'erased', 'email_set', 'email_added', 'email_record_only'))
) STRICT;
