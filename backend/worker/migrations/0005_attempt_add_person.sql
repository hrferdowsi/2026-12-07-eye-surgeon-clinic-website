-- cr-8, build cycle 12 (bug cr-8-sit5-pen-01; openapi 1.14.0 `POST /{plang}/portal/people/new/`
-- 429): a per-client limit on adding a person in the portal, kind `add-person`. The kind CHECK
-- of `attempt` (migration 0003) is widened by rebuilding the table; its rows are kept.
CREATE TABLE attempt_new (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('check', 'sign-in', 'booking', 'request', 'signup', 'otp', 'add-person')),
  subject TEXT NOT NULL,
  at INTEGER NOT NULL
) STRICT;
INSERT INTO attempt_new (id, kind, subject, at) SELECT id, kind, subject, at FROM attempt;
DROP TABLE attempt;
ALTER TABLE attempt_new RENAME TO attempt;
CREATE INDEX attempt_subject ON attempt (kind, subject, at);
CREATE INDEX attempt_at ON attempt (at);
