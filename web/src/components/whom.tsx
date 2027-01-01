// (cr-11-T18, cr-11-T19; R20d, DS-106) Whom to see: Dr Ferdousi or the optometrist, Persian and
// English. On the booking page the two are links, one page for each calendar (openapi.yaml Q5), so
// the choice works without a script; on the "Request a call" page they are radio buttons. Both have
// the look of `.choice`.
import { paths, portalPaths, type CoreLang, type Lang, type Whom } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { coreDict } from '../i18n/index.js'
import { isCoreLang } from '../i18n/langs.js'
import { fieldId, value, type FormCtx } from './form-parts.js'

const WHOM: readonly Whom[] = ['doctor', 'optometrist']

/** The booking page of each calendar. */
export const bookingPath = (lang: Lang, whom: Whom): string =>
  whom === 'optometrist' && isCoreLang(lang)
    ? portalPaths.bookingRoutine(lang)
    : paths.booking(lang)

/** "Request a call"; from the optometrist's page, with the optometrist chosen. */
export const requestPath = (lang: CoreLang, whom: Whom = 'doctor'): string =>
  `${paths.request(lang)}${whom === 'optometrist' ? 'optometrist/' : ''}`

function Words({ lang, whom }: { lang: CoreLang; whom: Whom }): ReactElement {
  const { name, line } = coreDict(lang).forms.whom[whom]
  return (
    <span>
      <b>{name}</b>
      <small>{line}</small>
    </span>
  )
}

export function WhomLinks({ lang, current }: { lang: CoreLang; current: Whom }): ReactElement {
  return (
    <nav className="field who" aria-labelledby="whom-h">
      <p className="label" id="whom-h">
        {coreDict(lang).forms.whom.legend}
      </p>
      <div className="choices">
        {WHOM.map((w) => (
          <a
            className="choice"
            key={w}
            href={bookingPath(lang, w)}
            aria-current={w === current ? 'page' : undefined}
          >
            <Words lang={lang} whom={w} />
          </a>
        ))}
      </div>
    </nav>
  )
}

export function WhomRadios({
  f,
  lang,
  whom = 'doctor',
  legend,
}: {
  f: FormCtx
  lang: CoreLang
  whom?: Whom | undefined
  /** (cr-11-T56) Where the question is not about the reader. */
  legend?: string
}): ReactElement {
  const chosen = value(f, 'whom') || whom
  return (
    <fieldset className="field who" id={fieldId(f, 'whom')}>
      <legend className="label">{legend ?? coreDict(lang).forms.whom.legend}</legend>
      <div className="choices">
        {WHOM.map((w) => (
          <label className="choice" key={w}>
            <input type="radio" name="whom" value={w} defaultChecked={w === chosen} />
            <Words lang={lang} whom={w} />
          </label>
        ))}
      </div>
    </fieldset>
  )
}
