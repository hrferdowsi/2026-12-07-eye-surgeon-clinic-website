-- cr-8, build cycle 15 (bug cr-8-sit9-performance-1; architecture section 8, "a few indexed D1
-- queries"): the follow-ups list (`followUpsDue`) reads the open follow-ups in due order and
-- stops at 50, instead of reading every follow-up that is not cleared.
CREATE INDEX follow_up_open_due ON follow_up (due_on, id) WHERE cleared_at IS NULL;
