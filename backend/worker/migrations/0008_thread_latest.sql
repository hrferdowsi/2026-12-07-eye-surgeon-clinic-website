-- cr-8, build cycle 14 (bug cr-8-sit8-performance-1; architecture sections 2 and 8, "a few indexed
-- D1 queries"): a staff message's thread is `coalesce(thread_id, id)`. This index finds a thread's
-- messages and its latest one in one seek, so the messages page reads about one index entry per
-- thread instead of the whole table once per thread. Numbered 0008 on fix/cr-8-c14-backend; the
-- records migration of cr-8-T34 follows it as 0009.
CREATE INDEX staff_message_root ON staff_message (coalesce(thread_id, id), created_at);
