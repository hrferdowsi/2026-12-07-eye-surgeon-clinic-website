// (cr-11-T124; R22b, BA-141, DS-166, MK-89) The visit on paper: a block that only prints, the same
// sheet from the button and from the browser's own print, on the public confirmation and the
// portal's. It never holds the patient's phone or email, the reason or the note: with the reference,
// the phone cancels the visit. The name stands on it only while the page has it (Q6).
import { paths, type Lang, type Reference, type SiteConfig, type Whom } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import { formatPhone, hoursLine } from '../format.js'
import { persianDate, referenceLabel, whenLabel } from '../format-time.js'
import { dict } from '../i18n/index.js'
import { Icon } from './icons.js'
import { OfficeMap } from './map.js'

export interface SlipVisit {
  reference: Reference
  startsAt: string
  /** Null while the server does not say whom. */
  whom: Whom | null
  /** The optometrist's, or the doctor's as the portal names him; empty when there is none. */
  whomName: string
  patient: string | null
  /** (cr-11-T131, R33b) The office closed the day: the paper says so too. */
  mustChange?: boolean | undefined
}

export function VisitSlip({
  config,
  lang,
  visit,
}: {
  config: SiteConfig
  lang: Lang
  visit: SlipVisit
}): ReactElement {
  const done = dict(lang).forms.done
  const t = done.slip
  const { whom } = visit
  const name =
    whom === 'doctor' ? visit.whomName || config.doctor.name[lang] : visit.whomName || t.optometrist
  const [before, after] = t.foot
  return (
    <div className="slip slip--visit">
      <p className="slip__top">{t.top(config.doctor.name[lang])}</p>
      <h2>{t.heading}</h2>
      {visit.mustChange === true ? (
        <p className="slip__must">
          {done.mustChange} <bdi dir="ltr">{formatPhone(config.office.phone, lang)}</bdi>
        </p>
      ) : null}
      <dl>
        <div>
          <dt>{t.reference}</dt>
          <dd>
            <b className="slip__ref" dir="ltr">
              {referenceLabel(visit.reference, lang)}
            </b>
          </dd>
        </div>
        <div>
          <dt>{t.when}</dt>
          <dd>
            {whenLabel(visit.startsAt, lang)}
            {lang === 'fa' ? null : (
              <span>{done.persianCalendar(persianDate(visit.startsAt, lang))}</span>
            )}
          </dd>
        </div>
        {whom === null ? null : (
          <div>
            <dt>{t.whom[whom]}</dt>
            <dd>{name}</dd>
          </div>
        )}
        {visit.patient === null ? null : (
          <div>
            <dt>{t.patient}</dt>
            <dd>
              <bdi>{visit.patient}</bdi>
            </dd>
          </div>
        )}
        <div>
          <dt>{t.address}</dt>
          <dd>{config.office.address[lang]}</dd>
        </div>
        <div>
          <dt>{t.phone}</dt>
          <dd>
            <bdi dir="ltr">{formatPhone(config.office.phone, lang)}</bdi>
          </dd>
        </div>
        <div>
          <dt>{t.hours}</dt>
          <dd>{hoursLine(config, lang)}</dd>
        </div>
      </dl>
      <p className="slip__foot">
        {before}{' '}
        <bdi dir="ltr">
          {new URL(config.site.url).host}
          {paths.check(lang).replace(/\/$/, '')}
        </bdi>
        {after}
      </p>
      <OfficeMap config={config} lang={lang} />
    </div>
  )
}

/** Shown by the script, where the browser can print. */
export function PrintButton({ lang }: { lang: Lang }): ReactElement {
  return (
    <button className="btn btn--line" type="button" data-print="" hidden>
      <Icon name="print" />
      {dict(lang).forms.done.print}
    </button>
  )
}
