// (cr-11-T17; R20b, BA-139, BA-140, DS-158, MK-91; openapi.yaml Q2) A phone number in three parts,
// one row from left to right in every language: country, calling code and number, each with its
// own label; under the row a line names the chosen country and its code in full. `X_country`,
// `X_cc`, `X` and the hidden `X_was` (the country the page was served with) go to readPhone, the
// only rule that decides which code counts; fields.js keeps the parts in step while they are
// filled in. Without it these are plain fields, and the line, which could then name what is no
// longer set, is not shown (parts.css).
import {
  OTHER_COUNTRY,
  callingCodeOf,
  mainCountryOf,
  normaliseDigits,
  phoneCountries,
  type FieldError,
  type FieldName,
  type Lang,
  type PhoneOpensVM,
  type SiteConfig,
} from '@clinic/shared/core'
import type { ReactElement, ReactNode } from 'react'
import { countryName, digits, formatPhone, sortCountries, telHref } from '../format.js'
import { dict } from '../i18n/index.js'
import { ErrorLine, ErrorWords, errorOf, fieldId, type FormCtx } from './form-parts.js'

const HOME = 'IR'

/** One country of a list. The abroad form's own list writes its options the same way, so the
 *  second list on a page costs next to nothing compressed. */
export function CountryOption({ code, lang }: { code: string; lang: Lang }): ReactElement {
  return (
    <option value={code} data-cc={callingCodeOf(code) ?? undefined}>
      {countryName(code, lang)}
    </option>
  )
}

/** The codes two countries of the list share, with the one a typed code shows (R20b). */
function mainCountries(codes: readonly string[]): Record<string, string> {
  const seen = new Set<string>()
  const main: Record<string, string> = {}
  for (const c of codes) {
    const cc = callingCodeOf(c) ?? ''
    const first = seen.has(cc) ? mainCountryOf(cc) : null
    if (first !== null && codes.includes(first)) main[cc] = first
    seen.add(cc)
  }
  return main
}

/** The office's number where a refusal names it, as `FormCtx.phone` carries it. */
export function officePhone(config: SiteConfig, lang: Lang): { text: string; href: string } {
  const { phone } = config.office
  return { text: formatPhone(phone, lang), href: telHref(phone) }
}

/** (bug cr-11-sit7-functional-3-01; R20b, BA-140) What a form that came back shows. Without the
 *  script one part alone may have been changed, and the server followed it (Q2 d): the other part
 *  is brought after it here, by the same rule. `was` is then the country now shown, because that is
 *  what this page is served with: with the older one, choosing Iran again would leave the other
 *  country's code to win. Two parts that disagree are the refusal itself and stay as sent. Then, and
 *  with "another country", no country shown explains the code, and `was` says so (Q2, 1.27.15): the
 *  next send is taken only when the two agree. An empty code and letters come back as sent. */
export function phoneShown(sent: { country: string; cc: string; was: string }): typeof sent {
  const { was } = sent
  let { country, cc } = sent
  const plain = plainCode(cc)
  const own = callingCodeOf(country)
  if (country !== OTHER_COUNTRY && own !== plain && /^\d+$/.test(plain)) {
    if (country === was) country = mainCountryOf(plain) ?? OTHER_COUNTRY
    else if (own !== null && callingCodeOf(was) === plain) cc = own
    else return { ...sent, was: OTHER_COUNTRY }
  }
  const agree = country === OTHER_COUNTRY || callingCodeOf(country) === plainCode(cc)
  return { country, cc, was: agree ? country : was }
}
const plainCode = (cc: string) => normaliseDigits(cc).replace(/^(?:\+|00)|\s/g, '')

/** (bug cr-11-sit7-mobile-5; WCAG 3.3.3) A refused landline of another country than Iran: "with its
 *  area code" is what Iran's lack, and says nothing of these. The country is the one the server
 *  read: a whole number's own, else the one the page shows. */
export function foreignLandline(values: FormCtx['values'], e: FieldError): boolean {
  if (e.field !== 'landline' || e.code !== 'invalid') return false
  const text = (name: FieldName) => {
    const v = values[name]
    return typeof v === 'string' ? v : undefined
  }
  const whole = /^(?:\+|00)(\d+)$/.exec(plainNumber(text('landline') ?? ''))?.[1]
  if (whole !== undefined) return !whole.startsWith('98')
  const was = text('landline_was') ?? HOME
  const country = text('landline_country') ?? was
  const cc = text('landline_cc') ?? callingCodeOf(country) ?? ''
  return plainCode(phoneShown({ country, cc, was }).cc) !== '98'
}
const plainNumber = (text: string) => normaliseDigits(text).replace(/[^\d+]/g, '')

/** (bug cr-11-sit7-accessibility-2-3; WCAG 3.3.2) Under a landline the hint's example is a landline,
 *  in the same sentence and in the page's digits. */
const landlineHint = (hint: string, lang: Lang) =>
  hint.replace(/[\d۰-۹][\d۰-۹ ]*/, digits('021 0000 1234', lang))

/** A number written in groups stays one run, in its own order, inside right-to-left text too. */
const oneRun = (text: string) => text.replace(/([\d۰-۹]) (?=[\d۰-۹])/g, '$1\u00a0')

export function PhoneField({
  f,
  field = 'tel',
  config,
  opens,
  legend,
  mark,
  more,
  optional = false,
  describe,
  hint,
  keep = false,
  says,
  autofill = true,
}: {
  f: FormCtx
  /** The number's name in its form; its other parts are `X_country`, `X_cc` and `X_was`. */
  field?: 'tel' | 'landline' | 'em_tel'
  config: SiteConfig
  /** What the field opens with (R1b); Iran when the page does not say. */
  opens?: PhoneOpensVM | undefined
  /** Where the field's own name is not "Phone number". */
  legend?: string
  /** "(optional)" after the legend. */
  mark?: ReactNode
  /** What the number is for, after the hint. */
  more?: string | undefined
  optional?: boolean
  /** Id of an error that stands elsewhere and is about this number too. */
  describe?: string | undefined
  /** Id of a hint that stands under more than this number. */
  hint?: string | undefined
  /** (cr-11-T68) The form's own words for an error, where they are not the public forms'. */
  says?: ((e: FieldError) => ReactNode) | undefined
  /** Off where the number is not the one of the person at the keyboard. */
  autofill?: boolean
  /** (cr-11-T121, R1b, DS-159) The form can remember the country on this device. */
  keep?: boolean
}): ReactElement {
  const { lang } = f
  const t = dict(lang).forms.phone
  const named = (part: '' | '_country' | '_cc' | '_was') => `${field}${part}` as FieldName
  const sent = (part: '' | '_country' | '_cc' | '_was') => {
    const v = f.values[named(part)]
    return typeof v === 'string' ? v : undefined
  }
  const fills = (what: string) => (autofill ? what : 'off')
  // The example is a phrase of its own until a sentence follows it.
  const iran =
    oneRun(field === 'landline' ? landlineHint(t.iran, lang) : t.iran) +
    (more === undefined ? '' : '.')
  const served = opens?.country ?? HOME
  const chosen = sent('_country') ?? sent('_was') ?? served
  const { country, cc, was } = phoneShown({
    country: chosen,
    cc: sent('_cc') ?? callingCodeOf(chosen) ?? '',
    was: sent('_was') ?? served,
  })
  const id = fieldId(f, named(''))
  const [countryId, ccId] = [fieldId(f, named('_country')), fieldId(f, named('_cc'))]
  const [nCountry, nCode, nNumber] = t.labels
  const codes = phoneCountries(config)
  const first = config.phone.countries
  const rest = sortCountries(
    codes.filter((c) => !first.includes(c)),
    lang,
  )
  const [eCountry, eCode, eNumber] = [
    errorOf(f, named('_country')),
    errorOf(f, named('_cc')),
    errorOf(f, named('')),
  ]
  // The line says a country only with its own code: nothing while the two disagree.
  const plain = plainCode(cc)
  const whole =
    plain !== '' && (country === OTHER_COUNTRY || callingCodeOf(country) === plain) ? country : null
  // The tick is asked only about a country that is not Iran (MK-96); fields.js shows and hides it as
  // the country changes. A form that came back keeps the answer it was sent with.
  const held = opens?.remembered === true
  const ticked = sent('_country') === undefined ? held : f.values.remember_country === 'on'
  const keepId = fieldId(f, 'remember_country')
  const ids = (...list: (string | undefined | false)[]) =>
    list.filter((x) => typeof x === 'string').join(' ') || undefined
  return (
    <fieldset
      className="field tel3"
      data-tel3=""
      data-main={JSON.stringify(mainCountries(codes))}
      data-sep={t.sep}
      data-digits={t.digits}
      data-nocode={t.noCode}
    >
      <legend className="label">
        {legend ?? t.legend}
        {mark === undefined ? null : (
          <>
            {' '}
            <span className="optional">{mark}</span>
          </>
        )}
      </legend>
      <p className="hint" id={`${id}-h`}>
        <span data-iran={iran} data-other={t.elsewhere}>
          {country === HOME ? iran : t.elsewhere}
        </span>
        {more === undefined ? null : ` ${more}`}
      </p>
      <input type="hidden" name={named('_was')} value={was} />
      <div className="tel3__row">
        <div className="tel3__p tel3__p--c">
          <label className="tel3__l" htmlFor={countryId}>
            {nCountry}
          </label>
          <select
            className="input"
            id={countryId}
            name={named('_country')}
            autoComplete={fills('country')}
            defaultValue={country}
            aria-invalid={eCountry || eCode?.code === 'mismatch' ? true : undefined}
            aria-describedby={ids(
              eCountry && `${countryId}-e`,
              eCode?.code === 'mismatch' && `${ccId}-e`,
            )}
          >
            <option value="" hidden>
              {t.choose}
            </option>
            {first.map((c) => (
              <CountryOption key={c} code={c} lang={lang} />
            ))}
            <hr />
            {rest.map((c) => (
              <CountryOption key={c} code={c} lang={lang} />
            ))}
            <hr />
            <option value={OTHER_COUNTRY}>{t.other}</option>
          </select>
        </div>
        <div className="tel3__p tel3__p--cc">
          <label className="tel3__l" htmlFor={ccId}>
            {nCode}
          </label>
          <span className="tel3__plus">
            <span aria-hidden="true">+</span>
            <input
              className="input"
              id={ccId}
              name={named('_cc')}
              data-code=""
              inputMode="numeric"
              autoComplete={fills('tel-country-code')}
              maxLength={6}
              size={4}
              dir="ltr"
              required={!optional}
              defaultValue={cc}
              aria-invalid={eCode ? true : undefined}
              aria-describedby={ids(eCode && `${ccId}-e`)}
            />
          </span>
        </div>
        <div className="tel3__p tel3__p--n">
          <label className="tel3__l" htmlFor={id}>
            {nNumber}
          </label>
          <input
            className="input"
            id={id}
            name={named('')}
            type="tel"
            inputMode="numeric"
            autoComplete={fills('tel-national')}
            dir="ltr"
            required={!optional}
            defaultValue={sent('') ?? ''}
            aria-invalid={eNumber || describe !== undefined ? true : undefined}
            aria-describedby={ids(`${id}-h`, `${id}-s`, eNumber && `${id}-e`, describe, hint)}
          />
        </div>
      </div>
      <p className="tel3__say" id={`${id}-s`} role="status">
        {whole === null ? null : (
          <span>
            {whole === OTHER_COUNTRY ? t.other : countryName(whole, lang)}
            {t.sep}
            <bdi dir="ltr">{`+${plain}`}</bdi>
          </span>
        )}
      </p>
      {[eCountry, eCode, eNumber].map((e) =>
        e === undefined ? null : (
          <div key={e.field} data-code-error={e === eNumber ? undefined : ''}>
            <ErrorLine id={`${fieldId(f, e.field)}-e`}>
              <span>
                {foreignLandline(f.values, e) ? (
                  t.errors.tel?.invalid
                ) : says === undefined ? (
                  <ErrorWords f={f} e={e} link />
                ) : (
                  says(e)
                )}
              </span>
            </ErrorLine>
          </div>
        ),
      )}
      {keep ? (
        <div
          className="tel3__keep"
          data-keep=""
          hidden={country === HOME || country === OTHER_COUNTRY}
        >
          <label className="choice choice--plain">
            <input
              type="checkbox"
              name="remember_country"
              id={keepId}
              value="on"
              defaultChecked={ticked}
              aria-describedby={`${keepId}-h`}
            />
            <span>{t.keep[0]}</span>
          </label>
          <p className="hint" id={`${keepId}-h`}>
            {t.keep[held ? 2 : 1]}
          </p>
        </div>
      ) : null}
    </fieldset>
  )
}

/** The phone's four fields as they were sent, for a form that sends them on unseen. */
export function HiddenPhone({ values }: { values: FormCtx['values'] }): ReactElement {
  return (
    <>
      {(['tel_country', 'tel_cc', 'tel', 'tel_was'] as const).map((name) => {
        const v = values[name]
        return typeof v === 'string' ? (
          <input key={name} type="hidden" name={name} value={v} />
        ) : null
      })}
    </>
  )
}
