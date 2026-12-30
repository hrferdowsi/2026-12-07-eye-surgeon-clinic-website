// (cr-11-T130; cr-11-69, R20f, BA-150, DS-163; openapi Q24) The thirteen months the staff may reach,
// drawn as pills. In a form that already holds what was typed they are its own submit buttons, so
// that a press keeps all of it and works without script.
import { instantOf, type CoreLang, type MonthVM, type TehranDate } from '@clinic/shared/core'
import type { ReactElement } from 'react'

const formats: Partial<Record<CoreLang, Intl.DateTimeFormat>> = {}

/** "اسفند" and "۱۴۰۵" on a Persian page, "March" and "2027" on an English one. */
function partsOf(first: TehranDate, lang: CoreLang): { month: string; year: string } {
  const format = (formats[lang] ??= new Intl.DateTimeFormat(
    lang === 'fa' ? 'fa-IR-u-ca-persian' : 'en-GB',
    { timeZone: 'Asia/Tehran', month: 'long', year: 'numeric' },
  ))
  const parts = format.formatToParts(new Date(instantOf(first)))
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return { month: get('month'), year: get('year') }
}

/** "اسفند ۱۴۰۵", "March 2027". */
export function monthLabel(first: TehranDate, lang: CoreLang): string {
  const { month, year } = partsOf(first, lang)
  return `${month} ${year}`
}

/** What each pill says: the year stands on the first month, on the last, which has the first one's
 *  name again, and on the first month of a new year. */
export function pillNames(
  months: readonly MonthVM[],
  lang: CoreLang,
): { month: string; year: string }[] {
  let before = ''
  return months.map((m, i) => {
    const { month, year } = partsOf(m.first, lang)
    const named = year !== before || i === months.length - 1
    before = year
    return { month, year: named ? year : '' }
  })
}

export function MonthButtons({
  months,
  lang,
  label,
  action,
}: {
  months: readonly MonthVM[]
  lang: CoreLang
  /** The name of the group. */
  label: string
  /** The form's own address with the fragment of the month's heading: the answer opens there, with
   *  focus on it, by the browser alone. */
  action: string
}): ReactElement {
  const names = pillNames(months, lang)
  return (
    <div role="group" aria-label={label}>
      <ol className="months">
        {months.map((m, i) => (
          <li key={m.first}>
            {/* `formnovalidate`: a field still empty does not hold a month back (review round 11). */}
            <button
              type="submit"
              name="month"
              value={m.first}
              formAction={action}
              formNoValidate
              aria-current={m.current ? 'true' : undefined}
            >
              <span>{names[i]?.month}</span>
              {names[i]?.year === '' ? null : <small> {names[i]?.year}</small>}
            </button>
          </li>
        ))}
      </ol>
    </div>
  )
}
