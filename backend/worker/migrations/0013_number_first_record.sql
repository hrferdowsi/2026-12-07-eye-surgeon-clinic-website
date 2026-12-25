-- cr-8, test fix round 1 (cr-8-T44, bug cr-8-sit11-functional-4; R63, BA-55 "The audit log has
-- both numbers"; R88): a merge re-points the merged record's numbers to the kept record, so the
-- audit view could no longer say which number a line about the merged record was written under.
-- `first_patient_id` keeps the record a number belonged to before its first merge (null: it has
-- never moved). The audit view reads a line's number, and the filter by number, through
-- coalesce(first_patient_id, patient_id).
ALTER TABLE issued_number ADD COLUMN first_patient_id INTEGER REFERENCES patient (id);

-- Earlier merges: a number moved by a merge has alias_since = the merge's time, and the merged
-- record's own audit line (`patient_merge`, written after the kept record's line in the same
-- batch) has that time. Two merges in the same second cannot be told apart; test data only so far.
UPDATE issued_number SET first_patient_id = (
    SELECT a.patient_id FROM audit a JOIN patient p ON p.id = a.patient_id
    WHERE a.action = 'patient_merge' AND a.at = issued_number.alias_since
      AND p.merged_into IS NOT NULL
    ORDER BY a.id DESC LIMIT 1)
  WHERE alias_since IS NOT NULL AND first_patient_id IS NULL;

CREATE INDEX issued_number_first ON issued_number (coalesce(first_patient_id, patient_id));
