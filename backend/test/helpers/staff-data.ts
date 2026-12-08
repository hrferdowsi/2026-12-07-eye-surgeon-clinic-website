// Rows for the staff tests, at Tehran times written as slot values (standards section 8 data).
import { fromSlotValue } from '@clinic/shared'
import { NAMES, PHONES } from '@clinic/shared/fixtures'
import { insertRequest, type Db, type NewRequest } from '../../src/db/index.js'
import { seconds } from '../../src/diary/index.js'

/** UTC seconds of a Tehran time "YYYY-MM-DDTHH:mm". */
export function tehran(slot: string): number {
  const instant = fromSlotValue(slot)
  if (instant === null) throw new Error(`not a Tehran time: ${slot}`)
  return seconds(instant)
}

let n = 0

/** A request row with a unique reference and view key. */
export function addRequest(db: Db, over: Partial<NewRequest> = {}): number {
  n += 1
  return insertRequest(db, {
    reference: String(50_000_000 + n),
    view_key: `request-key-${String(n).padStart(11, '0')}`,
    form_token: null,
    kind: 'call',
    cause: 'chosen',
    name: NAMES.fa2,
    phone: PHONES.mobile2,
    email: null,
    country: null,
    country_other: null,
    reach_by: 'call',
    reason: 'eyelids',
    preferred_days: 'sat,wed',
    note: '',
    lang: 'fa',
    created_at: tehran('2026-12-12T09:00'),
    ...over,
  })
}
