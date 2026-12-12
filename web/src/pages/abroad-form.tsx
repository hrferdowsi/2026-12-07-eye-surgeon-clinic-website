// The form for patients abroad (design-spec S6, F7, state 16; R15; openapi.yaml AbroadForm): a
// form of choices. Countries are `countryCodes(config)` named by the platform in the page's
// language and sorted by that name, "another country" last; the ways to be reached are the
// configured ones, and the email field exists only when email is one of them.
import { countryCodes, paths, type FormState, type Lang, type SiteConfig } from '@clinic/shared'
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
import { coreDict, dict } from '../i18n/index.js'
import { isCoreLang } from '../i18n/langs.js'
import type { DynamicContext } from './dynamic-context.js'
import { OfficePhone, reasonChoices } from './request.js'

/** The country choices in the page's language: code and name, by name, `other` not included. */
export function countryOptions(config: SiteConfig, lang: Lang): { code: string; name: string }[] {
  const names = new Intl.DisplayNames([lang], { type: 'region' })
  const collator = new Intl.Collator(lang)
  return countryCodes(config)
    .map((code) => ({ code, name: names.of(code) ?? code }))
    .sort((a, b) => collator.compare(a.name, b.name))
}

export function AbroadForm({
  ctx,
  form,
}: {
  ctx: DynamicContext
  form: FormState<'failed'>
}): ReactElement {
  const { lang, config } = ctx
  const t = dict(lang).forms
  const f: FormCtx = { lang, form: 'abroad', prefix: 'a', values: form.values, errors: form.errors }
  const ways = config.abroad.ways
  const country = fieldId(f, 'country')
  return (
    <form
      className="form"
      method="post"
      action={paths.abroadRequest(lang)}
      noValidate
      data-form-region="abroad"
      aria-labelledby="abroad-h"
    >
      <h2 id="abroad-h" tabIndex={-1}>
        {t.abroad.heading}
      </h2>
      <Token token={form.token} />
      <ErrorSummary f={f} />
      {form.problem === 'failed' ? (
        <DangerNotice focus="problem">
          <p>
            {t.notice.failedRequest} <OfficePhone ctx={ctx} />
          </p>
        </DangerNotice>
      ) : null}
      <TextField f={f} field="name" label={t.booking.name} autoComplete="name" />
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
          {countryOptions(config, lang).map((c) => (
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
      <NoteField f={f} hint={t.abroad.noteHint} />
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
