// (cr-11-T120; R20f, BA-150, DS-162) "Go to another date": every bookable week behind one control in
// the shown week's heading row. A native `details` and plain links to weeks that are already in the
// page, so it opens and leads without script and asks the server for nothing. It stands in the first
// week's row; forms.js takes it along to the week it shows, closes it after a choice, and on Escape.
import type { DayVM, Lang, WeekVM } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { digits } from '../format.js'
import { dayLabel, dayOfWeek, dayStart, weekRange } from '../format-time.js'
import { dict } from '../i18n/index.js'
import { Icon } from './icons.js'

/** The heading of a week, where a jump lands. */
export const weekHeadId = (index: number): string => `week-${String(index + 1)}-h`

const freeOf = (day: DayVM): number => day.slots.filter((s) => s.state === 'free').length

function WeekDay({
  day,
  href,
  lang,
  closedBy,
  inside,
}: {
  day: DayVM
  href: string
  lang: Lang
  inside: boolean
  closedBy: (day: DayVM) => string
}): ReactElement {
  const t = dict(lang).forms.booking
  const free = freeOf(day)
  const name = <b>{dayOfWeek(dayStart(day), lang)}</b>
  if (free > 0)
    return (
      <a href={href}>
        {name}{' '}
        <small>
          {((inside ? t.openCount : undefined) ?? t.far.free)(digits(String(free), lang))}
        </small>
      </a>
    )
  return (
    <span className="wk">
      {name}{' '}
      {day.state === 'closed' ? (
        <small>
          {t.closed}
          <span className="vh">{`. ${closedBy(day)}`}</span>
        </small>
      ) : (
        <small>{(inside ? t.noneOpen : undefined) ?? t.noneFree}</small>
      )}
    </span>
  )
}

/** `closedBy`: the sentence for a closed day, which names the office or the doctor (MK-93). */
export function Weeks({
  weeks,
  lang,
  closedBy,
  callOnly,
  inside = false,
}: {
  weeks: readonly WeekVM[]
  lang: Lang
  /** (cr-11-T123) No second way after the last day: the office is called. */
  callOnly: boolean
  /** On the patient page (MK-35). */
  inside?: boolean
  closedBy: (day: DayVM) => string
}): ReactElement | null {
  const t = dict(lang).forms.booking
  const last = weeks.at(-1)?.days.at(-1)
  if (last === undefined) return null
  return (
    <details className="weeks">
      <summary>
        <Icon name="calendar" />
        <span>{t.far.open}</span>
        <Icon name="down" />
      </summary>
      <div className="weeks__panel">
        <ol className="weeks__list">
          {weeks.map((w, i) => (
            <li key={weekHeadId(i)}>
              <h3 className="weeks__wk">{t.week(weekRange(w.days, lang))}</h3>
              <ul className="weeks__days">
                {w.days.map((d) => (
                  <li key={d.date}>
                    <WeekDay
                      day={d}
                      href={`#${weekHeadId(i)}`}
                      lang={lang}
                      closedBy={closedBy}
                      inside={inside}
                    />
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
        <p className="weeks__end">
          {(callOnly ? t.far.endCall : t.far.end)(dayLabel(dayStart(last), lang))}
        </p>
      </div>
    </details>
  )
}
