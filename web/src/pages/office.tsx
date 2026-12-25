// The office page, S5 (design-spec "What is on each screen" and F3; mockups/office.fa.html; R14).
// The English page has the same sections in the same order ("Screens that reuse a template").
// One "Directions" block opens with the configured location line (cr-1-5, Decisions cr-1 5); the
// office's own steps to the door render only when configured (M5). cr-2 (DS-13, DS-15): the heading
// has no second line, the address is given once (beside the map), and the page ends with the
// building's two photographs. The band's second column lists the services at the office, each with its
// configured id as an anchor (cr-1-13, R14a; Decisions cr-1 5, 6): never areas, never a reason.
import { paths } from '@clinic/shared/core'
import type { ReactElement } from 'react'
import type { PageContext } from '../components/context.js'
import { LanguagesLine, mapApps, Phone, postalCodeLine } from '../components/footer.js'
import { Icon } from '../components/icons.js'
import { Layout } from '../components/layout.js'
import { coordinatesText, OfficeMap } from '../components/map.js'
import { BuildingShot } from '../components/photo-slot.js'
import { Picture } from '../components/picture.js'
import { PageHead } from '../components/reading.js'
import { clock, officeDays } from '../format.js'
import { dict } from '../i18n/index.js'
import { keyAlternates } from '../i18n/langs.js'
import { places } from '../i18n/places.js'
import { EXAM } from '../images/manifest.js'

function Facts({ ctx }: { ctx: PageContext }): ReactElement {
  const { config, lang } = ctx
  const t = dict(lang)
  const o = places(lang).office
  const span = o.span(clock(config.hours.opens, lang), clock(config.hours.closes, lang))
  const postal = postalCodeLine(ctx)
  return (
    <div className="stack-l">
      <dl className="facts">
        <div>
          <dt>
            <Icon name="pin" />
            {o.address}
          </dt>
          <dd>{config.office.address[lang]}</dd>
          {postal === null ? null : <dd className="postal-code">{postal}</dd>}
          {/* DS-19, MK-12: on Arabic and Tajik pages the same address in Persian, for a driver;
              the one exception to "the address once" (BA-2). */}
          {o.persianAddress === null ? null : (
            <dd className="addr-fa">
              <span className="addr-fa__label">{o.persianAddress}</span>
              <span className="addr-fa__text" lang="fa" dir="rtl">
                {config.office.address.fa}
              </span>
            </dd>
          )}
        </div>
        <div>
          <dt>
            <Icon name="phone" />
            {o.phones}
          </dt>
          <dd>
            <Phone ctx={ctx} />
          </dd>
          <LanguagesLine ctx={ctx} as="dd" />
        </div>
      </dl>
      <div className="stack-s">
        <h2 className="h-list" id="h-hours">
          {o.hours}
        </h2>
        <table className="hours" aria-labelledby="h-hours">
          <tbody>
            {officeDays(config).map((d) => (
              <tr key={d}>
                <th scope="row">{t.weekdays[d]}</th>
                <td>{span}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="small soft">{o.otherDays}</p>
      </div>
      <div className="btn-row">
        <a className="btn" href={paths.booking(lang)}>
          <Icon name="calendar" />
          {t.book}
        </a>
      </div>
    </div>
  )
}

function Map({ ctx }: { ctx: PageContext }): ReactElement {
  const { config, lang } = ctx
  const o = places(lang).office
  const apps = mapApps(ctx)
  return (
    <div className="stack">
      <OfficeMap config={config} lang={lang} />
      <div className="stack-s">
        {apps.length === 0 ? null : (
          <>
            <p className="label" id="maps-label">
              {o.mapsIn}
            </p>
            <div className="maps" role="group" aria-labelledby="maps-label">
              {apps.map((app) => (
                <a key={app.key} className="chip" href={app.href} rel="noopener">
                  <Icon name="pin" />
                  {app.label}
                </a>
              ))}
            </div>
          </>
        )}
        <p className="small soft">
          {`${o.coordinates} `}
          <bdi dir="ltr">{coordinatesText(config, lang)}</bdi>
        </p>
      </div>
    </div>
  )
}

/** (cr-4-10, R14b, DS-43, MK-29) Under the services list: the configured line about the office's
 *  optometrist (`line_named` once the doctor gives the name), then the office number as a call
 *  link with the phone icon, as in the block beside the map. No heading, no drawing; nowhere else.
 *  On Arabic and Tajik pages the line saying which language the office speaks follows the number,
 *  as wherever the number is text (DS-9). */
function Optometrist({ ctx }: { ctx: PageContext }): ReactElement {
  const { line, line_named } = ctx.config.office.optometrist
  return (
    <>
      <p className="services__more">{(line_named ?? line)[ctx.lang]}</p>
      <ul className="facts">
        <li>
          <Icon name="phone" />
          <span>
            <Phone ctx={ctx} />
            <LanguagesLine ctx={ctx} />
          </span>
        </li>
      </ul>
    </>
  )
}

/** (cr-6-T2, cr-6-1; BA-37, DS-50) The office page's `sizes` for the examination photograph: as
 *  wide as the "At the office" column (half the wrap from 60rem), at most 38rem. Same entry and
 *  files as on the about page (standards 13e). */
export const OFFICE_EXAM_SIZES =
  '(min-width: 60rem) min(34rem, 50vw - 4rem), (min-width: 42rem) 38rem, 100vw'

/** (cr-6-T2; DS-50) The examination photograph, the last thing in "At the office": the about
 *  page's figure, lazy, never preloaded, not a link. Absent when the entry is not built. */
function Exam({ ctx }: { ctx: PageContext }): ReactElement | null {
  const exam = ctx.images.get(EXAM)
  if (exam === undefined) return null
  const t = dict(ctx.lang)
  return (
    <figure className="shot shot--exam">
      <Picture
        image={exam}
        alt={t.photo.exam.alt(ctx.config.doctor.name[ctx.lang])}
        sizes={OFFICE_EXAM_SIZES}
      />
      <figcaption>{t.photo.exam.caption}</figcaption>
    </figure>
  )
}

function Ways({ ctx }: { ctx: PageContext }): ReactElement {
  const { config, lang } = ctx
  const o = places(lang).office
  const steps = config.office.directions
  return (
    <section className="sec sec--tint" aria-labelledby="h-way">
      <div className="wrap split split--top">
        <div className="stack">
          <h2 id="h-way">
            <Icon name="pin" />
            {o.directions}
          </h2>
          <p>{config.office.location_line[lang]}</p>
          <p>{o.openInApp}</p>
          {steps === null ? null : (
            <div className="prose">
              <ol>
                {steps.map((s) => (
                  <li key={s[lang]}>{s[lang]}</li>
                ))}
              </ol>
            </div>
          )}
        </div>
        <div className="stack">
          <h2 id="h-services">
            <Icon name="check" />
            {o.services}
          </h2>
          <div className="prose">
            <ul className="services">
              {config.office.services.map((s) => (
                <li key={s.id} id={s.id}>
                  {s.name[lang]}
                </li>
              ))}
            </ul>
          </div>
          <Optometrist ctx={ctx} />
          <Exam ctx={ctx} />
        </div>
      </div>
    </section>
  )
}

/** The last section, "The building" (DS-15): the front, then the doctor's panel. A figure whose
 *  photograph is not set is absent; with neither, so is the section. */
function Look({ ctx }: { ctx: PageContext }): ReactElement | null {
  const { config, lang } = ctx
  const name = config.doctor.name[lang]
  const shots = (['slot_3', 'slot_4'] as const).flatMap((slot) => {
    const image = ctx.images.get(slot)
    return image === undefined
      ? []
      : [<BuildingShot key={slot} slot={slot} lang={lang} name={name} image={image} />]
  })
  if (shots.length === 0) return null
  return (
    <section className="sec" aria-labelledby="h-look">
      <div className="wrap stack">
        <h2 className="sec__h" id="h-look">
          {places(lang).office.look}
        </h2>
        <div className="shots">{shots}</div>
      </div>
    </section>
  )
}

export function OfficePage({ ctx }: { ctx: PageContext }): ReactElement {
  const { lang } = ctx
  const t = dict(lang)
  return (
    <Layout
      ctx={ctx}
      pageType="office"
      home={false}
      current="office"
      languages={keyAlternates(paths.office)}
      first={<PageHead ctx={ctx} crumbs={[{ label: t.nav.office }]} heading={t.nav.office} />}
    >
      <div className="wrap split split--top pad">
        <Facts ctx={ctx} />
        <Map ctx={ctx} />
      </div>
      <Ways ctx={ctx} />
      <Look ctx={ctx} />
    </Layout>
  )
}
