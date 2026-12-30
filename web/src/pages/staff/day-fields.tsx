// (cr-11-T127) The fields that the form to close a day and the form to open one share: a day, a
// time, the note, and where focus goes after a refusal (DS-169: the message stands by its field,
// with focus there; no summary above the form).
import {
  instantOf,
  monthsAhead,
  parseDay,
  type FieldError,
  type FieldName,
  type TehranDate,
} from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { daysDict } from '../../i18n/days.js'
import { FieldErr, fid, invalid, val, type StaffForm } from './parts.js'
import { useStaff } from './view.js'

const DAY_MS = 86_400_000
/** Every quarter hour from 06:00 to 22:00, as in the weekly hours. */
const TIMES = Array.from({ length: 65 }, (_, i) => {
  const min = 360 + i * 15
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
})

const later = (date: TehranDate, days: number): TehranDate =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)

/** The first field with an error, in the page's order: focus goes to it. */
export const firstWrong = (
  errors: readonly FieldError[],
  order: readonly FieldName[],
): FieldName | null => order.find((f) => errors.some((e) => e.field === f)) ?? null

const focusOn = (first: FieldName | null, field: FieldName) =>
  first === field ? 'field' : undefined

/** A day to choose, from `today` (the server's: no reader of the clock here) to `count` days from the
 *  form's own day `base`, and never past what staff may reach. Without `today` (optional until
 *  cr-11-T63) the list starts at `base`. What was sent stays chosen, `base` when nothing was; text
 *  that is no day stays as text, to be corrected. */
export function DayField({
  f,
  field,
  label,
  today,
  base,
  count,
  first,
}: {
  f: StaffForm
  field: 'date' | 'to_date'
  label: string
  today: TehranDate | undefined
  base: TehranDate | null
  count: number
  first: FieldName | null
}): ReactElement {
  const s = useStaff()
  const typed = val(f, field)
  const sent = parseDay(typed)
  const shared = {
    className: 'input',
    id: fid(f, field),
    name: field,
    'data-focus': focusOn(first, field),
    ...invalid(f, field),
  }
  const start = today ?? base
  if (start === null || (typed !== '' && sent === null))
    return (
      <div className="field">
        <label className="label" htmlFor={shared.id}>
          {label}
        </label>
        <input {...shared} autoComplete="off" maxLength={10} defaultValue={typed} />
        <FieldErr f={f} field={field} />
      </div>
    )
  const chosen = sent ?? base ?? start
  const from = base !== null && base > start ? base : start
  const reach = monthsAhead(start, s.config.booking.staff_months_ahead)
  const end = later(from, count - 1) < reach ? later(from, count - 1) : reach
  const days: TehranDate[] = []
  for (let d = start; d <= end; d = later(d, 1)) days.push(d)
  const all = days.includes(chosen) ? days : [...days, chosen].sort()
  return (
    <div className="field">
      <label className="label" htmlFor={shared.id}>
        {label}
      </label>
      <select {...shared} defaultValue={chosen}>
        {all.map((d) => (
          <option key={d} value={d}>
            {s.dayOf(d)}
          </option>
        ))}
      </select>
      <FieldErr f={f} field={field} />
    </div>
  )
}

export function TimeField({
  f,
  field,
  label,
  first,
}: {
  f: StaffForm
  field: 'from' | 'to'
  label: string
  first: FieldName | null
}): ReactElement {
  const s = useStaff()
  const value = val(f, field)
  const times = value === '' || TIMES.includes(value) ? TIMES : [...TIMES, value].sort()
  return (
    <div className="field">
      <label className="label" htmlFor={fid(f, field)}>
        {label}
      </label>
      <select
        className="input"
        id={fid(f, field)}
        name={field}
        defaultValue={value}
        data-focus={focusOn(first, field)}
        {...invalid(f, field)}
      >
        <option value="">{daysDict(s.lang).choose}</option>
        {times.map((t) => (
          <option key={t} value={t}>
            {s.digits(t)}
          </option>
        ))}
      </select>
      <FieldErr f={f} field={field} />
    </div>
  )
}

export function DayNote({ f, first }: { f: StaffForm; first: FieldName | null }): ReactElement {
  const s = useStaff()
  const w = daysDict(s.lang)
  return (
    <div className="field">
      <label className="label" htmlFor={fid(f, 'note')}>
        {w.note.replace(':', '')} <span className="optional">{w.noteOptional}</span>
      </label>
      <input
        className="input"
        id={fid(f, 'note')}
        name="note"
        maxLength={120}
        autoComplete="off"
        defaultValue={val(f, 'note')}
        data-focus={focusOn(first, 'note')}
        {...invalid(f, 'note')}
      />
      <FieldErr f={f} field="note" />
    </div>
  )
}

/** A group of tick or radio cards with its message under it. The first card takes the focus. */
export function Cards({
  f,
  field,
  legend,
  type,
  options,
  chosen,
  first,
  row = false,
  about,
}: {
  f: StaffForm
  field: FieldName
  legend: string
  type: 'radio' | 'checkbox'
  options: readonly { value: string; label: string }[]
  chosen: readonly string[]
  first: FieldName | null
  row?: boolean
  /** The id of the words the question is about, read with it. */
  about?: string
}): ReactElement {
  const wrong = invalid(f, field)
  const words = [about, wrong['aria-describedby']].filter(Boolean).join(' ') || undefined
  return (
    <fieldset className="field" id={fid(f, field)} aria-describedby={words}>
      <legend className="label">{legend}</legend>
      <div className={row ? 'choices choices--row' : 'choices'}>
        {options.map((o, i) => (
          <label className="choice" key={o.value}>
            {/* aria-invalid on each card, as on the public forms; axe accepts it */}
            {}
            <input
              type={type}
              name={field}
              value={o.value}
              defaultChecked={chosen.includes(o.value)}
              aria-invalid={wrong['aria-invalid']}
              aria-describedby={wrong['aria-describedby']}
              data-focus={i === 0 ? focusOn(first, field) : undefined}
            />
            <bdi>{o.label}</bdi>
          </label>
        ))}
      </div>
      <FieldErr f={f} field={field} />
    </fieldset>
  )
}

/** The Tehran day of a sent value, in words; '' when it is no day. */
export const sentDay = (f: StaffForm, field: 'date' | 'to_date'): TehranDate | null =>
  parseDay(val(f, field))

/** Whether two instants' days matter: a run shows the day beside each visit's time. */
export const isRun = (f: StaffForm): boolean => {
  const [from, to] = [sentDay(f, 'date'), sentDay(f, 'to_date')]
  return from !== null && to !== null && instantOf(from) < instantOf(to)
}
