// Queries on `request` (architecture section 4; R23, R25b, R15; D12). Times are UTC seconds.
import type { Db } from './open.js'
import { perConnection } from './statements.js'

export type RequestKind = 'call' | 'abroad'

export interface NewRequest {
  reference: string
  view_key: string
  form_token: string | null
  kind: RequestKind
  cause: 'chosen' | 'none_free' | 'paused'
  name: string
  phone: string | null
  email: string | null
  country: string | null
  country_other: string | null
  reach_by: 'call' | 'whatsapp' | 'email'
  reason: string
  /** Weekdays joined by commas, e.g. "sat,wed". */
  preferred_days: string
  note: string
  lang: 'fa' | 'en'
  created_at: number
}

export interface RequestKey {
  id: number
  view_key: string
}

export interface RequestDoneRecord {
  reference: string
  kind: RequestKind
  phone: string | null
}

const queries = perConnection((db: Db) => ({
  insert: db.prepare<NewRequest>(
    `INSERT INTO request (reference, view_key, form_token, kind, cause, name, phone, email,
       country, country_other, reach_by, reason, preferred_days, note, lang, created_at)
     VALUES (@reference, @view_key, @form_token, @kind, @cause, @name, @phone, @email,
       @country, @country_other, @reach_by, @reason, @preferred_days, @note, @lang, @created_at)`,
  ),
  byToken: db.prepare<[string], RequestKey>(
    'SELECT id, view_key FROM request WHERE form_token = ?',
  ),
  newByPhone: db.prepare<{ phone: string; kind: RequestKind }, RequestKey>(
    `SELECT id, view_key FROM request
     WHERE phone = @phone AND kind = @kind AND status = 'new' ORDER BY id LIMIT 1`,
  ),
  newByEmail: db.prepare<{ email: string; kind: RequestKind }, RequestKey>(
    `SELECT id, view_key FROM request
     WHERE email = @email AND kind = @kind AND status = 'new' ORDER BY id LIMIT 1`,
  ),
  createdBetween: db.prepare<{ from: number; to: number }, { n: number }>(
    'SELECT count(*) AS n FROM request WHERE created_at >= @from AND created_at < @to',
  ),
  byViewKey: db.prepare<[string], RequestDoneRecord>(
    'SELECT reference, kind, phone FROM request WHERE view_key = ?',
  ),
}))

export function insertRequest(db: Db, row: NewRequest): number {
  return Number(queries(db).insert.run(row).lastInsertRowid)
}

export function requestByToken(db: Db, token: string): RequestKey | undefined {
  return queries(db).byToken.get(token)
}

/** R25b: the oldest request of `kind` from `phone` still `new`. */
export function newRequestByPhone(
  db: Db,
  phone: string,
  kind: RequestKind,
): RequestKey | undefined {
  return queries(db).newByPhone.get({ phone, kind })
}

/** As newRequestByPhone, for an abroad request sent with an email and no phone. */
export function newRequestByEmail(
  db: Db,
  email: string,
  kind: RequestKind,
): RequestKey | undefined {
  return queries(db).newByEmail.get({ email, kind })
}

/** Requests that arrived in [from, to). Every request comes from the web (D12). */
export function requestsCreated(db: Db, from: number, to: number): number {
  return queries(db).createdBetween.get({ from, to })?.n ?? 0
}

export function requestByViewKey(db: Db, viewKey: string): RequestDoneRecord | undefined {
  return queries(db).byViewKey.get(viewKey)
}
