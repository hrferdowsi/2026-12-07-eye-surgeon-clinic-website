-- The one-shot staff notice (cr-7-T4; changes/cr-7/plan.md section 1, "CSRF and sessions";
-- architecture section 4): after a correction or a deletion the session's next staff page shows
-- `done` once. The Node server holds it in its process; Worker isolates share no memory, so it
-- lives here, one row per session at most, written by the change and taken by the next staff GET
-- with DELETE ... RETURNING. It goes with its session (ON DELETE CASCADE). The Worker's only table
-- that the Node schema does not have (the schema guard's one declared exception).

CREATE TABLE staff_notice (
  session_id INTEGER PRIMARY KEY REFERENCES session (id) ON DELETE CASCADE,
  notice TEXT NOT NULL CHECK (notice IN ('corrected', 'deleted'))
) STRICT;
