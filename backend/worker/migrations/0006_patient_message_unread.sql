-- cr-8, build cycle 13 (cr-8-T31 follow-up, approved by the tech lead): patients' replies no staff
-- member has read are counted on every staff page (PortalChromeVM.counts.unread, R77, BA-70).
-- This index keeps that count to the unread rows instead of a scan of every message.
CREATE INDEX patient_message_unread ON patient_message (staff_read_at);
