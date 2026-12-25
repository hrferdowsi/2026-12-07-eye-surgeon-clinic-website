-- (cr-9-T3, bug cr-8-audience-2-p1-3) The links section's one-shot notice `account_linked`. A CHECK
-- cannot be altered, so the table is made again; its rows live for one request, none is copied.
DROP TABLE staff_notice;
CREATE TABLE staff_notice (
  session_id INTEGER PRIMARY KEY REFERENCES session (id) ON DELETE CASCADE,
  notice TEXT NOT NULL CHECK (notice IN ('corrected', 'deleted', 'password_changed', 'cancelled', 'sent', 'change_sent', 'person_added', 'booked', 'thanks', 'checked_in', 'state_set', 'payment_saved', 'fee_saved', 'saved', 'verified', 'linked', 'unlinked', 'request_sent', 'decided', 'merged', 'archived', 'restored', 'act_ended', 'login_disabled', 'login_enabled', 'hours_saved', 'account_linked'))
) STRICT;
