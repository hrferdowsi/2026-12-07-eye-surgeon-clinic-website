-- cr-11-T36 (R102, BA-109): `patient.last_message_at` (0015) is what the conversation list is read
-- by. Triggers keep it, so that every write of a conversation line keeps it, a merge included.
-- Only triggers are added: the previous Worker runs on this schema. `; END;` stays on one line:
-- the tests and the bench split a file at each `;` that ends a line.
CREATE TRIGGER patient_message_latest AFTER INSERT ON patient_message BEGIN
  UPDATE patient SET last_message_at = NEW.created_at
  WHERE id = NEW.patient_id AND coalesce(last_message_at, 0) < NEW.created_at; END;
CREATE TRIGGER patient_message_moved AFTER UPDATE OF patient_id ON patient_message BEGIN
  UPDATE patient SET last_message_at = NEW.created_at
  WHERE id = NEW.patient_id AND coalesce(last_message_at, 0) < NEW.created_at; END;

-- Lines written since 0015 filled the column.
UPDATE patient SET last_message_at =
  (SELECT max(m.created_at) FROM patient_message m WHERE m.patient_id = patient.id);
