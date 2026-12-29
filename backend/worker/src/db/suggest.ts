// The look-up that suggests patients (cr-11-T77; openapi.yaml Q15; R106, BA-124). One D1 batch:
// the guarded count of the login's limit, then the query, which answers only when the try was
// counted. Nothing beyond PatientSuggestionVM leaves the database: of a phone, its last four
// digits.
import { SUGGEST, type LookupQuery } from '@clinic/shared/core'
import type { D1Database, D1PreparedStatement, D1Value } from '../bindings.js'

export interface SuggestRow {
  id: number
  number: string
  first_name: string
  last_name: string
  first_name_en: string
  last_name_en: string
  birth_date: string | null
  tel_end: string
  verified: number
  possible_duplicate: number
  archived: number
}

/** The values a `?` of the query takes, numbered as they are asked for. */
type Bind = (value: D1Value) => string

/** Strings that begin with `start`: a range, so an index can serve it (`:` is after `9`). */
const beginsWith = (column: string, start: string, bind: Bind): string =>
  `(${column} >= ${bind(start)} AND ${column} < ${bind(`${start}:`)})`

function waysOf(q: LookupQuery, bind: Bind): string {
  if (q.kind === 'email') return `p.email = ${bind(q.email)}`
  if (q.kind === 'name') {
    const key = bind(q.key)
    const passport = q.passport === null ? '' : ` OR p.passport_no = ${bind(q.passport)}`
    return `instr(p.name_key, ${key}) > 0 OR instr(p.name_key_en, ${key}) > 0${passport}`
  }
  const ways: string[] = []
  if (q.numberStart !== null) {
    // A merged number points at the kept record (issued_number).
    ways.push(
      `p.id IN (SELECT n.patient_id FROM issued_number n WHERE ${beginsWith('n.number', q.numberStart, bind)})`,
    )
  }
  if (q.phoneEnd !== null) {
    const end = bind(q.phoneEnd)
    const from = String(-q.phoneEnd.length)
    ways.push(`substr(p.mobile, ${from}) = ${end}`, `substr(p.landline, ${from}) = ${end}`)
  }
  for (const start of q.phoneStarts) {
    ways.push(beginsWith('p.mobile', start, bind), beginsWith('p.landline', start, bind))
  }
  if (q.nid !== null) ways.push(`p.national_code = ${bind(q.nid)}`)
  return ways.join(' OR ')
}

export interface SuggestAsk {
  query: LookupQuery
  archived: boolean
  /** The patient number not to offer again (a merge's other field), or ''. */
  except: string
}

function patientQuery(db: D1Database, ask: SuggestAsk): D1PreparedStatement {
  const values: D1Value[] = []
  const bind: Bind = (value) => `?${String(values.push(value))}`
  const ways = waysOf(ask.query, bind)
  const except =
    ask.except === ''
      ? ''
      : `AND p.id IS NOT (SELECT patient_id FROM issued_number WHERE number = ${bind(ask.except)})`
  const archived = ask.archived ? '' : 'AND p.archived_at IS NULL'
  // A name that begins with the typed letters comes first, then the newest.
  const first =
    ask.query.kind === 'name'
      ? `(instr(p.name_key, ${bind(ask.query.key)}) = 1 OR instr(p.name_key_en, ${bind(ask.query.key)}) = 1) DESC,`
      : ''
  return db
    .prepare(
      `SELECT p.id, p.first_name, p.last_name, p.first_name_en, p.last_name_en, p.birth_date,
         (SELECT n.number FROM issued_number n WHERE n.patient_id = p.id AND n.alias_since IS NULL
            ORDER BY n.issued_at, n.rowid LIMIT 1) AS number,
         coalesce(substr(coalesce(p.mobile, p.landline), -4), '') AS tel_end,
         p.verified, p.possible_duplicate, p.archived_at IS NOT NULL AS archived
       FROM patient p
       WHERE changes() = 1 AND p.merged_into IS NULL AND p.deleted_at IS NULL ${archived}
         ${except} AND (${ways})
       ORDER BY ${first} p.id DESC LIMIT ${String(SUGGEST.max + 1)}`,
    )
    .bind(...values)
}

/** Q15: counts one look-up of `login` while its minute and its hour have room, and reads at most
 *  nine records in the same batch. Null: the limit is reached and nothing was read. */
export async function suggestedPatients(
  db: D1Database,
  login: number,
  at: number,
  ask: SuggestAsk,
): Promise<SuggestRow[] | null> {
  const [counted, found] = await db.batch<SuggestRow>([
    db
      .prepare(
        `INSERT INTO attempt (kind, subject, at) SELECT 'suggest', ?1, ?2
         WHERE (SELECT count(*) FROM attempt WHERE kind = 'suggest' AND subject = ?1
                  AND at > ?2 - 60) < ?3
           AND (SELECT count(*) FROM attempt WHERE kind = 'suggest' AND subject = ?1
                  AND at > ?2 - 3600) < ?4`,
      )
      .bind(String(login), at, SUGGEST.perMinute, SUGGEST.perHour),
    patientQuery(db, ask),
  ])
  return counted?.meta.changes === 1 ? (found?.results ?? []) : null
}

/** The line that says a login reached the look-up's limit: at most one a minute, and nothing that
 *  was typed. */
export function suggestLimitStatement(
  db: D1Database,
  at: number,
  actor: number,
  actingAdmin: number | null,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO audit (at, actor, acting_admin, action, patient_id, target_login, fields)
       SELECT ?1, ?2, ?3, 'suggest_limit', NULL, NULL, ''
       WHERE NOT EXISTS (SELECT 1 FROM audit WHERE action = 'suggest_limit' AND at > ?1 - 60
         AND actor = ?2)`,
    )
    .bind(at, actor, actingAdmin)
}
