-- cr-8, build cycle 7: the acting reason kept with its audit line, and two indexes.
--
-- act_reason (change request act-reason-audit; R58; openapi 1.11.0 `POST /staff/admin/act/`):
-- the admin's reason for acting, one row per `act_start` audit line, written in the same batch.
-- `audit` itself is never altered (D37; the scan refuses an ALTER of it). Append-only, as `audit`:
-- the triggers abort any change or delete. The reason is the admin's own words, 5 to 200 code
-- points (R58), never a patient's data.
CREATE TABLE act_reason (
  audit_id INTEGER PRIMARY KEY REFERENCES audit (id),
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 5 AND 200)
) STRICT;
CREATE TRIGGER act_reason_no_update BEFORE UPDATE ON act_reason BEGIN SELECT RAISE(ABORT, 'act_reason is append-only'); END;
CREATE TRIGGER act_reason_no_delete BEFORE DELETE ON act_reason BEGIN SELECT RAISE(ABORT, 'act_reason is append-only'); END;

-- cr-8-sit2-performance-1 (architecture 3.9 "indexed equality"): the similar-patient check and
-- the phone search match `mobile OR landline`; with both indexed SQLite uses MULTI-INDEX OR
-- instead of scanning every record.
CREATE INDEX patient_landline ON patient (landline);

-- cr-8-sit3-performance-2 (architecture section 8): a record's change requests, looked up by
-- record and kind (the portal's details pages) instead of scanning every request.
CREATE INDEX admin_request_patient ON admin_request (patient_id, kind, created_at);
