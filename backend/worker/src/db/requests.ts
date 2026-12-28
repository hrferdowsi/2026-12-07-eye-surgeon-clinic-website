// Queries on `request` (architecture section 4; R23, R25b, R15; D12; ported from
// backend/src/db/requests.ts). A request is written by one guarded statement: the daily ceiling
// and the cross-table reference are checked inside the insert.
import type { AllLang, NameVM, Whom } from '@clinic/shared/core'
import type { D1Database } from '../bindings.js'
import { codeOf } from './phone.js'
import { first, guardedInsert, type Inserted } from './run.js'

export type RequestKind = 'call' | 'abroad'

export interface NewRequest {
  reference: string
  view_key: string
  form_token: string | null
  kind: RequestKind
  cause: 'chosen' | 'none_free' | 'paused'
  name: string
  /** (cr-11, Q1) The split name; null or absent for a page from before cr-11. */
  person?: NameVM | null
  phone: string | null
  email: string | null
  /** (cr-11, Q5) Null for a request from abroad. */
  whom?: Whom | null
  country: string | null
  country_other: string | null
  reach_by: 'call' | 'whatsapp' | 'email'
  reason: string
  /** Weekdays joined by commas, e.g. "sat,wed". */
  preferred_days: string
  note: string
  lang: AllLang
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

/** D12: inserts unless `max` requests already arrived in [from, to), a booking holds the
 *  reference, or (cr-11, Q20) the form of this kind is off in the page's language. Every request
 *  comes from the web. */
export function insertRequestGuarded(
  db: D1Database,
  row: NewRequest,
  ceiling: { from: number; to: number; max: number },
): Promise<Inserted> {
  return guardedInsert(
    db,
    'request',
    `INSERT INTO request (reference, view_key, form_token, kind, cause, name, phone, email,
       country, country_other, reach_by, reason, preferred_days, note, lang, created_at,
       first_name, last_name, first_name_en, last_name_en, phone_cc, whom)
     SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16,
       ?20, ?21, ?22, ?23, ?24, ?25
     WHERE NOT EXISTS (SELECT 1 FROM booking WHERE reference = ?1)
       AND (SELECT count(*) FROM request WHERE created_at >= ?17 AND created_at < ?18) < ?19
       AND NOT EXISTS (SELECT 1 FROM site_switch WHERE feature = ?4 AND place = 'public'
         AND lang = ?15 AND is_on = 0)`,
    [
      row.reference,
      row.view_key,
      row.form_token,
      row.kind,
      row.cause,
      row.name,
      row.phone,
      row.email,
      row.country,
      row.country_other,
      row.reach_by,
      row.reason,
      row.preferred_days,
      row.note,
      row.lang,
      row.created_at,
      ceiling.from,
      ceiling.to,
      ceiling.max,
      row.person?.first ?? '',
      row.person?.last ?? '',
      row.person?.firstEn ?? '',
      row.person?.lastEn ?? '',
      codeOf(row.phone),
      row.whom ?? null,
    ],
  )
}

export function requestByToken(db: D1Database, token: string): Promise<RequestKey | null> {
  return first<RequestKey>(db, 'SELECT id, view_key FROM request WHERE form_token = ?1', token)
}

/** Requests that arrived in [from, to). */
export async function requestsCreated(db: D1Database, from: number, to: number): Promise<number> {
  const row = await first<{ n: number }>(
    db,
    'SELECT count(*) AS n FROM request WHERE created_at >= ?1 AND created_at < ?2',
    from,
    to,
  )
  return row?.n ?? 0
}

export function requestByViewKey(
  db: D1Database,
  viewKey: string,
): Promise<RequestDoneRecord | null> {
  return first<RequestDoneRecord>(
    db,
    'SELECT reference, kind, phone FROM request WHERE view_key = ?1',
    viewKey,
  )
}
