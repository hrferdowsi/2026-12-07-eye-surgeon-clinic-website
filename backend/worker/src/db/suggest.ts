// The look-up that suggests (cr-11-T77, T79; openapi.yaml Q15; R106, BA-124). One D1 batch: the
// guarded count of the login's limit, then the query, which answers only when the try was
// counted. Nothing beyond PatientSuggestionVM and LoginSuggestionVM leaves the database: of a
// phone, its last four digits; of a login, no email.
import {
  nameFor,
  nameKey,
  SUGGEST,
  typedBeside,
  type ActRoleFilter,
  type CoreLang,
  type LoginSuggestionVM,
  type LookupQuery,
  type PersonNames,
  type SuggestPlace,
} from '@clinic/shared/core'
import type { D1Database, D1PreparedStatement, D1Value } from '../bindings.js'
import { removedLogin } from './staff.js'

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
export type Bind = (value: D1Value) => string

/** Strings that begin with `start`: a range, so an index can serve it (`:` is after `9`). */
const beginsWith = (column: string, start: string, bind: Bind): string =>
  `(${column} >= ${bind(start)} AND ${column} < ${bind(`${start}:`)})`

/** SQL over `patient p`: every way `q` may name a record (or). The look-up and the plain searches
 *  both read with it, so Search never finds fewer than the look-up (bug cr-11-sit5-functional-3-01). */
export function waysOf(q: LookupQuery, bind: Bind): string {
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

/** Counts one look-up of `login` while its minute and its hour have room. */
function countStatement(db: D1Database, login: number, at: number): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO attempt (kind, subject, at) SELECT 'suggest', ?1, ?2
       WHERE (SELECT count(*) FROM attempt WHERE kind = 'suggest' AND subject = ?1
                AND at > ?2 - 60) < ?3
         AND (SELECT count(*) FROM attempt WHERE kind = 'suggest' AND subject = ?1
                AND at > ?2 - 3600) < ?4`,
    )
    .bind(String(login), at, SUGGEST.perMinute, SUGGEST.perHour)
}

/** Q15: counts one look-up of `login` and reads at most nine records in the same batch. Null: the
 *  limit is reached and nothing was read. */
export async function suggestedPatients(
  db: D1Database,
  login: number,
  at: number,
  ask: SuggestAsk,
): Promise<SuggestRow[] | null> {
  const [counted, found] = await db.batch<SuggestRow>([
    countStatement(db, login, at),
    patientQuery(db, ask),
  ])
  return counted?.meta.changes === 1 ? (found?.results ?? []) : null
}

// ---------- Logins (cr-11-T79) ----------

export interface LoginAsk {
  query: LookupQuery
  /** As typed, for a staff sign-in that is a word. */
  typed: string
  /** Linking a record: patient logins only. */
  patientsOnly: boolean
  role: ActRoleFilter
}

interface LoginRow {
  id: number
  sign_in: string
  role: LoginSuggestionVM['role']
  title: LoginSuggestionVM['title']
  status: 'active' | 'disabled'
  name_fa: string
  name_en: string
  first_fa: string
  last_fa: string
  first_en: string
  last_en: string
  record_first: string
  record_last: string
  record_first_en: string
  record_last_en: string
  record_key: string
  record_key_en: string
}

/** The logins that hold a name of their own (staff, and those the admin named): few, and their
 *  names are kept as typed, so the loose name is made here. */
const NAMED_MAX = 1000

function loginQuery(
  db: D1Database,
  ask: LoginAsk,
  where: (bind: Bind) => string,
  limit: number,
  counted: boolean,
): D1PreparedStatement {
  const values: D1Value[] = []
  const bind: Bind = (value) => `?${String(values.push(value))}`
  const conditions = [
    ...(counted ? ['changes() = 1'] : []),
    // A login emptied by a deletion names nobody.
    `NOT ${removedLogin('l')}`,
    ...(ask.patientsOnly ? ["l.role = 'patient'"] : []),
  ]
  if (ask.role === 'doctor' || ask.role === 'optometrist') {
    const is = ask.role === 'optometrist' ? 'IS' : 'IS NOT'
    conditions.push("l.role = 'doctor'", `d.title ${is} 'optometrist'`)
  } else if (ask.role !== '') conditions.push(`l.role = ${bind(ask.role)}`)
  conditions.push(`(${where(bind)})`)
  const first =
    ask.query.kind === 'name'
      ? `coalesce(instr(p.name_key, ${bind(ask.query.key)}) = 1 OR instr(p.name_key_en, ${bind(ask.query.key)}) = 1, 0) DESC,`
      : ''
  return db
    .prepare(
      `SELECT l.id, l.sign_in, l.role, d.title, l.status, l.name_fa, l.name_en, l.first_fa,
         l.last_fa, l.first_en, l.last_en,
         coalesce(p.first_name, '') AS record_first, coalesce(p.last_name, '') AS record_last,
         coalesce(p.first_name_en, '') AS record_first_en,
         coalesce(p.last_name_en, '') AS record_last_en,
         coalesce(p.name_key, '') AS record_key, coalesce(p.name_key_en, '') AS record_key_en
       FROM login l
         LEFT JOIN doctor d ON d.login_id = l.id
         LEFT JOIN login_patient me ON me.login_id = l.id AND me.relationship = 'self'
         LEFT JOIN patient p ON p.id = me.patient_id AND p.deleted_at IS NULL
           AND p.merged_into IS NULL
       WHERE ${conditions.join(' AND ')}
       ORDER BY ${first} l.id DESC LIMIT ${String(limit)}`,
    )
    .bind(...values)
}

/** SQL over `login l` and its own record `p`: every way `q` may name a login (or): the record's
 *  name, the whole email, the start of a sign-in number, or `typed` as a whole sign-in. The look-up
 *  and the acting page's Search both read with it, and with `holdsName` for the names a login holds
 *  itself, so Search never finds fewer than the look-up (bug cr-11-sit8-functional-3-01). */
export function loginWays(q: LookupQuery, typed: string, bind: Bind): string {
  if (q.kind === 'email') return `l.email = ${bind(q.email)}`
  if (q.kind === 'digits') {
    return q.numberStart === null ? '0' : beginsWith('l.sign_in', q.numberStart, bind)
  }
  const key = bind(q.key)
  return `instr(p.name_key, ${key}) > 0 OR instr(p.name_key_en, ${key}) > 0
    OR l.sign_in = ${bind(typed.toLowerCase())}`
}

/** SQL: the login `l` holds a name of its own. */
export const NAMED_LOGIN = "(l.name_fa || l.name_en || l.last_fa || l.last_en) <> ''"

export interface OwnNames {
  name_fa: string
  name_en: string
  first_fa: string
  last_fa: string
  first_en: string
  last_en: string
}

const ownNames = (r: OwnNames) => [
  r.name_fa,
  r.name_en,
  `${r.first_fa}${r.last_fa}`,
  `${r.first_en}${r.last_en}`,
]

/** Whether a name the login holds itself has the loose name `key` in it. */
export const holdsName = (r: OwnNames, key: string): boolean =>
  ownNames(r).some((n) => nameKey(n).includes(key))

function loginStatements(
  db: D1Database,
  ask: LoginAsk,
  limit: number,
  counted: boolean,
): D1PreparedStatement[] {
  const ways = (bind: Bind) => loginWays(ask.query, ask.typed, bind)
  const direct = loginQuery(db, ask, ways, limit, counted)
  if (ask.query.kind !== 'name') return [direct]
  return [direct, loginQuery(db, ask, () => NAMED_LOGIN, NAMED_MAX, counted)]
}

/** (Q25, BA-167) A login's name on a page: the one it holds in the page's language (`own`), else
 *  the person on its own record, by `nameFor`, else its sign-in. `typed`: that person's name as
 *  typed, when `name` is the English spelling of it. */
export function loginName(
  lang: CoreLang,
  own: string,
  record: PersonNames,
  signIn: string,
): { name: string; typed?: string } {
  if (own !== '') return { name: own }
  const typed = typedBeside(lang, record)
  return { name: nameFor(lang, record) || signIn, ...(typed === '' ? {} : { typed }) }
}

/** The two reads as one list: names that begin with the typed letters first, then newest. */
function loginHits(
  query: LookupQuery,
  results: readonly (readonly LoginRow[])[],
  lang: 'fa' | 'en',
  limit: number,
): LoginSuggestionVM[] {
  const [direct = [], named = []] = results
  const key = query.kind === 'name' ? query.key : ''
  const keys = (r: LoginRow) => [r.record_key, r.record_key_en, ...ownNames(r).map(nameKey)]
  const found = new Map(direct.map((r) => [r.id, r]))
  for (const r of named) if (holdsName(r, key)) found.set(r.id, r)
  const begins = (r: LoginRow) => (key !== '' && keys(r).some((k) => k.startsWith(key)) ? 1 : 0)
  return [...found.values()]
    .sort((a, b) => begins(b) - begins(a) || b.id - a.id)
    .slice(0, limit)
    .map((r) => {
      const own =
        lang === 'fa'
          ? r.name_fa || `${r.first_fa} ${r.last_fa}`.trim()
          : r.name_en || `${r.first_en} ${r.last_en}`.trim()
      const record = {
        first: r.record_first,
        last: r.record_last,
        firstEn: r.record_first_en,
        lastEn: r.record_last_en,
      }
      return {
        id: r.id,
        ...loginName(lang, own, record, r.sign_in),
        role: r.role,
        title: r.title,
        signIn: r.sign_in,
        disabled: r.status === 'disabled',
      }
    })
}

/** One patient login as the pick field shows it, or null. */
export async function loginChoice(
  db: D1Database,
  id: number,
  lang: 'fa' | 'en',
): Promise<LoginSuggestionVM | null> {
  const ask: LoginAsk = {
    query: { kind: 'email', email: '' },
    typed: '',
    patientsOnly: true,
    role: '',
  }
  const statement = loginQuery(db, ask, (bind) => `l.id = ${bind(id)}`, 1, false)
  const { results } = await statement.all<LoginRow>()
  return loginHits(ask.query, [results], lang, 1)[0] ?? null
}

/** Q15 for logins, on the same count as the patients'. Null: the limit is reached. */
export async function suggestedLogins(
  db: D1Database,
  login: number,
  at: number,
  ask: LoginAsk,
  lang: 'fa' | 'en',
): Promise<LoginSuggestionVM[] | null> {
  const limit = SUGGEST.max + 1
  const [counted, ...found] = await db.batch<LoginRow>([
    countStatement(db, login, at),
    ...loginStatements(db, ask, limit, true),
  ])
  if (counted?.meta.changes !== 1) return null
  return loginHits(
    ask.query,
    found.map((f) => f.results),
    lang,
    limit,
  )
}

/** The same rows for a form's Search button (Q16), which has the plain searches' limit: the caller
 *  takes it first. */
export async function foundLoginChoices(
  db: D1Database,
  ask: LoginAsk,
  lang: 'fa' | 'en',
  limit: number,
): Promise<LoginSuggestionVM[]> {
  const found = await db.batch<LoginRow>(loginStatements(db, ask, limit, false))
  return loginHits(
    ask.query,
    found.map((f) => f.results),
    lang,
    limit,
  )
}

/** The line that says a login reached the look-up's limit, and where (BA-130: the place of a
 *  patient look-up, else `logins` or `users`): at most one a minute, and nothing that was typed. */
export function suggestLimitStatement(
  db: D1Database,
  at: number,
  actor: number,
  actingAdmin: number | null,
  place: SuggestPlace | 'logins' | 'users',
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO audit (at, actor, acting_admin, action, patient_id, target_login, fields)
       SELECT ?1, ?2, ?3, 'suggest_limit', NULL, NULL, ?4
       WHERE NOT EXISTS (SELECT 1 FROM audit WHERE action = 'suggest_limit' AND at > ?1 - 60
         AND actor = ?2)`,
    )
    .bind(at, actor, actingAdmin, `place=${place}`)
}
