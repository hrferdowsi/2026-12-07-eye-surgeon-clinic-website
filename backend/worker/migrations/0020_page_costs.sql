-- cr-11-T164 (BA-109, standards 13h): the conversation list and the erase page read few rows.
-- Only a column, indexes and a trigger are added and no row goes, so the previous Worker runs on
-- this schema. `; END;` stays on one line: the tests and the bench split a file at each `;` that
-- ends a line.

-- A thread's first message holds the time of the thread's latest message, so that a page of the
-- list reads its threads in order from one index instead of working out every thread's latest.
-- Null on a reply. Replies are only deleted with their whole thread (a deletion of a patient's
-- information), so no delete needs to move it.
ALTER TABLE staff_message ADD COLUMN last_at INTEGER;
CREATE TRIGGER staff_message_last AFTER INSERT ON staff_message BEGIN
  UPDATE staff_message SET last_at = max(coalesce(last_at, NEW.created_at), NEW.created_at)
  WHERE id = coalesce(NEW.thread_id, NEW.id); END;
UPDATE staff_message SET last_at =
  (SELECT max(m.created_at) FROM staff_message m
     WHERE coalesce(m.thread_id, m.id) = +staff_message.id)
  WHERE thread_id IS NULL;
CREATE INDEX staff_thread_latest ON staff_message (last_at, id) WHERE thread_id IS NULL;

-- The erase page: the records merged into one, and what carries its phone or email, are found
-- without reading every record, request or unlinked booking.
CREATE INDEX patient_merged_into ON patient (merged_into) WHERE merged_into IS NOT NULL;
CREATE INDEX request_booking ON request (booking_id) WHERE booking_id IS NOT NULL;
CREATE INDEX booking_email ON booking (email) WHERE email IS NOT NULL;
