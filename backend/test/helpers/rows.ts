import { NAMES, PHONES } from '@clinic/shared/fixtures'
import type { NewBooking } from '../../src/db/index.js'

let n = 0

/** A web booking row with unique reference and view key; times in UTC seconds. */
export function bookingRow(startsAt: number, over: Partial<NewBooking> = {}): NewBooking {
  n += 1
  return {
    reference: String(10_000_000 + n),
    view_key: `view-key-${String(n).padStart(13, '0')}`,
    form_token: null,
    starts_at: startsAt,
    ends_at: startsAt + 15 * 60,
    name: NAMES.fa,
    phone: PHONES.mobile,
    is_child: 0,
    age: null,
    reason: 'strabismus',
    note: '',
    heard_from: null,
    lang: 'fa',
    source: 'web',
    created_at: startsAt - 86_400,
    ...over,
  }
}
