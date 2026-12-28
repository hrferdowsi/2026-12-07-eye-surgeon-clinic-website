-- cr-11-T3 (R2b, R20b, R60, BA-93, BA-114 h; openapi.yaml Q1, Q15, Q17; architecture 3.10 Names,
-- Phones, Migrations). Columns, indexes and triggers are only added: the old name columns stay one
-- release, and the previous Worker runs on this schema. Text outside ASCII is written as char(n).

ALTER TABLE booking ADD COLUMN first_name TEXT NOT NULL DEFAULT '';
ALTER TABLE booking ADD COLUMN last_name TEXT NOT NULL DEFAULT '';
ALTER TABLE booking ADD COLUMN first_name_en TEXT NOT NULL DEFAULT '';
ALTER TABLE booking ADD COLUMN last_name_en TEXT NOT NULL DEFAULT '';
ALTER TABLE booking ADD COLUMN name_check INTEGER NOT NULL DEFAULT 0 CHECK (name_check IN (0, 1));
ALTER TABLE booking ADD COLUMN phone_cc TEXT;
ALTER TABLE request ADD COLUMN first_name TEXT NOT NULL DEFAULT '';
ALTER TABLE request ADD COLUMN last_name TEXT NOT NULL DEFAULT '';
ALTER TABLE request ADD COLUMN first_name_en TEXT NOT NULL DEFAULT '';
ALTER TABLE request ADD COLUMN last_name_en TEXT NOT NULL DEFAULT '';
ALTER TABLE request ADD COLUMN name_check INTEGER NOT NULL DEFAULT 0 CHECK (name_check IN (0, 1));
ALTER TABLE request ADD COLUMN phone_cc TEXT;
ALTER TABLE booking ADD COLUMN email TEXT CHECK (email IS NULL OR email = lower(email));
-- Null on a row no form set: read as doctor (openapi.yaml RequestForm).
ALTER TABLE request ADD COLUMN whom TEXT CHECK (whom IS NULL OR whom IN ('doctor', 'optometrist'));
ALTER TABLE patient ADD COLUMN first_name_en TEXT NOT NULL DEFAULT '';
ALTER TABLE patient ADD COLUMN last_name_en TEXT NOT NULL DEFAULT '';
ALTER TABLE patient ADD COLUMN name_key_en TEXT NOT NULL DEFAULT '';
ALTER TABLE patient ADD COLUMN em_first TEXT NOT NULL DEFAULT '';
ALTER TABLE patient ADD COLUMN em_last TEXT NOT NULL DEFAULT '';
ALTER TABLE patient ADD COLUMN name_check INTEGER NOT NULL DEFAULT 0 CHECK (name_check IN (0, 1));
ALTER TABLE patient ADD COLUMN mobile_cc TEXT;
ALTER TABLE patient ADD COLUMN landline_cc TEXT;
ALTER TABLE patient ADD COLUMN em_tel_cc TEXT;
ALTER TABLE patient ADD COLUMN consent_source TEXT CHECK (consent_source IS NULL OR consent_source IN ('booking', 'sign_up', 'first_sign_in', 'staff_form'));
ALTER TABLE patient ADD COLUMN last_message_at INTEGER;
ALTER TABLE login ADD COLUMN first_fa TEXT NOT NULL DEFAULT '';
ALTER TABLE login ADD COLUMN last_fa TEXT NOT NULL DEFAULT '';
ALTER TABLE login ADD COLUMN first_en TEXT NOT NULL DEFAULT '';
ALTER TABLE login ADD COLUMN last_en TEXT NOT NULL DEFAULT '';
ALTER TABLE login ADD COLUMN name_check INTEGER NOT NULL DEFAULT 0 CHECK (name_check IN (0, 1));
ALTER TABLE doctor ADD COLUMN first_fa TEXT NOT NULL DEFAULT '';
ALTER TABLE doctor ADD COLUMN last_fa TEXT NOT NULL DEFAULT '';
ALTER TABLE doctor ADD COLUMN first_en TEXT NOT NULL DEFAULT '';
ALTER TABLE doctor ADD COLUMN last_en TEXT NOT NULL DEFAULT '';
ALTER TABLE doctor ADD COLUMN name_check INTEGER NOT NULL DEFAULT 0 CHECK (name_check IN (0, 1));

-- Names stored as one text, split at the last space (one word is a first name), marked to be
-- checked. `first` first holds the whole name with its spaces reduced.
UPDATE booking SET first_name = trim(replace(replace(replace(replace(name, '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '));
UPDATE booking SET last_name = substr(first_name, length(rtrim(first_name, replace(first_name, ' ', ''))) + 1)
  WHERE instr(first_name, ' ') > 0;
UPDATE booking SET first_name = rtrim(substr(first_name, 1, length(first_name) - length(last_name))) WHERE last_name <> '';
UPDATE booking SET name_check = 1 WHERE first_name <> '';
UPDATE request SET first_name = trim(replace(replace(replace(replace(name, '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '));
UPDATE request SET last_name = substr(first_name, length(rtrim(first_name, replace(first_name, ' ', ''))) + 1)
  WHERE instr(first_name, ' ') > 0;
UPDATE request SET first_name = rtrim(substr(first_name, 1, length(first_name) - length(last_name))) WHERE last_name <> '';
UPDATE request SET name_check = 1 WHERE first_name <> '';
UPDATE patient SET em_first = trim(replace(replace(replace(replace(em_name, '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '));
UPDATE patient SET em_last = substr(em_first, length(rtrim(em_first, replace(em_first, ' ', ''))) + 1)
  WHERE instr(em_first, ' ') > 0;
UPDATE patient SET em_first = rtrim(substr(em_first, 1, length(em_first) - length(em_last))) WHERE em_last <> '';
UPDATE patient SET name_check = 1 WHERE em_first <> '';
-- Staff: the joined display text stays. A patient's login holds no name.
UPDATE login SET first_fa = trim(replace(replace(replace(replace(name_fa, '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' ')) WHERE role <> 'patient';
UPDATE login SET last_fa = substr(first_fa, length(rtrim(first_fa, replace(first_fa, ' ', ''))) + 1)
  WHERE instr(first_fa, ' ') > 0;
UPDATE login SET first_fa = rtrim(substr(first_fa, 1, length(first_fa) - length(last_fa))) WHERE last_fa <> '';
UPDATE login SET first_en = trim(replace(replace(replace(replace(name_en, '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' ')) WHERE role <> 'patient';
UPDATE login SET last_en = substr(first_en, length(rtrim(first_en, replace(first_en, ' ', ''))) + 1)
  WHERE instr(first_en, ' ') > 0;
UPDATE login SET first_en = rtrim(substr(first_en, 1, length(first_en) - length(last_en))) WHERE last_en <> '';
UPDATE login SET name_check = 1 WHERE first_fa <> '' OR first_en <> '';
UPDATE doctor SET first_fa = trim(replace(replace(replace(replace(name_fa, '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '));
UPDATE doctor SET last_fa = substr(first_fa, length(rtrim(first_fa, replace(first_fa, ' ', ''))) + 1)
  WHERE instr(first_fa, ' ') > 0;
UPDATE doctor SET first_fa = rtrim(substr(first_fa, 1, length(first_fa) - length(last_fa))) WHERE last_fa <> '';
UPDATE doctor SET first_en = trim(replace(replace(replace(replace(name_en, '  ', ' '), '  ', ' '), '  ', ' '), '  ', ' '));
UPDATE doctor SET last_en = substr(first_en, length(rtrim(first_en, replace(first_en, ' ', ''))) + 1)
  WHERE instr(first_en, ' ') > 0;
UPDATE doctor SET first_en = rtrim(substr(first_en, 1, length(first_en) - length(last_en))) WHERE last_en <> '';
UPDATE doctor SET name_check = 1 WHERE first_fa <> '' OR first_en <> '';

-- The loose name folds as nameKey of @clinic/shared does: alef with madda (1570) or hamza (1571,
-- 1573) to alef (1575), teh marbuta (1577) to heh (1607), waw with hamza (1572) to waw (1608),
-- and the superscript alef (1648) dropped. It can be run again.
UPDATE patient SET name_key = replace(replace(replace(replace(replace(replace(name_key,
  char(1570), char(1575)), char(1571), char(1575)), char(1573), char(1575)),
  char(1577), char(1607)), char(1572), char(1608)), char(1648), '');

-- The calling code of every stored number, as splitPhone of @clinic/shared derives it: the codes
-- in use (libphonenumber v9.0.46); none begins with another, so one at most fits.
CREATE TABLE migration_cc (cc TEXT PRIMARY KEY) STRICT;
INSERT INTO migration_cc (cc) VALUES
  ('1'), ('7'), ('20'), ('27'), ('30'), ('31'), ('32'), ('33'), ('34'), ('36'),
  ('39'), ('40'), ('41'), ('43'), ('44'), ('45'), ('46'), ('47'), ('48'), ('49'),
  ('51'), ('52'), ('53'), ('54'), ('55'), ('56'), ('57'), ('58'), ('60'), ('61'),
  ('62'), ('63'), ('64'), ('65'), ('66'), ('81'), ('82'), ('84'), ('86'), ('90'),
  ('91'), ('92'), ('93'), ('94'), ('95'), ('98'), ('211'), ('212'), ('213'), ('216'),
  ('218'), ('220'), ('221'), ('222'), ('223'), ('224'), ('225'), ('226'), ('227'), ('228'),
  ('229'), ('230'), ('231'), ('232'), ('233'), ('234'), ('235'), ('236'), ('237'), ('238'),
  ('239'), ('240'), ('241'), ('242'), ('243'), ('244'), ('245'), ('246'), ('247'), ('248'),
  ('249'), ('250'), ('251'), ('252'), ('253'), ('254'), ('255'), ('256'), ('257'), ('258'),
  ('260'), ('261'), ('262'), ('263'), ('264'), ('265'), ('266'), ('267'), ('268'), ('269'),
  ('290'), ('291'), ('297'), ('298'), ('299'), ('350'), ('351'), ('352'), ('353'), ('354'),
  ('355'), ('356'), ('357'), ('358'), ('359'), ('370'), ('371'), ('372'), ('373'), ('374'),
  ('375'), ('376'), ('377'), ('378'), ('380'), ('381'), ('382'), ('383'), ('385'), ('386'),
  ('387'), ('389'), ('420'), ('421'), ('423'), ('500'), ('501'), ('502'), ('503'), ('504'),
  ('505'), ('506'), ('507'), ('508'), ('509'), ('590'), ('591'), ('592'), ('593'), ('594'),
  ('595'), ('596'), ('597'), ('598'), ('599'), ('670'), ('672'), ('673'), ('674'), ('675'),
  ('676'), ('677'), ('678'), ('679'), ('680'), ('681'), ('682'), ('683'), ('685'), ('686'),
  ('687'), ('688'), ('689'), ('690'), ('691'), ('692'), ('800'), ('808'), ('850'), ('852'),
  ('853'), ('855'), ('856'), ('870'), ('878'), ('880'), ('881'), ('882'), ('883'), ('886'),
  ('888'), ('960'), ('961'), ('962'), ('963'), ('964'), ('965'), ('966'), ('967'), ('968'),
  ('970'), ('971'), ('972'), ('973'), ('974'), ('975'), ('976'), ('977'), ('979'), ('992'),
  ('993'), ('994'), ('995'), ('996'), ('998');
UPDATE booking SET phone_cc = (SELECT m.cc FROM migration_cc m
    WHERE m.cc IN (substr(booking.phone, 2, 1), substr(booking.phone, 2, 2), substr(booking.phone, 2, 3))
      AND length(booking.phone) > length(m.cc) + 1)
  WHERE phone GLOB '+[1-9]*' AND NOT substr(phone, 2) GLOB '*[^0-9]*' AND length(phone) <= 16;
UPDATE request SET phone_cc = (SELECT m.cc FROM migration_cc m
    WHERE m.cc IN (substr(request.phone, 2, 1), substr(request.phone, 2, 2), substr(request.phone, 2, 3))
      AND length(request.phone) > length(m.cc) + 1)
  WHERE phone GLOB '+[1-9]*' AND NOT substr(phone, 2) GLOB '*[^0-9]*' AND length(phone) <= 16;
UPDATE patient SET mobile_cc = (SELECT m.cc FROM migration_cc m
    WHERE m.cc IN (substr(patient.mobile, 2, 1), substr(patient.mobile, 2, 2), substr(patient.mobile, 2, 3))
      AND length(patient.mobile) > length(m.cc) + 1)
  WHERE mobile GLOB '+[1-9]*' AND NOT substr(mobile, 2) GLOB '*[^0-9]*' AND length(mobile) <= 16;
UPDATE patient SET landline_cc = (SELECT m.cc FROM migration_cc m
    WHERE m.cc IN (substr(patient.landline, 2, 1), substr(patient.landline, 2, 2), substr(patient.landline, 2, 3))
      AND length(patient.landline) > length(m.cc) + 1)
  WHERE landline GLOB '+[1-9]*' AND NOT substr(landline, 2) GLOB '*[^0-9]*' AND length(landline) <= 16;
UPDATE patient SET em_tel_cc = (SELECT m.cc FROM migration_cc m
    WHERE m.cc IN (substr(patient.em_tel, 2, 1), substr(patient.em_tel, 2, 2), substr(patient.em_tel, 2, 3))
      AND length(patient.em_tel) > length(m.cc) + 1)
  WHERE em_tel GLOB '+[1-9]*' AND NOT substr(em_tel, 2) GLOB '*[^0-9]*' AND length(em_tel) <= 16;
DROP TABLE migration_cc;

-- A code is refused when its number does not start with it. These are triggers and not a column
-- CHECK because the previous Worker changes a number without knowing the code column: a CHECK
-- would refuse that write. A number changed alone drops the code that no longer fits it.
CREATE TRIGGER booking_phone_cc_insert BEFORE INSERT ON booking
  WHEN NEW.phone_cc IS NOT NULL AND (NEW.phone_cc = '' OR NEW.phone_cc GLOB '*[^0-9]*' OR NEW.phone IS NULL OR substr(NEW.phone, 1, length(NEW.phone_cc) + 1) <> '+' || NEW.phone_cc)
  BEGIN SELECT RAISE(ABORT, 'phone_cc does not fit phone'); END;
CREATE TRIGGER booking_phone_cc_update BEFORE UPDATE OF phone_cc ON booking
  WHEN NEW.phone_cc IS NOT NULL AND (NEW.phone_cc = '' OR NEW.phone_cc GLOB '*[^0-9]*' OR NEW.phone IS NULL OR substr(NEW.phone, 1, length(NEW.phone_cc) + 1) <> '+' || NEW.phone_cc)
  BEGIN SELECT RAISE(ABORT, 'phone_cc does not fit phone'); END;
CREATE TRIGGER booking_phone_cc_stale AFTER UPDATE OF phone ON booking
  WHEN NEW.phone_cc IS NOT NULL AND (NEW.phone IS NULL OR substr(NEW.phone, 1, length(NEW.phone_cc) + 1) <> '+' || NEW.phone_cc)
  BEGIN UPDATE booking SET phone_cc = NULL WHERE id = NEW.id; END;
CREATE TRIGGER request_phone_cc_insert BEFORE INSERT ON request
  WHEN NEW.phone_cc IS NOT NULL AND (NEW.phone_cc = '' OR NEW.phone_cc GLOB '*[^0-9]*' OR NEW.phone IS NULL OR substr(NEW.phone, 1, length(NEW.phone_cc) + 1) <> '+' || NEW.phone_cc)
  BEGIN SELECT RAISE(ABORT, 'phone_cc does not fit phone'); END;
CREATE TRIGGER request_phone_cc_update BEFORE UPDATE OF phone_cc ON request
  WHEN NEW.phone_cc IS NOT NULL AND (NEW.phone_cc = '' OR NEW.phone_cc GLOB '*[^0-9]*' OR NEW.phone IS NULL OR substr(NEW.phone, 1, length(NEW.phone_cc) + 1) <> '+' || NEW.phone_cc)
  BEGIN SELECT RAISE(ABORT, 'phone_cc does not fit phone'); END;
CREATE TRIGGER request_phone_cc_stale AFTER UPDATE OF phone ON request
  WHEN NEW.phone_cc IS NOT NULL AND (NEW.phone IS NULL OR substr(NEW.phone, 1, length(NEW.phone_cc) + 1) <> '+' || NEW.phone_cc)
  BEGIN UPDATE request SET phone_cc = NULL WHERE id = NEW.id; END;
CREATE TRIGGER patient_mobile_cc_insert BEFORE INSERT ON patient
  WHEN NEW.mobile_cc IS NOT NULL AND (NEW.mobile_cc = '' OR NEW.mobile_cc GLOB '*[^0-9]*' OR NEW.mobile IS NULL OR substr(NEW.mobile, 1, length(NEW.mobile_cc) + 1) <> '+' || NEW.mobile_cc)
  BEGIN SELECT RAISE(ABORT, 'mobile_cc does not fit mobile'); END;
CREATE TRIGGER patient_mobile_cc_update BEFORE UPDATE OF mobile_cc ON patient
  WHEN NEW.mobile_cc IS NOT NULL AND (NEW.mobile_cc = '' OR NEW.mobile_cc GLOB '*[^0-9]*' OR NEW.mobile IS NULL OR substr(NEW.mobile, 1, length(NEW.mobile_cc) + 1) <> '+' || NEW.mobile_cc)
  BEGIN SELECT RAISE(ABORT, 'mobile_cc does not fit mobile'); END;
CREATE TRIGGER patient_mobile_cc_stale AFTER UPDATE OF mobile ON patient
  WHEN NEW.mobile_cc IS NOT NULL AND (NEW.mobile IS NULL OR substr(NEW.mobile, 1, length(NEW.mobile_cc) + 1) <> '+' || NEW.mobile_cc)
  BEGIN UPDATE patient SET mobile_cc = NULL WHERE id = NEW.id; END;
CREATE TRIGGER patient_landline_cc_insert BEFORE INSERT ON patient
  WHEN NEW.landline_cc IS NOT NULL AND (NEW.landline_cc = '' OR NEW.landline_cc GLOB '*[^0-9]*' OR NEW.landline IS NULL OR substr(NEW.landline, 1, length(NEW.landline_cc) + 1) <> '+' || NEW.landline_cc)
  BEGIN SELECT RAISE(ABORT, 'landline_cc does not fit landline'); END;
CREATE TRIGGER patient_landline_cc_update BEFORE UPDATE OF landline_cc ON patient
  WHEN NEW.landline_cc IS NOT NULL AND (NEW.landline_cc = '' OR NEW.landline_cc GLOB '*[^0-9]*' OR NEW.landline IS NULL OR substr(NEW.landline, 1, length(NEW.landline_cc) + 1) <> '+' || NEW.landline_cc)
  BEGIN SELECT RAISE(ABORT, 'landline_cc does not fit landline'); END;
CREATE TRIGGER patient_landline_cc_stale AFTER UPDATE OF landline ON patient
  WHEN NEW.landline_cc IS NOT NULL AND (NEW.landline IS NULL OR substr(NEW.landline, 1, length(NEW.landline_cc) + 1) <> '+' || NEW.landline_cc)
  BEGIN UPDATE patient SET landline_cc = NULL WHERE id = NEW.id; END;
CREATE TRIGGER patient_em_tel_cc_insert BEFORE INSERT ON patient
  WHEN NEW.em_tel_cc IS NOT NULL AND (NEW.em_tel_cc = '' OR NEW.em_tel_cc GLOB '*[^0-9]*' OR NEW.em_tel IS NULL OR substr(NEW.em_tel, 1, length(NEW.em_tel_cc) + 1) <> '+' || NEW.em_tel_cc)
  BEGIN SELECT RAISE(ABORT, 'em_tel_cc does not fit em_tel'); END;
CREATE TRIGGER patient_em_tel_cc_update BEFORE UPDATE OF em_tel_cc ON patient
  WHEN NEW.em_tel_cc IS NOT NULL AND (NEW.em_tel_cc = '' OR NEW.em_tel_cc GLOB '*[^0-9]*' OR NEW.em_tel IS NULL OR substr(NEW.em_tel, 1, length(NEW.em_tel_cc) + 1) <> '+' || NEW.em_tel_cc)
  BEGIN SELECT RAISE(ABORT, 'em_tel_cc does not fit em_tel'); END;
CREATE TRIGGER patient_em_tel_cc_stale AFTER UPDATE OF em_tel ON patient
  WHEN NEW.em_tel_cc IS NOT NULL AND (NEW.em_tel IS NULL OR substr(NEW.em_tel, 1, length(NEW.em_tel_cc) + 1) <> '+' || NEW.em_tel_cc)
  BEGIN UPDATE patient SET em_tel_cc = NULL WHERE id = NEW.id; END;

-- The record's email, only where it has none and its own login has one (BA-114 h). Two different
-- emails are left as they are; a deleted or merged record is not filled.
UPDATE patient SET email = (SELECT l.email FROM login_patient lp JOIN login l ON l.id = lp.login_id
    WHERE lp.patient_id = patient.id AND lp.relationship = 'self' AND l.email IS NOT NULL
    ORDER BY lp.id LIMIT 1)
  WHERE coalesce(email, '') = '' AND deleted_at IS NULL AND merged_into IS NULL
    AND EXISTS (SELECT 1 FROM login_patient lp JOIN login l ON l.id = lp.login_id
      WHERE lp.patient_id = patient.id AND lp.relationship = 'self' AND l.email IS NOT NULL);

-- What is stored today came from a staff form (openapi.yaml Q8).
UPDATE patient SET consent_source = 'staff_form' WHERE consent_at IS NOT NULL;

-- The conversation list reads this; messages written before are counted.
UPDATE patient SET last_message_at =
  (SELECT max(m.created_at) FROM patient_message m WHERE m.patient_id = patient.id);
CREATE INDEX patient_last_message ON patient (last_message_at);

-- Q15, Q17: the look-up and the plain searches have limits of their own. The kind CHECK of
-- `attempt` is widened by rebuilding the table, as in 0005; its rows are kept.
CREATE TABLE attempt_new (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('check', 'sign-in', 'booking', 'request', 'signup', 'otp', 'add-person', 'suggest', 'search')),
  subject TEXT NOT NULL,
  at INTEGER NOT NULL
) STRICT;
INSERT INTO attempt_new (id, kind, subject, at) SELECT id, kind, subject, at FROM attempt;
DROP TABLE attempt;
ALTER TABLE attempt_new RENAME TO attempt;
CREATE INDEX attempt_subject ON attempt (kind, subject, at);
CREATE INDEX attempt_at ON attempt (at);
