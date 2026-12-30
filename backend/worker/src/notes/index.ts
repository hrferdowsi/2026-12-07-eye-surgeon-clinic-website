// General and private notes (cr-8-T26; R73 to R75, R78; BA-66 to BA-68, BA-71; openapi.yaml
// /{plang}/staff/patients/{pid}/care/, .../private/, /{plang}/staff/notes/{nid}/{op}/,
// .../versions/, /{plang}/portal/record/; P9, P13, P14; architecture 3.9 "Notes and messages").
//
// One `note` table, `kind` general or private. Who may read a note is a WHERE clause on the
// session's login, never a filter after reading (D35): a general note is read by every staff
// role; a private note by its author and the admin only, and to anyone else it does not exist
// (P9: 404, no count, no title). An edit or a withdrawal first copies the text as it stood into
// `entry_version` (append-only, D37) in the same batch; nothing is ever deleted (R75). A shared
// general note (R78) is the only note the portal reads, and only while it is not withdrawn.
import {
  cleanText,
  one,
  type FieldError,
  type FormBody,
  type FormValues,
} from '@clinic/shared/core'
import type { D1Database, D1PreparedStatement } from '../bindings.js'
import { all, first } from '../db/index.js'
import { recordOpen } from '../db/live.js'

export const NOTE_MAX = 4000
/** P15: a section shows at most this many notes, newest first. */
export const NOTES_MAX = 50

export type NoteKind = 'general' | 'private'

/** Who reads: the acted-as login while acting (R58) and whether it is the admin. */
export interface Reader {
  login: number
  admin: boolean
}

/** NoteForm: `text` required, at most 4 000 code points (BA-66: 422, not 413); `heading` empty
 *  or a key of `portal.note_headings`. Line breaks in the text are kept. */
export function noteForm(
  body: FormBody,
  headings: readonly string[],
):
  | { ok: true; heading: string; text: string; values: FormValues }
  | { ok: false; values: FormValues; errors: FieldError[] } {
  const heading = one(body, 'heading').trim()
  // (rule 6, bug cr-8-sit6-pen-01) Control characters out and NFC before every check; line
  // breaks kept as \n. The cleaned text is what is checked and stored.
  const text = cleanText(one(body, 'text'), true)
  const values: FormValues = { heading, text }
  const errors: FieldError[] = []
  if (heading !== '' && !headings.includes(heading)) {
    errors.push({ field: 'heading', code: 'invalid' })
  }
  if (text === '') errors.push({ field: 'text', code: 'required' })
  else if (Array.from(text).length > NOTE_MAX) errors.push({ field: 'text', code: 'too_long' })
  if (errors.length > 0) return { ok: false, values, errors }
  return { ok: true, heading, text, values }
}

/** The edit form: `text` only, the same rules. */
export function noteTextForm(
  body: FormBody,
): { ok: true; text: string } | { ok: false; values: FormValues; errors: FieldError[] } {
  const form = noteForm({ text: one(body, 'text') }, [])
  return form.ok ? { ok: true, text: form.text } : form
}

export interface NoteRow {
  id: number
  patient_id: number
  kind: NoteKind
  heading: string
  text: string
  author: number
  acting_admin: number | null
  created_at: number
  edited_at: number | null
  withdrawn_at: number | null
  shared_at: number | null
}

const NOTE = `SELECT id, patient_id, kind, heading, text, author, acting_admin, created_at, edited_at,
  withdrawn_at, shared_at FROM note`

/** The reading rule (R74): general for every staff role; private for its author and the admin. */
const READABLE = `(kind = 'general' OR author = ?2 OR ?3 = 1)`

/** A record's notes of `kind` that `r` may read, newest first, at most 50. */
export function notesOf(
  db: D1Database,
  patientId: number,
  kind: NoteKind,
  r: Reader,
): Promise<NoteRow[]> {
  return all<NoteRow>(
    db,
    `${NOTE} WHERE patient_id = ?1 AND kind = ?4 AND ${READABLE}
     ORDER BY created_at DESC, id DESC LIMIT ${String(NOTES_MAX)}`,
    patientId,
    r.login,
    r.admin ? 1 : 0,
    kind,
  )
}

/** One note `r` may read, or null (unknown, or another author's private note: P9). */
export function readableNote(db: D1Database, id: number, r: Reader): Promise<NoteRow | null> {
  return first<NoteRow>(
    db,
    // (Q11) A note on a deleted record is not there for these addresses, versions included.
    `${NOTE} WHERE id = ?1 AND ${READABLE} AND ${recordOpen('patient_id')}`,
    id,
    r.login,
    r.admin ? 1 : 0,
  )
}

export interface Writer {
  at: number
  author: number
  actingAdmin: number | null
}

/** A new note on a live record (not merged): one row, or none. */
export function noteInsertStatement(
  db: D1Database,
  n: { patient: number; kind: NoteKind; heading: string; text: string },
  w: Writer,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO note (patient_id, kind, heading, text, author, acting_admin, created_at)
       SELECT id, ?2, ?3, ?4, ?5, ?6, ?7 FROM patient WHERE id = ?1 AND merged_into IS NULL AND deleted_at IS NULL`,
    )
    .bind(n.patient, n.kind, n.heading, n.text, w.author, w.actingAdmin, w.at)
}

/** Who may change a note (R75): its author or the admin, and only while it is not withdrawn and
 *  (Q11) its record is not deleted. */
const CHANGEABLE = `withdrawn_at IS NULL AND (author = ?3 OR ?4 = 1)
  AND ${recordOpen('note.patient_id')}`

/** The text as it stands, kept as the note's next earlier version, when the change after it is
 *  allowed. `edited_at`, `editor` and `acting_admin` say when and by whom it was replaced. */
export function noteVersionStatement(
  db: D1Database,
  id: number,
  w: Writer,
  admin: boolean,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO entry_version (entry_type, entry_id, version, text, edited_at, editor, acting_admin)
       SELECT 'note', id,
         (SELECT coalesce(max(v.version), 0) + 1 FROM entry_version v
            WHERE v.entry_type = 'note' AND v.entry_id = note.id),
         text, ?2, ?3, ?5
       FROM note WHERE id = ?1 AND ${CHANGEABLE}`,
    )
    .bind(id, w.at, w.author, admin ? 1 : 0, w.actingAdmin)
}

export function noteEditStatement(
  db: D1Database,
  id: number,
  text: string,
  w: Writer,
  admin: boolean,
): D1PreparedStatement {
  return db
    .prepare(`UPDATE note SET text = ?5, edited_at = ?2 WHERE id = ?1 AND ${CHANGEABLE}`)
    .bind(id, w.at, w.author, admin ? 1 : 0, text)
}

export function noteWithdrawStatement(
  db: D1Database,
  id: number,
  w: Writer,
  admin: boolean,
): D1PreparedStatement {
  return db
    .prepare(`UPDATE note SET withdrawn_at = ?2 WHERE id = ?1 AND ${CHANGEABLE}`)
    .bind(id, w.at, w.author, admin ? 1 : 0)
}

/** R78: share (a time and who) or unshare a general note that is not withdrawn, by its author
 *  or the admin. A share of a shared note, or an unshare of one not shared, changes nothing. */
export function noteShareStatement(
  db: D1Database,
  id: number,
  share: boolean,
  w: Writer,
  admin: boolean,
): D1PreparedStatement {
  const set = share
    ? 'shared_at = ?2, shared_by = ?3 WHERE shared_at IS NULL'
    : 'shared_at = NULL, shared_by = NULL WHERE shared_at IS NOT NULL'
  return db
    .prepare(`UPDATE note SET ${set} AND id = ?1 AND kind = 'general' AND ${CHANGEABLE}`)
    .bind(id, w.at, w.author, admin ? 1 : 0)
}

export interface VersionRow {
  version: number
  text: string
  edited_at: number
  editor: number
  acting_admin: number | null
}

/** Every earlier version of a note, oldest first. */
export function noteVersions(db: D1Database, id: number): Promise<VersionRow[]> {
  return all<VersionRow>(
    db,
    `SELECT version, text, edited_at, editor, acting_admin FROM entry_version
     WHERE entry_type = 'note' AND entry_id = ?1 ORDER BY version`,
    id,
  )
}

export interface SharedNoteRow {
  id: number
  heading: string
  text: string
  author: number
  created_at: number
  shared_at: number
}

export interface LatestSharedRow {
  heading: string
  shared_at: number
  author: number
  role: string
  name_fa: string
  name_en: string
  sign_in: string
  title: 'doctor' | 'optometrist' | null
}

/** (1.15.0, DS-82) The newest shared, not withdrawn general note of a record with its author, for
 *  the portal home's record card; null when none. Reads no note text. */
export function latestSharedOf(db: D1Database, patientId: number): Promise<LatestSharedRow | null> {
  return first<LatestSharedRow>(
    db,
    `SELECT n.heading, n.shared_at, n.author, l.role, l.name_fa, l.name_en, l.sign_in, d.title
     FROM note n JOIN login l ON l.id = n.author LEFT JOIN doctor d ON d.login_id = l.id
     WHERE n.patient_id = ?1 AND n.kind = 'general' AND n.shared_at IS NOT NULL
       AND n.withdrawn_at IS NULL
     ORDER BY n.shared_at DESC, n.id DESC LIMIT 1`,
    patientId,
  )
}

/** R78, BA-71: what the patient sees of a record's notes: the shared general notes that are not
 *  withdrawn, most recently shared first, at most 50. Nothing else of `note` is ever read for
 *  the portal. */
export function sharedNotesOf(db: D1Database, patientId: number): Promise<SharedNoteRow[]> {
  return all<SharedNoteRow>(
    db,
    `SELECT id, heading, text, author, created_at, shared_at FROM note
     WHERE patient_id = ?1 AND kind = 'general' AND shared_at IS NOT NULL AND withdrawn_at IS NULL
     ORDER BY shared_at DESC, id DESC LIMIT ${String(NOTES_MAX)}`,
    patientId,
  )
}
