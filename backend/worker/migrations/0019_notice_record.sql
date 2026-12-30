-- (cr-11-T152, Q23) The record a day-list notice speaks of: after a changed or removed link, the
-- earlier record when its email equals the booking's (StaffDayVM.checkEmail).
ALTER TABLE staff_notice ADD COLUMN patient_id INTEGER REFERENCES patient (id) ON DELETE SET NULL;
