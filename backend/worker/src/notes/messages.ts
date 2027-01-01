// Staff messages and the patient conversation (cr-8-T31; R75 to R77; BA-69, BA-70; openapi.yaml
// /{plang}/staff/messages/, .../{tid}/, .../{mid}/{op}/, /{plang}/staff/patients/{pid}/talk/,
// /{plang}/staff/talk/{mid}/{op}/, /{plang}/portal/record/reply/). Reads are bounded (P15);
// every change keeps the earlier text in entry_version, in the same batch.
import type { D1Database, D1PreparedStatement } from '../bindings.js'
import { recordOpen } from '../db/live.js'
import { all, first } from '../db/run.js'
import { loginKept } from '../db/staff.js'

/** Messages or threads a page shows at most (P15). */
export const MESSAGES_MAX = 50
/** A conversation's messages the portal shows at most, newest kept. */
export const TALK_MAX = 100
/** (D43, DS-92) The staff's talk section shows this many lines a page. */
export const TALK_PAGE = 50

export interface Reader {
  login: number
  admin: boolean
}

export interface Writer {
  at: number
  author: number
  actingAdmin: number | null
}

// ---------- Staff messages (R76) ----------

export interface StaffMessageRow {
  id: number
  thread_id: number | null
  patient_id: number | null
  sender: number
  acting_admin: number | null
  addressee: number | null
  text: string
  created_at: number
  edited_at: number | null
  withdrawn_at: number | null
  /** 1 when it is to the reader (or to all staff), not theirs, and not yet read by them. */
  unread: 0 | 1
}

/** A thread is read by its sender, its addressee, everyone when sent to all staff, and the
 *  admin; `r` is the thread's first message. Binds ?1 login, ?2 admin (1 or 0). (Q11) A thread
 *  about a deleted record is read by no one. */
const READABLE_ROOT = `(?2 = 1 OR r.sender = ?1 OR r.addressee = ?1 OR r.addressee IS NULL)
  AND ${recordOpen('r.patient_id')}`

/** (Bug cr-8-sit10-performance-1, migration 0012) Unread by ?1: a `staff_unread` row, written
 *  with the message for its addressee (every staff login when to all; never its sender) and
 *  deleted when the login opens the thread. */
const UNREAD = `EXISTS (SELECT 1 FROM staff_unread x WHERE x.login_id = ?1 AND x.message_id = m.id)`

const MESSAGE = `SELECT m.id, m.thread_id, m.patient_id, m.sender, m.acting_admin, m.addressee,
  m.text, m.created_at, m.edited_at, m.withdrawn_at, ${UNREAD} AS unread
  FROM staff_message m JOIN staff_message r ON r.id = coalesce(m.thread_id, m.id)`

/** A thread's first message (`r`), read in the order of its latest activity: `last_at`, which a
 *  trigger keeps (migration 0020). Named, so that a page stops after the threads it shows. */
const LATEST_ROOTS = 'staff_message r INDEXED BY staff_thread_latest'

/** The threads `rd` may read (each as its first message, `unread` when any message in it is),
 *  latest activity first; only those on `patient` when given. One query (cr-8-sit8-performance-1):
 *  the 50 threads are chosen first, from `staff_thread_latest` or from the record's own messages,
 *  and `unread` is worked out for those 50 only. `+r.id` keeps SQLite on `staff_message_root`
 *  (migration 0008): with a bare `r.id` (the rowid) it scans the table instead. */
export function threadsFor(
  db: D1Database,
  rd: Reader,
  patient: number | null = null,
): Promise<StaffMessageRow[]> {
  // `+r.last_at`: a record's few threads are found by the record, then sorted.
  const [from, order, onRecord] =
    patient === null
      ? [LATEST_ROOTS, 'r.last_at', '']
      : ['staff_message r', '+r.last_at', ' AND r.patient_id = ?3']
  return all<StaffMessageRow>(
    db,
    `WITH t AS (
       SELECT r.id, r.last_at FROM ${from}
       WHERE r.thread_id IS NULL AND ${READABLE_ROOT}${onRecord}
       ORDER BY ${order} DESC, r.id DESC
       LIMIT ${String(MESSAGES_MAX)})
     SELECT r.id, r.thread_id, r.patient_id, r.sender, r.acting_admin, r.addressee, r.text,
       r.created_at, r.edited_at, r.withdrawn_at,
       EXISTS (SELECT 1 FROM staff_message m WHERE coalesce(m.thread_id, m.id) = +r.id
         AND m.withdrawn_at IS NULL AND ${UNREAD}) AS unread
     FROM t JOIN staff_message r ON r.id = t.id
     ORDER BY t.last_at DESC, t.id DESC`,
    rd.login,
    rd.admin ? 1 : 0,
    ...(patient === null ? [] : [patient]),
  )
}

// ---------- One conversation list (cr-11-T36; R102, BA-109) ----------

/** Where a page of the list ends: the time of its last conversation and that conversation's key,
 *  twice its thread id, or twice its record id and one, so that a thread and a record with the
 *  same id and time are still two places. */
export interface ListCursor {
  at: number
  key: number
}

export interface ThreadSummaryRow {
  id: number
  last_at: number
  root_sender: number
  root_addressee: number | null
  last_sender: number
  preview: string
  withdrawn: 0 | 1
  unread: 0 | 1
  /** The live record the thread is about, with its number; all null without one. */
  about_id: number | null
  about_number: string | null
  about_first: string | null
  about_last: string | null
  about_first_en: string | null
  about_last_en: string | null
}

export interface TalkSummaryRow {
  id: number
  last_at: number
  number: string
  first_name: string
  last_name: string
  first_name_en: string
  last_name_en: string
  /** The record's preferred language, or null. */
  lang: string | null
  last_author: number
  preview: string
  withdrawn: 0 | 1
  unread: 0 | 1
}

/** The first characters of a conversation's last message, as the list shows them. */
const PREVIEW = 80

/** The threads `rd` may read, latest first, after `before`; at most `limit`. */
export function threadSummaries(
  db: D1Database,
  rd: Reader,
  before: ListCursor | null,
  limit: number,
): Promise<ThreadSummaryRow[]> {
  return all<ThreadSummaryRow>(
    db,
    `WITH p AS MATERIALIZED (
       SELECT r.id, r.last_at FROM ${LATEST_ROOTS}
       WHERE r.thread_id IS NULL AND ${READABLE_ROOT}
         AND r.last_at <= ?3 AND (r.last_at < ?3 OR r.id * 2 < ?4)
       ORDER BY r.last_at DESC, r.id DESC LIMIT ?5)
     SELECT p.id, p.last_at, r.sender AS root_sender, r.addressee AS root_addressee,
       z.sender AS last_sender,
       CASE WHEN z.withdrawn_at IS NULL THEN substr(z.text, 1, ${String(PREVIEW)}) ELSE '' END
         AS preview,
       (z.withdrawn_at IS NOT NULL) AS withdrawn,
       EXISTS (SELECT 1 FROM staff_message m WHERE coalesce(m.thread_id, m.id) = +p.id
         AND m.withdrawn_at IS NULL AND ${UNREAD}) AS unread,
       a.id AS about_id,
       (SELECT n.number FROM issued_number n WHERE n.patient_id = a.id AND n.alias_since IS NULL
          ORDER BY n.issued_at, n.rowid LIMIT 1) AS about_number,
       a.first_name AS about_first, a.last_name AS about_last,
       a.first_name_en AS about_first_en, a.last_name_en AS about_last_en
     FROM p JOIN staff_message r ON r.id = p.id
       LEFT JOIN patient a ON a.id = r.patient_id AND a.merged_into IS NULL
         AND a.deleted_at IS NULL
       JOIN staff_message z ON z.id = (SELECT x.id FROM staff_message x
         WHERE coalesce(x.thread_id, x.id) = +p.id ORDER BY x.created_at DESC, x.id DESC LIMIT 1)
     ORDER BY p.last_at DESC, p.id DESC`,
    rd.login,
    rd.admin ? 1 : 0,
    before?.at ?? Number.MAX_SAFE_INTEGER,
    before?.key ?? Number.MAX_SAFE_INTEGER,
    limit,
  )
}

/** The patients' conversations of live records, latest first, after `before`; at most `limit`.
 *  Read in order from `patient_last_message`. */
export function talkSummaries(
  db: D1Database,
  before: ListCursor | null,
  limit: number,
): Promise<TalkSummaryRow[]> {
  return all<TalkSummaryRow>(
    db,
    `WITH p AS MATERIALIZED (
       SELECT id, last_message_at AS last_at, first_name, last_name, first_name_en, last_name_en,
         lang
       FROM patient
       WHERE last_message_at <= ?1 AND (last_message_at < ?1 OR id * 2 + 1 < ?2)
         AND merged_into IS NULL AND deleted_at IS NULL
       ORDER BY last_message_at DESC, id DESC LIMIT ?3)
     SELECT p.id, p.last_at, p.first_name, p.last_name, p.first_name_en, p.last_name_en, p.lang,
       (SELECT n.number FROM issued_number n WHERE n.patient_id = p.id AND n.alias_since IS NULL
          ORDER BY n.issued_at, n.rowid LIMIT 1) AS number,
       z.author AS last_author,
       CASE WHEN z.withdrawn_at IS NULL THEN substr(z.text, 1, ${String(PREVIEW)}) ELSE '' END
         AS preview,
       (z.withdrawn_at IS NOT NULL) AS withdrawn,
       EXISTS (SELECT 1 FROM patient_message u WHERE u.patient_id = p.id
         AND u.staff_read_at IS NULL AND u.withdrawn_at IS NULL) AS unread
     FROM p JOIN patient_message z ON z.id = (SELECT x.id FROM patient_message x
       WHERE x.patient_id = p.id ORDER BY x.created_at DESC, x.id DESC LIMIT 1)
     ORDER BY p.last_at DESC, p.id DESC`,
    before?.at ?? Number.MAX_SAFE_INTEGER,
    before?.key ?? Number.MAX_SAFE_INTEGER,
    limit,
  )
}

/** Patients' replies no staff member has read: the patients' share of the section's count. */
export async function unreadReplyCount(db: D1Database): Promise<number> {
  const row = await first<{ n: number }>(
    db,
    `SELECT count(*) AS n FROM patient_message
     WHERE staff_read_at IS NULL AND withdrawn_at IS NULL AND ${recordOpen('patient_id')}`,
  )
  return row?.n ?? 0
}

/** One thread's messages, oldest first, or [] when `rd` may not read it (P9: 404). */
export function threadOf(db: D1Database, tid: number, rd: Reader): Promise<StaffMessageRow[]> {
  return all<StaffMessageRow>(
    db,
    `${MESSAGE} WHERE r.id = ?3 AND coalesce(m.thread_id, m.id) = ?3 AND r.thread_id IS NULL
       AND ${READABLE_ROOT}
     ORDER BY m.created_at, m.id LIMIT ${String(MESSAGES_MAX)}`,
    rd.login,
    rd.admin ? 1 : 0,
    tid,
  )
}

/** One message `rd` may read (through its thread), or null. */
export function staffMessageById(
  db: D1Database,
  id: number,
  rd: Reader,
): Promise<StaffMessageRow | null> {
  return first<StaffMessageRow>(
    db,
    `${MESSAGE} WHERE m.id = ?3 AND ${READABLE_ROOT}`,
    rd.login,
    rd.admin ? 1 : 0,
    id,
  )
}

/** BA-69: opening a thread marks its messages read for the login (two statements, one batch). */
export function markThreadRead(
  db: D1Database,
  tid: number,
  login: number,
  at: number,
): D1PreparedStatement[] {
  return [
    db
      .prepare(
        `INSERT OR IGNORE INTO message_read (message_id, login_id, read_at)
         SELECT id, ?2, ?3 FROM staff_message WHERE coalesce(thread_id, id) = ?1`,
      )
      .bind(tid, login, at),
    db
      .prepare(
        `DELETE FROM staff_unread WHERE login_id = ?2
           AND message_id IN (SELECT id FROM staff_message WHERE coalesce(thread_id, id) = ?1)`,
      )
      .bind(tid, login),
  ]
}

/** (Bug cr-8-sit10-performance-1) The message the writer `w` has just written, in the same
 *  batch, waits to be read by its addressee, or by every staff login but its sender when it is to
 *  all staff. It writes several rows, so it follows the message's audit line, never precedes it
 *  (bug cr-11-sit3-pen-04), and writes only when that line was written. */
export function unreadStatement(db: D1Database, w: Writer): D1PreparedStatement {
  return db
    .prepare(
      `INSERT OR IGNORE INTO staff_unread (login_id, message_id)
       SELECT l.id, m.id FROM staff_message m
       JOIN login l ON l.id = m.addressee OR (m.addressee IS NULL AND l.role <> 'patient')
       WHERE changes() = 1
         AND m.id = (SELECT max(id) FROM staff_message WHERE sender = ?1 AND created_at = ?2)
         AND l.id <> m.sender`,
    )
    .bind(w.author, w.at)
}

/** A new thread to one staff login or to all (null). */
export function newThreadStatement(
  db: D1Database,
  m: { to: number | null; patient: number | null; text: string },
  w: Writer,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO staff_message (patient_id, sender, acting_admin, addressee, text, created_at)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE ${recordOpen('?1')} AND ${loginKept('?2')} RETURNING id`,
    )
    .bind(m.patient, w.author, w.actingAdmin, m.to, m.text, w.at)
}

/** A reply in `root`'s thread. Its addressee is the other side of the thread (all staff when
 *  the thread is to all), so the unread counts follow. */
export function replyStatement(
  db: D1Database,
  root: StaffMessageRow,
  text: string,
  w: Writer,
): D1PreparedStatement {
  const to =
    root.addressee === null ? null : w.author === root.sender ? root.addressee : root.sender
  return db
    .prepare(
      `INSERT INTO staff_message (thread_id, patient_id, sender, acting_admin, addressee, text,
         created_at) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7
         WHERE ${recordOpen('?2')} AND ${loginKept('?3')} RETURNING id`,
    )
    .bind(root.id, root.patient_id, w.author, w.actingAdmin, to, text, w.at)
}

// ---------- The patient conversation (R77) ----------

export interface PatientMessageRow {
  id: number
  patient_id: number
  author: number
  acting_admin: number | null
  is_question: 0 | 1
  text: string
  created_at: number
  staff_read_at: number | null
  edited_at: number | null
  withdrawn_at: number | null
  /** 1 when the author is a patient login. */
  from_patient: 0 | 1
  /** The name of the record the line is on (a patient author without a self record). */
  record_first: string
  record_last: string
  record_first_en: string
  record_last_en: string
}

const TALK = `SELECT m.id, m.patient_id, m.author, m.acting_admin, m.is_question, m.text,
  m.created_at, m.staff_read_at, m.edited_at, m.withdrawn_at, (l.role = 'patient') AS from_patient,
  pt.first_name AS record_first, pt.last_name AS record_last,
  pt.first_name_en AS record_first_en, pt.last_name_en AS record_last_en
  FROM patient_message m JOIN login l ON l.id = m.author JOIN patient pt ON pt.id = m.patient_id`

/** A record's conversation, oldest first (the latest 100). */
export async function talkOf(db: D1Database, patient: number): Promise<PatientMessageRow[]> {
  const rows = await all<PatientMessageRow>(
    db,
    `${TALK} WHERE m.patient_id = ?1 ORDER BY m.created_at DESC, m.id DESC LIMIT ?2`,
    patient,
    TALK_MAX,
  )
  return rows.reverse()
}

/** (D43, bug cr-8-performance-p1-1) The staff's page of a conversation, oldest first: the newest
 *  TALK_PAGE lines, or those before the line `upto.line` (with it when `including`). Keyset on the
 *  line in the page's order, so every line is on exactly one page. `older`: lines precede the
 *  page; `repliedAfter`: a patient reply follows it (R77: it answers the page's questions). */
export async function talkPageOf(
  db: D1Database,
  patient: number,
  upto: { line: PatientMessageRow; including: boolean } | null,
): Promise<{ rows: PatientMessageRow[]; older: boolean; repliedAfter: boolean }> {
  const limit = TALK_PAGE + 1
  const newest = 'ORDER BY m.created_at DESC, m.id DESC LIMIT'
  const [found, after] = await Promise.all([
    upto === null
      ? all<PatientMessageRow>(db, `${TALK} WHERE m.patient_id = ?1 ${newest} ?2`, patient, limit)
      : all<PatientMessageRow>(
          db,
          `${TALK} WHERE m.patient_id = ?1
             AND (m.created_at, m.id) ${upto.including ? '<=' : '<'} (?3, ?4) ${newest} ?2`,
          patient,
          limit,
          upto.line.created_at,
          upto.line.id,
        ),
    upto === null
      ? Promise.resolve(null)
      : first<{ found: number }>(
          db,
          `SELECT EXISTS (SELECT 1 FROM patient_message m JOIN login l ON l.id = m.author
             WHERE m.patient_id = ?1 AND l.role = 'patient' AND m.withdrawn_at IS NULL
               AND (m.created_at, m.id) ${upto.including ? '>' : '>='} (?2, ?3)) AS found`,
          patient,
          upto.line.created_at,
          upto.line.id,
        ),
  ])
  return {
    rows: found.slice(0, TALK_PAGE).reverse(),
    older: found.length > TALK_PAGE,
    repliedAfter: after?.found === 1,
  }
}

export function patientMessageById(db: D1Database, id: number): Promise<PatientMessageRow | null> {
  return first<PatientMessageRow>(
    db,
    `${TALK} WHERE m.id = ?1 AND ${recordOpen('m.patient_id')}`,
    id,
  )
}

/** R77: a question is answered by the first patient reply after it. */
export function answeredIds(rows: readonly PatientMessageRow[], repliedAfter = false): Set<number> {
  const answered = new Set<number>()
  rows.forEach((q, i) => {
    if (q.is_question !== 1 || q.from_patient === 1) return
    if (
      repliedAfter ||
      rows.slice(i + 1).some((r) => r.from_patient === 1 && r.withdrawn_at === null)
    ) {
      answered.add(q.id)
    }
  })
  return answered
}

/** Patients' replies no staff member has read yet, oldest first (the messages page). */
export function unreadReplies(db: D1Database): Promise<PatientMessageRow[]> {
  return all<PatientMessageRow>(
    db,
    `${TALK} WHERE m.staff_read_at IS NULL AND m.withdrawn_at IS NULL AND l.role = 'patient'
       AND ${recordOpen('m.patient_id')}
     ORDER BY m.created_at, m.id LIMIT ?1`,
    MESSAGES_MAX,
  )
}

/** A message in a record's conversation, by staff (with the question mark) or by a patient
 *  login, on a live record. (Bug cr-8-sit8-performance-3) A staff member's line is read by staff
 *  when written, so only patients' replies wait in the unread index. */
export function talkInsertStatement(
  db: D1Database,
  m: { patient: number; text: string; question: boolean },
  w: Writer,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO patient_message (patient_id, author, acting_admin, is_question, text, created_at,
         staff_read_at)
       SELECT id, ?2, ?3, ?4, ?5, ?6,
         CASE WHEN (SELECT role FROM login WHERE id = ?2) <> 'patient' THEN ?6 END
       FROM patient WHERE id = ?1 AND merged_into IS NULL AND deleted_at IS NULL
         AND ${loginKept('?2')}
       RETURNING id`,
    )
    .bind(m.patient, w.author, w.actingAdmin, m.question ? 1 : 0, m.text, w.at)
}

/** Opening the conversation marks the patients' replies on it read by staff. */
export function markRepliesRead(db: D1Database, patient: number, at: number): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE patient_message SET staff_read_at = ?2 WHERE patient_id = ?1 AND staff_read_at IS NULL
         AND author IN (SELECT id FROM login WHERE role = 'patient')`,
    )
    .bind(patient, at)
}

/** (Change request record-section-counts; DS-76) The counts beside a record's section names:
 *  `talk`, patients' replies on it not yet read by staff; `messages`, staff messages on it unread
 *  by `login`. One read. */
export async function recordCounts(
  db: D1Database,
  patient: number,
  login: number,
): Promise<{ talk: number; messages: number }> {
  const row = await first<{ talk: number; messages: number }>(
    db,
    `SELECT
       (SELECT count(*) FROM patient_message pm WHERE pm.patient_id = ?2
          AND pm.staff_read_at IS NULL AND pm.withdrawn_at IS NULL
          AND pm.author IN (SELECT id FROM login WHERE role = 'patient')) AS talk,
       (SELECT count(*) FROM staff_message m WHERE m.patient_id = ?2 AND m.withdrawn_at IS NULL
          AND ${UNREAD}) AS messages`,
    login,
    patient,
  )
  return row ?? { talk: 0, messages: 0 }
}

// ---------- Edit and withdraw (R75), for both tables ----------

type Table = 'staff_message' | 'patient_message'
const AUTHOR: Record<Table, string> = { staff_message: 'sender', patient_message: 'author' }

/** Changeable: not withdrawn, by its author or the admin, and (Q11) not on a deleted record.
 *  Binds ?1 id, ?2 at, ?3 login, ?4 admin. */
const changeable = (t: Table) =>
  `withdrawn_at IS NULL AND (${AUTHOR[t]} = ?3 OR ?4 = 1) AND ${recordOpen(`${t}.patient_id`)}`

/** The text as it stands, kept as the entry's next earlier version, when the change is allowed.
 *  Put it before the change in the batch. */
export function versionStatement(
  db: D1Database,
  t: Table,
  id: number,
  w: Writer,
  admin: boolean,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO entry_version (entry_type, entry_id, version, text, edited_at, editor, acting_admin)
       SELECT '${t}', id,
         (SELECT coalesce(max(v.version), 0) + 1 FROM entry_version v
            WHERE v.entry_type = '${t}' AND v.entry_id = ${t}.id),
         text, ?2, ?3, ?5
       FROM ${t} WHERE id = ?1 AND ${changeable(t)}`,
    )
    .bind(id, w.at, w.author, admin ? 1 : 0, w.actingAdmin)
}

export function editStatement(
  db: D1Database,
  t: Table,
  id: number,
  text: string,
  w: Writer,
  admin: boolean,
): D1PreparedStatement {
  return db
    .prepare(`UPDATE ${t} SET text = ?5, edited_at = ?2 WHERE id = ?1 AND ${changeable(t)}`)
    .bind(id, w.at, w.author, admin ? 1 : 0, text)
}

export function withdrawStatement(
  db: D1Database,
  t: Table,
  id: number,
  w: Writer,
  admin: boolean,
): D1PreparedStatement {
  return db
    .prepare(`UPDATE ${t} SET withdrawn_at = ?2 WHERE id = ?1 AND ${changeable(t)}`)
    .bind(id, w.at, w.author, admin ? 1 : 0)
}

export interface MessageVersionRow {
  version: number
  text: string
  edited_at: number
  editor: number
  acting_admin: number | null
}

/** (R75) Every earlier version of a staff or patient message, oldest first. */
export function messageVersions(
  db: D1Database,
  t: Table,
  id: number,
): Promise<MessageVersionRow[]> {
  return all<MessageVersionRow>(
    db,
    `SELECT version, text, edited_at, editor, acting_admin FROM entry_version
     WHERE entry_type = ?1 AND entry_id = ?2 ORDER BY version`,
    t,
    id,
  )
}

/** Active staff logins, by name (the addressee list). */
export function staffLogins(
  db: D1Database,
): Promise<{ id: number; role: 'admin' | 'doctor' | 'assistant' }[]> {
  return all(
    db,
    // The roles named, so that the index on role skips the patients' logins.
    `SELECT id, role FROM login WHERE role IN ('admin', 'doctor', 'assistant')
       AND status <> 'disabled' ORDER BY role, id LIMIT 100`,
  )
}

/** True when `id` is an active staff login. */
export async function isStaffLogin(db: D1Database, id: number): Promise<boolean> {
  const row = await first<{ n: number }>(
    db,
    "SELECT count(*) AS n FROM login WHERE id = ?1 AND role <> 'patient' AND status <> 'disabled'",
    id,
  )
  return (row?.n ?? 0) === 1
}
