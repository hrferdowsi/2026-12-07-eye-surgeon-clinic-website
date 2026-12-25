-- cr-8, build cycle 16 (bug cr-8-sit10-performance-1; architecture section 8, "a few indexed D1
-- queries"): the header counts of every staff page (chromeCounts) read rows in proportion to what
-- the badges count, not to every message ever sent.

-- A staff message waiting to be read by one staff login: written with the message (to its
-- addressee, or to every staff login when it is to all staff; never to its sender) and deleted
-- when that login opens the thread. The unread count and each thread's unread mark read these
-- rows; message_read still records when a message was read.
CREATE TABLE staff_unread (
  login_id INTEGER NOT NULL REFERENCES login (id),
  message_id INTEGER NOT NULL REFERENCES staff_message (id),
  PRIMARY KEY (login_id, message_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX staff_unread_message ON staff_unread (message_id);

-- What is unread today, as the earlier rule computed it.
INSERT OR IGNORE INTO staff_unread (login_id, message_id)
  SELECT l.id, m.id FROM staff_message m
  JOIN login l ON l.id = m.addressee OR (m.addressee IS NULL AND l.role <> 'patient')
  WHERE l.id <> m.sender
    AND NOT EXISTS (SELECT 1 FROM message_read r WHERE r.message_id = m.id AND r.login_id = l.id);

-- Follow-ups due with no booking: only the open, unbooked ones, in due order.
CREATE INDEX follow_up_badge ON follow_up (due_on) WHERE cleared_at IS NULL AND booking_id IS NULL;
