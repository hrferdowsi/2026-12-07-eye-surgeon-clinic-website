// A request to be called (R23, R25b, R28) or from abroad (R15), and the daily request ceiling
// (D12; architecture section 7): openapi.yaml rule 16 steps 5 to 7 and the insert, in one
// immediate transaction. A refusal is a value; only faults throw.
import type { AbroadData, Lang, RequestData, SiteConfig } from '@clinic/shared'
import { nowSeconds, type Clock } from '../clock.js'
import {
  immediate,
  insertRequest,
  newRequestByEmail,
  newRequestByPhone,
  requestByToken,
  requestsCreated,
  type Db,
  type NewRequest,
  type RequestKey,
} from '../db/index.js'
import { calendar } from './calendar.js'
import { windowAt } from './grid.js'
import { newReference, newViewKey } from './keys.js'

export type RequestInput =
  { kind: 'call'; data: RequestData } | { kind: 'abroad'; data: AbroadData }

export type RequestResult =
  /** `repeat`: an earlier request answers this one and nothing was stored (R25b). */
  { kind: 'stored'; viewKey: string; repeat: boolean } | { kind: 'ceiling' }

/** D12: requests that arrived today (Tehran) have reached the configured ceiling. */
export function requestCeilingReached(db: Db, config: SiteConfig, now: number): boolean {
  const { from } = windowAt(config, now)
  return requestsCreated(db, from, from + 86_400) >= config.booking.daily_request_ceiling
}

/** Step 6: the same phone (or, with no phone, the same email) has a request still `new`. */
function earlierOpen(db: Db, input: RequestInput): RequestKey | undefined {
  if (input.kind === 'call') return newRequestByPhone(db, input.data.phone.e164, 'call')
  const { phone, email } = input.data
  if (phone !== null) return newRequestByPhone(db, phone.e164, 'abroad')
  return email === null ? undefined : newRequestByEmail(db, email, 'abroad')
}

function rowOf(
  input: RequestInput,
): Omit<NewRequest, 'reference' | 'view_key' | 'cause' | 'lang' | 'created_at'> {
  const d = input.data
  if (input.kind === 'call') {
    return {
      form_token: d.token,
      kind: 'call',
      name: d.name,
      phone: input.data.phone.e164,
      email: null,
      country: null,
      country_other: null,
      reach_by: 'call',
      reason: d.reason,
      preferred_days: input.data.days.join(','),
      note: d.note,
    }
  }
  const a = input.data
  return {
    form_token: a.token,
    kind: 'abroad',
    name: a.name,
    phone: a.phone?.e164 ?? null,
    email: a.email,
    country: 'code' in a.country ? a.country.code : 'other',
    country_other: 'other' in a.country ? a.country.other : null,
    reach_by: a.via,
    reason: a.reason,
    preferred_days: '',
    note: a.note,
  }
}

export function submitRequest(
  db: Db,
  config: SiteConfig,
  clock: Clock,
  input: RequestInput,
  lang: Lang,
): RequestResult {
  const now = nowSeconds(clock)
  return immediate(db, (): RequestResult => {
    // (5) Repeat by token.
    const token = input.data.token
    const byToken = token === null ? undefined : requestByToken(db, token)
    if (byToken) return { kind: 'stored', viewKey: byToken.view_key, repeat: true }
    // (6) Repeat by phone or email.
    const open = earlierOpen(db, input)
    if (open) return { kind: 'stored', viewKey: open.view_key, repeat: true }
    // (7) D12.
    if (requestCeilingReached(db, config, now)) return { kind: 'ceiling' }

    const viewKey = newViewKey()
    insertRequest(db, {
      ...rowOf(input),
      reference: newReference(db),
      view_key: viewKey,
      // The diary at this moment (openapi.yaml /request/ 303).
      cause: calendar(db, config, clock).requestFirstCause ?? 'chosen',
      lang,
      created_at: now,
    })
    return { kind: 'stored', viewKey, repeat: false }
  })
}
