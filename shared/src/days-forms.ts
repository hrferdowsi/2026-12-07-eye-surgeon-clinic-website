// (cr-11, openapi.yaml Q21 and Q22, R33a, BA-145) The rules of ClosureForm and OpeningForm. What
// needs the data (a visit inside, a day the doctor works, a closed day) is the server's.
import { Fields, LIMITS, many, one, type FormBody, type FormResult } from './form-fields.js'
import { parseDay } from './jalali.js'
import { cleanText, lengthOf, normaliseDigits } from './text.js'
import { monthsAhead } from './time.js'
import type { FieldName, TehranDate } from './types.js'

export interface HourSpan {
  from: string
  to: string
}

export interface ClosureData {
  /** The first day. */
  date: TehranDate
  /** (cr-11) The last day of a run; `date` for one day. */
  toDate: TehranDate
  /** Null for the whole day. */
  hours: HourSpan | null
  /** (cr-11, Q22) Do the booked visits inside still take place? Null: not answered. */
  stand: boolean | null
  note: string
}

export interface OpeningData {
  date: TehranDate
  /** Doctor ids, each once, in the order sent. */
  doctors: number[]
  hours: HourSpan
  note: string
}

/** The days staff may act on: today to `monthsMax` months ahead (`booking.staff_months_ahead`). */
export interface DayRange {
  today: TehranDate
  monthsMax: number
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/

/** Undefined when nothing was typed; null, with its error, when it is no day staff may act on. */
function day(f: Fields, field: FieldName, range: DayRange): TehranDate | null | undefined {
  const typed = f.digits(field)
  if (typed === '') return undefined
  const date = parseDay(typed)
  const inside =
    date !== null && date >= range.today && date <= monthsAhead(range.today, range.monthsMax)
  return inside ? date : f.fail(field, 'invalid')
}

/** `notAfter`: the word for an end that is not after its start. */
function hoursOf(f: Fields, notAfter: 'order' | 'invalid' = 'order'): HourSpan {
  const [from, to] = [f.digits('from'), f.digits('to')]
  if (from === '') f.fail('from', 'required')
  else if (!HHMM.test(from)) f.fail('from', 'invalid')
  if (to === '') f.fail('to', 'required')
  else if (!HHMM.test(to)) f.fail('to', 'invalid')
  else if (HHMM.test(from) && to <= from) f.fail('to', notAfter)
  return { from, to }
}

function noteOf(f: Fields, body: FormBody): string {
  const note = cleanText(one(body, 'note'))
  f.values.note = note
  if (lengthOf(note) > LIMITS.closureNoteMax) f.fail('note', 'too_long')
  return note
}

/** POST /staff/closures/ (ClosureForm). `today` is the Tehran day now, from the caller's clock.
 *  A run with `span=hours` is refused on `to_date`: hours belong to one day. */
export function closureForm(
  body: FormBody,
  today: TehranDate,
  monthsMax = 12,
): FormResult<ClosureData> {
  const f = new Fields(body)
  const range = { today, monthsMax }
  const date = day(f, 'date', range)
  if (date === undefined) f.fail('date', 'required')
  const last = f.sent('to_date') ? day(f, 'to_date', range) : undefined
  const span = f.choice('span', ['day', 'hours'] as const)
  if (last && date) {
    if (last < date) f.fail('to_date', 'order')
    else if (span === 'hours' && last !== date) f.fail('to_date', 'invalid')
  }
  // The page before cr-11 sends no `to_date` and knows only `invalid` (gone in cr-11-T63).
  const hours = span === 'hours' ? hoursOf(f, f.sent('to_date') ? 'order' : 'invalid') : null
  const stand = (['yes', 'no'] as const).find((v) => v === one(body, 'stand')) ?? null
  if (stand) f.values.stand = stand
  const note = noteOf(f, body)
  const first = date ?? ''
  return f.result(() => ({
    date: first,
    toDate: last ?? first,
    hours,
    stand: stand === null ? null : stand === 'yes',
    note,
  }))
}

/** POST /staff/closures/openings/ (OpeningForm). */
export function openingForm(
  body: FormBody,
  today: TehranDate,
  monthsMax = 12,
): FormResult<OpeningData> {
  const f = new Fields(body)
  const date = day(f, 'date', { today, monthsMax })
  if (date === undefined) f.fail('date', 'required')
  const sent = many(body, 'doctors').map((v) => normaliseDigits(cleanText(v)))
  f.values.doctors = sent
  if (sent.length === 0) f.fail('doctors', 'required')
  else if (!sent.every((v) => /^[1-9]\d{0,15}$/.test(v))) f.fail('doctors', 'invalid')
  const hours = hoursOf(f)
  const note = noteOf(f, body)
  return f.result(() => ({
    date: date ?? '',
    doctors: [...new Set(sent.map(Number))],
    hours,
    note,
  }))
}
