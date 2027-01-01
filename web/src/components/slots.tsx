// (cr-8, cr-11-T18, cr-11-T120; moved out of the booking page in cr-11-T56) One week of times: its heading row
// with "earlier week", "later week" and, in the first, the list of weeks; then a panel for each day
// with its times, a taken one crossed out. The public booking page and the patient page draw the same
// (R20f, BA-150). Every week is in the page: forms.js and account.js show one at a time.
import type { DayVM, Lang, SlotVM, WeekVM, Whom } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { digits } from '../format.js'
import { dayLabel, dayStart, slotLabel, timeLabel, weekRange } from '../format-time.js'
import { coreDict, dict } from '../i18n/index.js'
import { isCoreLang } from '../i18n/langs.js'
import { Weeks, weekHeadId } from './weeks.js'

export const slotId = (value: string) => `s-${value.replace(/[^0-9]/g, '')}`

function Slot({ slot, lang, chosen }: { slot: SlotVM; lang: Lang; chosen: string }): ReactElement {
  const time = timeLabel(slot.startsAt, lang)
  if (slot.state === 'taken')
    return (
      <span className="slot slot--taken">
        <s>{time}</s>
        <span className="vh">{dict(lang).forms.booking.taken}</span>
      </span>
    )
  return (
    <label className="slot">
      <input
        type="radio"
        name="slot"
        id={slotId(slot.value)}
        value={slot.value}
        defaultChecked={slot.value === chosen}
        data-say={slotLabel(slot.startsAt, lang)}
        // (bug cr-11-sit6-functional-3-02; R25 (f), BA-164) After Back the browser puts a choice back
        // by its place in the list, where another time now stands: it is told not to.
        autoComplete="off"
      />
      <span>{time}</span>
    </label>
  )
}

/** Dr Ferdousi in the Arabic and Tajik pages, which offer no other calendar (R20d). */
const DOCTOR = { ar: 'الدكتور فردوسي', tg: 'Духтур Фирдавсӣ' } as const

/** (cr-11-T120, MK-93) A closed day says whose closure it is, and never why. */
const closedLine =
  (lang: Lang, whom: Whom) =>
  (day: DayVM): string => {
    const t = dict(lang).forms.booking
    if (day.closedBy !== 'doctor') return t.closedLine
    return t.closedDoctor(isCoreLang(lang) ? coreDict(lang).forms.whom[whom].name : DOCTOR[lang])
  }

const freeOf = (day: DayVM): SlotVM[] => day.slots.filter((s) => s.state === 'free')

/** A day's name and how many of its times are free. */
function DayWords({
  day,
  lang,
  inside,
}: {
  day: DayVM
  lang: Lang
  inside: boolean
}): ReactElement {
  const t = dict(lang).forms.booking
  const free = freeOf(day).length
  const note =
    day.state === 'closed'
      ? t.closed
      : free === 0
        ? ((inside ? t.noneOpen : undefined) ?? t.noneFree)
        : ((inside ? t.openCount : undefined) ?? t.freeCount)(digits(String(free), lang))
  return (
    <>
      {dayLabel(dayStart(day), lang)} <small>{note}</small>
    </>
  )
}

function Day({
  day,
  lang,
  chosen,
  whom,
  inside,
}: {
  day: DayVM
  lang: Lang
  chosen: string
  whom: Whom
  inside: boolean
}): ReactElement {
  return (
    <fieldset className={day.state === 'closed' ? 'day day--closed' : 'day'}>
      <legend>
        <DayWords day={day} lang={lang} inside={inside} />
      </legend>
      {day.state === 'closed' ? (
        <p>{closedLine(lang, whom)(day)}</p>
      ) : (
        <div className="slots">
          {day.slots.map((s) => (
            <Slot key={s.value} slot={s} lang={lang} chosen={chosen} />
          ))}
        </div>
      )}
    </fieldset>
  )
}

export function Week({
  week,
  index,
  weeks,
  lang,
  chosen,
  whom,
  callOnly,
  inside = false,
}: {
  week: WeekVM
  index: number
  weeks: readonly WeekVM[]
  lang: Lang
  chosen: string
  whom: Whom
  callOnly: boolean
  /** On the patient page, whose words are not all the public page's (MK-35). */
  inside?: boolean
}): ReactElement {
  const t = dict(lang).forms.booking
  const id = `week-${String(index + 1)}`
  const open = week.days.find((d) => freeOf(d).length > 0)
  return (
    <div className="week-block" id={id} data-week={index}>
      <div className="week-head">
        <h2 id={weekHeadId(index)} tabIndex={-1}>
          <small>{t.orAnother}</small>
          {t.week(weekRange(week.days, lang))}
        </h2>
        <div className="pager">
          {index > 0 ? (
            <a className="btn btn--line btn--s" href={`#week-${String(index)}`} data-pager="prev">
              {t.earlier}
            </a>
          ) : null}
          {index < weeks.length - 1 ? (
            <a
              className="btn btn--line btn--s"
              href={`#week-${String(index + 2)}`}
              data-pager="next"
            >
              {t.later}
            </a>
          ) : null}
        </div>
        {index === 0 ? (
          <Weeks
            weeks={weeks}
            lang={lang}
            closedBy={closedLine(lang, whom)}
            callOnly={callOnly}
            inside={inside}
          />
        ) : null}
      </div>
      {/* (bug cr-11-sit4-accessibility-2-4) Without the script the Tab key passes this week's times over
          once a time of another week has had focus: a link leads to the first (slots.css). */}
      {open === undefined ? null : (
        <a className="to-times" href={`#${slotId(freeOf(open)[0]?.value ?? '')}`}>
          <DayWords day={open} lang={lang} inside={inside} />
        </a>
      )}
      <div className="days">
        {week.days.map((d) => (
          <Day key={d.date} day={d} lang={lang} chosen={chosen} whom={whom} inside={inside} />
        ))}
      </div>
    </div>
  )
}
