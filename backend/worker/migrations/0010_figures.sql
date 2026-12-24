-- cr-8, build cycle 14 (cr-8-T39 part 2; R85, R97; architecture section 8, "a few indexed D1
-- queries"): the admin's figures read each table by the period's dates. These indexes keep each
-- aggregate to the rows of the period instead of a scan of the table.
CREATE INDEX patient_created ON patient (created_at);
CREATE INDEX payment_created ON payment (created_at);
CREATE INDEX satisfaction_at ON satisfaction (at);
CREATE INDEX pathway_event_stage ON pathway_event (stage, at);
CREATE INDEX follow_up_due_on ON follow_up (due_on);
