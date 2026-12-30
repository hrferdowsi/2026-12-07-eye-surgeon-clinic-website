// (cr-4-T15; R15b, R15c; design spec "Dushanbe (cr-4)", DS-39 to DS-41) One set of parts in two
// places: the `#dushanbe` section of the abroad page (the contact page in Arabic and Tajik; not in
// Persian, cr-11-T85) and
// the panel on the Tajik home page. The place's number is shown only inside the sentence that
// tells the caller to ask for Dr Ferdousi by name, and the way to his own office comes first.
// The photograph is rendered here and nowhere else, only while the patient's consent is
// confirmed (standards 13c); otherwise no figure and no empty box.
import { paths, type SiteConfig } from '@clinic/shared/core'
import type { ReactElement, ReactNode } from 'react'
import type { Inline } from '../content/markdown.js'
import { formatPhoneIntl, telHref } from '../format.js'
import { dict, dushanbeWords, type DushanbeLang } from '../i18n/index.js'
import { DUSHANBE } from '../images/manifest.js'
import type { PageContext } from './context.js'
import { Icon } from './icons.js'
import { Picture } from './picture.js'
import { WhatsAppChip } from './whatsapp.js'
import { Notice } from './notice.js'
import { serviceOn } from './service.js'

/** The form the Dushanbe button leads to: the same language's abroad page, its heading. */
const formTarget = (lang: DushanbeLang, samePage: boolean): string =>
  `${samePage ? '' : paths.abroad(lang)}#h-form`

/** The filled button to the office's form, the map chip, and the WhatsApp chip when configured.
 *  (cr-11-T148, MK-101) While the form is off, a line with the office number as a call link stands
 *  above the chips in place of the button: in the section, whose own words say why to call, only
 *  "Call the office"; in the panel, the whole sentence. */
export function DushanbeActions({
  ctx,
  lang,
  samePage,
}: {
  ctx: Pick<PageContext, 'config' | 'switches'>
  lang: DushanbeLang
  samePage: boolean
}): ReactElement {
  const { config } = ctx
  const t = dushanbeWords(lang)
  const form = serviceOn(ctx, 'abroad')
  return (
    <>
      {form ? null : (
        <p className="dush__ask">
          {`${samePage ? dict(lang).cant.call : t.ask} `}
          <a href={telHref(config.office.phone)}>
            <bdi dir="ltr">{formatPhoneIntl(config.office.phone, lang)}</bdi>
          </a>
        </p>
      )}
      <div className="btn-row dush__acts">
        {form ? (
          <a className="btn" href={formTarget(lang, samePage)}>
            {t.button}
            <Icon name="chev" />
          </a>
        ) : null}
        <a className="chip" href={config.dushanbe.map} rel="noopener noreferrer">
          <Icon name="map" />
          {t.map}
        </a>
        <WhatsAppChip config={config} lang={lang} />
      </div>
    </>
  )
}

/** The call line as the key notice: the sentence (with the place's number inside it), then on
 *  every page but the Tajik one his name in Tajik letters, so a caller can read it out. */
export function DushanbeCall({
  config,
  lang,
  children,
}: {
  config: SiteConfig
  lang: DushanbeLang
  children: ReactNode
}): ReactElement {
  const say = dushanbeWords(lang).sayName
  return (
    <Notice line lang={lang} className="dush__call">
      {children}
      {say === null ? null : (
        <span className="dush__say">
          {say}{' '}
          <b lang="tg" dir="ltr">
            {config.doctor.name.tg}
          </b>
        </span>
      )}
    </Notice>
  )
}

/** The place's number as the call line writes it: a `tel:` link, international form, digits in
 *  a left-to-right element. With `paren`, the brackets
 *  around it are kept on its line (marketing's suggestion S1, design review). */
export function DushanbePhone({
  config,
  lang,
  paren = false,
}: {
  config: SiteConfig
  lang: DushanbeLang
  paren?: boolean
}): ReactElement {
  const link = (
    <a href={telHref(config.dushanbe.phone)}>
      <bdi dir="ltr">{formatPhoneIntl(config.dushanbe.phone, lang)}</bdi>
    </a>
  )
  return paren ? <span className="dush__num">({link})</span> : link
}

/** The call sentence of the content file with its `(` and `)` taken into the number's span:
 *  the text before the token, the token, and the text after it. */
export function splitAtPhone(c: readonly Inline[]): {
  before: Inline[]
  after: Inline[]
  paren: boolean
} | null {
  const at = c.findIndex((n) => n.t === 'token' && n.name === 'dushanbe_phone')
  if (at < 0) return null
  const before = c.slice(0, at)
  const after = c.slice(at + 1)
  const last = before.at(-1)
  const next = after[0]
  const paren =
    last?.t === 'text' && last.v.endsWith('(') && next?.t === 'text' && next.v.startsWith(')')
  if (!paren) return { before, after, paren }
  return {
    before: [...before.slice(0, -1), { t: 'text', v: last.v.slice(0, -1) }],
    after: [{ t: 'text', v: next.v.slice(1) }, ...after.slice(1)],
    paren,
  }
}

/** The photograph, whole; null unless the consent mark is set and the build made the image. */
export function DushanbePhoto({
  ctx,
  lang,
}: {
  ctx: PageContext
  lang: DushanbeLang
}): ReactElement | null {
  if (!ctx.config.photos.dushanbe.consent_confirmed) return null
  const image = ctx.images.get(DUSHANBE)
  if (image === undefined) return null
  return (
    <figure className="dush__photo">
      <Picture image={image} alt={dushanbeWords(lang).photoAlt} />
    </figure>
  )
}

/** (DS-40) The Tajik home page's panel, first on the sheet: the photograph, the heading, the
 *  lead, the place and its address, the actions, the call line. */
export function DushanbePanel({
  ctx,
  lang,
}: {
  ctx: PageContext
  lang: DushanbeLang
}): ReactElement {
  const { config } = ctx
  const t = dushanbeWords(lang)
  const place = config.dushanbe.place?.[lang] ?? null
  const [before, after] = place === null ? [null, null] : t.callLine(place)
  return (
    <section className="sec" aria-labelledby="h-dushanbe">
      <div className="wrap">
        <div className="dush dush--panel">
          <DushanbePhoto ctx={ctx} lang={lang} />
          <div className="stack">
            <h2 id="h-dushanbe">{t.heading}</h2>
            <p className="lead">{t.lead}</p>
            <ul className="facts">
              <li>
                <Icon name="pin" />
                <span>
                  {place === null ? null : (
                    <>
                      <b>{place}</b>
                      <br />
                    </>
                  )}
                  {config.dushanbe.address[lang]}
                </span>
              </li>
            </ul>
            <DushanbeActions ctx={ctx} lang={lang} samePage={false} />
            {before === null ? null : (
              <DushanbeCall config={config} lang={lang}>
                {before.replace(/\($/, '')}
                <DushanbePhone config={config} lang={lang} paren />
                {after.replace(/^\)/, '')}
              </DushanbeCall>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
