-- cr-8, build cycle 14: the admin's record actions (cr-8-T34; R63, R64; BA-55, BA-56) and four
-- indexes. Numbered 0009 because 0008 (staff_message_root, bug cr-8-sit8-performance-1) is on
-- fix/cr-8-c14-backend; this branch starts from it.

-- Change request admin-delete-tombstone (contract 1.16.0): delete erases the record in place.
-- Every read that leaves out merged records also leaves out deleted ones.
ALTER TABLE patient ADD COLUMN deleted_at INTEGER;

-- Change request merge-keeps-number: a number re-pointed by a merge is an alias from then on;
-- a record's own number is the first issued to it with no alias_since. Numbers that are already
-- aliases (any but the first issued to their record) are marked so, keeping what is shown.
ALTER TABLE issued_number ADD COLUMN alias_since INTEGER;
UPDATE issued_number SET alias_since = issued_at
  WHERE patient_id IS NOT NULL
    AND rowid <> (SELECT n.rowid FROM issued_number n WHERE n.patient_id = issued_number.patient_id
      ORDER BY n.issued_at, n.rowid LIMIT 1);

-- The admin's reason for archive, restore and delete (R64), written in the same batch as the
-- action. The admin's own words, never a patient's data; not in the audit line.
CREATE TABLE record_action (
  id INTEGER PRIMARY KEY,
  patient_id INTEGER NOT NULL REFERENCES patient (id),
  action TEXT NOT NULL CHECK (action IN ('archive', 'restore', 'delete')),
  reason TEXT NOT NULL DEFAULT '' CHECK (length(reason) <= 300),
  at INTEGER NOT NULL,
  author INTEGER NOT NULL REFERENCES login (id),
  acting_admin INTEGER REFERENCES login (id)
) STRICT;
CREATE INDEX record_action_patient ON record_action (patient_id, at);

-- Bug cr-8-sit8-performance-3: staff-written lines of a conversation are read by staff when
-- written, so the unread index holds only patients' unread replies; the admin's request list
-- reads newest first from an index.
UPDATE patient_message SET staff_read_at = created_at
  WHERE staff_read_at IS NULL AND author IN (SELECT id FROM login WHERE role <> 'patient');
DROP INDEX patient_message_unread;
CREATE INDEX patient_message_unread ON patient_message (created_at)
  WHERE staff_read_at IS NULL AND withdrawn_at IS NULL;
CREATE INDEX admin_request_created ON admin_request (created_at, id);

-- Bug cr-8-sit3-performance-1: the "act as" page reads patients in order of their last sign-in
-- from this index, so it reads close to the 50 it shows.
CREATE INDEX login_actable ON login (status, role, last_sign_in_at DESC);
