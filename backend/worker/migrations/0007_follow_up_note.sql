-- cr-8, build cycle 13 (cr-8-T32; openapi `/{plang}/staff/patients/{pid}/path/next-step/`, R95):
-- the doctor's next check-up carries an optional line for the patient, and a follow-up that is
-- replaced or no longer wanted is cleared (kept, never deleted). Numbered 0007 because 0006 is on
-- fix/cr-8-c13-backend (#105); it does not depend on 0006 and applies after it.
ALTER TABLE follow_up ADD COLUMN note TEXT NOT NULL DEFAULT '';
ALTER TABLE follow_up ADD COLUMN cleared_at INTEGER;
