// The form for patients abroad (design-spec S6, F7, state 16; R15; openapi.yaml AbroadForm): a
// form of choices. Countries are `countryCodes(config)` named by the platform in the page's
// language and sorted by that name, "another country" last; the ways to be reached are the
// configured ones, and the email field exists only when email is one of them.
import {
  countryCodes,
  paths,
  type FormState,
  type Lang,
  type SiteConfig,
} from '@clinic/shared/core'
import type { ReactElement } from 'react'
import {
  ChoiceGroup,
  Consent,
  DangerNotice,
  ErrorSummary,
  FieldError,
  NoteField,
  TextField,
  Token,
  Trap,
  describedBy,
  errorOf,
  fieldId,
  value,
  type FormCtx,
} from '../components/form-parts.js'
import { EnglishName, NamePair } from '../components/name-pair.js'
import { WhatsAppChip } from '../components/whatsapp.js'
import { coreDict, dict } from '../i18n/index.js'
import { isCoreLang } from '../i18n/langs.js'
import { sortByTgName, tgCountryName } from '../locale-words.js'
import type { DynamicContext } from './dynamic-context.js'
import { OfficePhone, reasonChoices } from './request.js'

interface CountryOption {
  code: string
  name: string
}

function intlCountryOptions(config: SiteConfig, lang: Lang): CountryOption[] {
  const names = new Intl.DisplayNames([lang], { type: 'region' })
  const collator = new Intl.Collator(lang)
  return countryCodes(config)
    .map((code) => ({ code, name: names.of(code) ?? code }))
    .sort((a, b) => collator.compare(a.name, b.name))
}

/** (cr-7-T14, standards 13f) Tajik names and order from the build's data (locale-words.ts): the
 *  Worker's Intl has no Tajik. The other languages from Intl. */
const COUNTRY_OPTIONS: Record<Lang, (config: SiteConfig) => CountryOption[]> = {
  fa: (config) => intlCountryOptions(config, 'fa'),
  en: (config) => intlCountryOptions(config, 'en'),
  ar: (config) => intlCountryOptions(config, 'ar'),
  tg: (config) =>
    sortByTgName(countryCodes(config)).map((code) => ({ code, name: tgCountryName(code) })),
}

/** The country choices in the page's language: code and name, by name, `other` not included. */
export function countryOptions(config: SiteConfig, lang: Lang): CountryOption[] {
  return COUNTRY_OPTIONS[lang](config)
}

/** (cr-2, R45, BA-14, DS-21) The countries the page's language serves first, in the configured
 *  order (`abroad.countries_first`; Arabic and Tajik only), then the rest by name. A configured
 *  code the list does not hold (removed by the office) is left out. */
export function countryGroups(
  config: SiteConfig,
  lang: Lang,
): { first: { code: string; name: string }[]; rest: { code: string; name: string }[] } {
  const all = countryOptions(config, lang)
  const order: readonly string[] = isCoreLang(lang) ? [] : config.abroad.countries_first[lang]
  const first = order.flatMap((code) => all.filter((c) => c.code === code))
  return { first, rest: all.filter((c) => !order.includes(c.code)) }
}

/** The divider between the first countries and the rest: a disabled option (DS-21). Em dashes,
 *  which every page's font draws (the build's font check refused the mockup's box-drawing line). */
const DIVIDER = '\u2014'.repeat(8)

export function AbroadForm({
  ctx,
  form,
}: {
  ctx: DynamicContext
  form: FormState<'failed' | 'switched_off'>
}): ReactElement {
  const { lang, config } = ctx
  const t = dict(lang).forms
  const f: FormCtx = { lang, form: 'abroad', prefix: 'a', values: form.values, errors: form.errors }
  const ways = config.abroad.ways
  const country = fieldId(f, 'country')
  const groups = countryGroups(config, lang)
  return (
    <form
      className="form"
      method="post"
      action={paths.abroadRequest(lang)}
      noValidate
      data-form-region="abroad"
      aria-labelledby="h-form"
    >
      {/* (cr-4-T14, DS-42) The heading takes focus when a Dushanbe button leads here (#h-form). */}
      <h2 id="h-form" tabIndex={-1}>
        {t.abroad.heading}
      </h2>
      <p>{t.abroad.lead}</p>
      {config.links.whatsapp === null ? null : (
        <p>
          <WhatsAppChip config={config} lang={lang} />
        </p>
      )}
      <Token token={form.token} />
      <ErrorSummary f={f} />
      {form.problem === 'failed' ? (
        <DangerNotice lang={lang} focus="problem">
          <p>
            {t.notice.failedRequest} <OfficePhone ctx={ctx} />
          </p>
        </DangerNotice>
      ) : null}
      <NamePair f={f} />
      <div className="field">
        <label className="label" htmlFor={country}>
          {t.abroad.country}
        </label>
        <select
          className="input"
          id={country}
          name="country"
          autoComplete="country-name"
          required
          defaultValue={value(f, 'country')}
          aria-invalid={errorOf(f, 'country') ? true : undefined}
          aria-describedby={describedBy(f, 'country', false)}
        >
          <option value="">{t.booking.sourceNone}</option>
          {groups.first.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
          {groups.first.length === 0 ? null : (
            // Its own value (bug cr-2-sit2-mobile-1): sharing the prompt's empty value, React
            // marked it selected too. Disabled, so it is never sent.
            <option disabled value="divider">
              {DIVIDER}
            </option>
          )}
          {groups.rest.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
          <option value="other">{t.abroad.otherCountry}</option>
        </select>
        <FieldError f={f} field="country" />
      </div>
      <TextField
        f={f}
        field="country_other"
        label={`${t.abroad.whichCountry} ${t.abroad.ifNotListed}`}
        notRequired
        autoComplete="off"
        maxLength={60}
        data={{ 'data-country-other': '' }}
      />
      <ChoiceGroup
        f={f}
        field="reason"
        legend={t.booking.reason}
        choices={reasonChoices(ctx, 'a')}
      />
      {ways.length > 1 ? (
        <ChoiceGroup
          f={f}
          field="via"
          legend={t.abroad.via}
          row
          choices={ways.map((w) => ({ value: w, label: t.abroad.ways[w] }))}
        />
      ) : null}
      <TextField
        f={f}
        field="tel"
        label={t.abroad.phone}
        hint={ways.length === 1 && ways[0] === 'call' ? t.abroad.phoneHintCall : t.abroad.phoneHint}
        kind="tel"
        autoComplete="tel"
        className="input input--tel"
        notRequired={ways.includes('email')}
      />
      {ways.includes('email') ? (
        <TextField
          f={f}
          field="email"
          label={`${t.abroad.email} ${t.abroad.emailOptional}`}
          kind="email"
          autoComplete="email"
          className="input input--tel"
          notRequired
          maxLength={254}
        />
      ) : null}
      <EnglishName f={f} />
      <NoteField f={f} hint={t.abroad.noteHint} label={t.abroad.note} />
      <Consent f={f} months={config.booking.retention_months} kind="request" />
      <Trap />
      <div className="btn-row">
        {/* "Sending…" exists for Persian and English only (the call request's word, which
            content/ui-ar-tg.md marks "Not used"): in Arabic and Tajik the button keeps its label. */}
        <button
          className="btn btn--wide"
          type="submit"
          data-sending={isCoreLang(lang) ? coreDict(lang).forms.request.sending : undefined}
        >
          {t.abroad.send}
        </button>
      </div>
    </form>
  )
}
