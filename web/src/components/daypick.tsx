// (cr-11-T130; cr-11-69, R20f, BA-150, DS-163) A month's office days and their times as one list,
// for the phone booking and for moving a visit (T133). A day with free times is a native `details`
// that opens without script; the times of all of them are one radio group, so that the form holds
// one time at most. A full or a closed day says so in words and has nothing to open.
// (bug cr-11-sit5-accessibility-3-1; WCAG 2.1.1, BA-150, BA-158) A browser gives the Tab key one stop in
// a radio group: the chosen time, and in Chromium also the time that last had the focus. The times of
// every other day are passed over. So an opened day ends with a link to its first time, seen only
// while it has the focus (staff.css); from there the arrows and the space bar work as before.
import type { CoreLang, DayVM, SlotValue } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { digits } from '../format.js'
import { dayLabel, dayStart, timeLabel } from '../format-time.js'
import { dict } from '../i18n/index.js'
import { staffDict } from '../i18n/staff.js'
import { ErrorLine } from './form-parts.js'
import { Icon } from './icons.js'
import { Notice } from './notice.js'

/** The id of the month's heading, where a month button lands. */
export const monthHeadId = (id: string): string => `${id}-m`

/** The id of a day's first free time, where its link leads. */
const firstId = (id: string, day: DayVM): string => `${id}-${day.date}`

function Day({
  id,
  day,
  chosen,
  single,
  lang,
  error,
}: {
  id: string
  day: DayVM
  chosen: SlotValue
  /** The one day of the list: nothing is gained by keeping it closed. */
  single: boolean
  lang: CoreLang
  error: boolean
}): ReactElement {
  const t = dict(lang).forms.booking
  const name = dayLabel(dayStart(day), lang)
  const free = day.slots.filter((s) => s.state === 'free')
  if (day.state === 'closed' || free.length === 0)
    return (
      <p className="dp--off">
        <b>{name}</b>{' '}
        <small>{day.state === 'closed' ? t.closed : (t.noneOpen ?? t.noneFree)}</small>
      </p>
    )
  return (
    <details name={`${id}-day`} open={single || free.some((s) => s.value === chosen)}>
      <summary>
        <b>{name}</b>{' '}
        <small>{(t.openCount ?? t.far.free)(digits(String(free.length), lang))}</small>
        <Icon name="down" />
      </summary>
      <div className="slots" role="group" aria-label={name}>
        {free.map((s, i) => (
          <label className="slot" key={s.value}>
            {/* aria-invalid on each radio, as on the public forms; axe accepts it */}
            {/* eslint-disable-next-line jsx-a11y/role-supports-aria-props */}
            <input
              id={!single && i === 0 ? firstId(id, day) : undefined}
              type="radio"
              name="slot"
              value={s.value}
              defaultChecked={s.value === chosen}
              autoComplete="off" // Back chooses no time (BA-164): slots.tsx
              aria-invalid={error ? true : undefined}
            />
            <span>{timeLabel(s.startsAt, lang)}</span>
          </label>
        ))}
      </div>
      {single ? null : (
        <a className="dp__times" href={`#${firstId(id, day)}`}>
          {staffDict(lang).visit.timesOf(name)}
        </a>
      )}
    </details>
  )
}

export function DayPick({
  id,
  lang,
  legend,
  month,
  days,
  chosen,
  none,
  hint,
  error,
}: {
  id: string
  lang: CoreLang
  legend: string
  /** "اسفند ۱۴۰۵", after the legend; null when the server names no month. */
  month: string | null
  days: readonly DayVM[]
  chosen: SlotValue
  /** The sentence in place of the list when no day is sent. */
  none: string
  /** The sentence under the list. */
  hint: string
  error: string | null
}): ReactElement {
  return (
    <>
      <fieldset
        className="field"
        id={id}
        tabIndex={error === null ? undefined : -1}
        aria-describedby={error === null ? `${id}-h` : `${id}-e ${id}-h`}
      >
        <legend className="label" id={monthHeadId(id)} tabIndex={-1}>
          {legend}
          {month === null ? null : (
            <>
              {' '}
              <span className="optional">{month}</span>
            </>
          )}
        </legend>
        {days.length === 0 ? (
          <Notice line lang={lang}>
            {none}
          </Notice>
        ) : (
          <ol className="daypick">
            {days.map((d) => (
              <li key={d.date}>
                <Day
                  id={id}
                  day={d}
                  chosen={chosen}
                  single={days.length === 1}
                  lang={lang}
                  error={error !== null}
                />
              </li>
            ))}
          </ol>
        )}
        {error === null ? null : <ErrorLine id={`${id}-e`}>{error}</ErrorLine>}
      </fieldset>
      <p className="hint" id={`${id}-h`}>
        {hint}
      </p>
    </>
  )
}
