// (cr-8-T15a, cr-8-T15b) The fields of a patient record (R60; design-spec F12): the three
// required fields first (first name, last name, mobile or email), then identity, contact and
// address, insurance and referral, each group marked optional. Shared by the new-record form
// (S44) and the record's "Correct the details" form (S48), which post the same RecordForm
// fields. Dates are three fields (P16): Jalali on a Persian page, Gregorian on an English one.
// (cr-11-T48, DS-100, DS-158) Every name is two fields, with the English spelling behind its closed
// control, and every phone stands in three parts. StaffNames and StaffPhone also serve the phone
// booking and the correction (forms.tsx).
import {
  OTHER_COUNTRY,
  countryCodes,
  mainCountryOf,
  splitPhone,
  type FieldName,
  type FormValues,
  type HeardFrom,
} from '@clinic/shared/core'
import { cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import { ErrorWords } from '../../components/form-parts.js'
import { Icon } from '../../components/icons.js'
import { PhoneField } from '../../components/phone-field.js'
import type { PhoneFieldName } from '../../i18n/staff.js'
import { FieldErr, Input, fid, invalid, message, val, type StaffForm } from './parts.js'
import { useStaff } from './view.js'

export const SOURCES: HeardFrom[] = [
  'acquaintance',
  'doctor',
  'search',
  'hospital',
  'booking-site',
  'instagram',
  'map',
  'other',
]

const NAME_MAX = 40
const LATIN = /\p{Script=Latin}/u

/** A person's name in two fields and, under it, the English spelling (R2b): a closed native
 *  `details`, open when it holds something, away while the name is in Latin letters (fields.js).
 *  An English page has the control only for a spelling that is already written (DS-100), so that
 *  saving the form never loses it. */
export function StaffNames({
  f,
  labels,
  required = true,
  english = 'offered',
}: {
  f: StaffForm
  labels?: readonly [string, string]
  required?: boolean
  /** `kept`: a form that does not ask for the English spelling shows it only when it is written,
   *  so that saving never loses it. */
  english?: 'offered' | 'kept'
}): ReactElement {
  const { t, lang } = useStaff()
  const r = t.record
  const used = (['first_en', 'last_en'] as const).some(
    (k) => val(f, k) !== '' || f.errors.some((e) => e.field === k),
  )
  const latin = LATIN.test(val(f, 'first') + val(f, 'last'))
  const hint = `${fid(f, 'first_en')}-h`
  return (
    <div className="names">
      <div className="pairs">
        <Input
          f={f}
          field="first"
          label={labels?.[0] ?? r.first}
          maxLength={NAME_MAX}
          required={required}
        />
        <Input
          f={f}
          field="last"
          label={labels?.[1] ?? r.last}
          maxLength={NAME_MAX}
          required={required}
        />
      </div>
      {(lang === 'en' || english === 'kept') && !used ? null : (
        <details className="addname" data-english="" open={used} hidden={latin && !used}>
          <summary>
            <Icon name="plus" />
            {r.english.open}
          </summary>
          <div className="pairs">
            {(['first_en', 'last_en'] as const).map((k, i) => (
              <div className="field" key={k}>
                <label className="label" htmlFor={fid(f, k)}>
                  {r.english.labels[i]}
                </label>
                <input
                  className="input input--tel"
                  id={fid(f, k)}
                  name={k}
                  lang="en"
                  autoComplete="off"
                  autoCapitalize="words"
                  maxLength={NAME_MAX}
                  defaultValue={val(f, k)}
                  aria-invalid={invalid(f, k)['aria-invalid']}
                  aria-describedby={[hint, invalid(f, k)['aria-describedby']]
                    .filter(Boolean)
                    .join(' ')}
                />
                <FieldErr f={f} field={k} />
              </div>
            ))}
          </div>
          <p className="hint" id={hint}>
            {r.english.hint}
          </p>
        </details>
      )}
    </div>
  )
}

/** The three parts of a stored number; a number typed in the form keeps the parts it was sent
 *  with. An Iranian mobile is written as the example under the field, with its zero. */
function partsOf(f: StaffForm, field: PhoneFieldName): FormValues {
  const typed = val(f, field)
  const own = (part: 'country' | 'cc' | 'was') => {
    const v = f.values[`${field}_${part}` as FieldName]
    return typeof v === 'string' ? { [`tel_${part}`]: v } : {}
  }
  const sent = { ...own('country'), ...own('cc'), ...own('was') }
  const stored = Object.keys(sent).length === 0 && typed.startsWith('+') ? splitPhone(typed) : null
  if (stored === null) return { ...sent, tel: typed }
  const { cc, number } = stored
  const n = cc === '98' ? `0${number}` : number
  return {
    tel_country: mainCountryOf(cc) ?? OTHER_COUNTRY,
    tel_cc: cc,
    tel: /^09\d{9}$/.test(n) ? `${n.slice(0, 4)} ${n.slice(4, 7)} ${n.slice(7)}` : n,
  }
}

/** The one phone field of the site (components/phone-field.tsx) on a staff form. It names its parts
 *  `tel…` and says the public forms' words; here they are given this field's names, the staff
 *  form's words, and no autofill, which would put in the staff member's own number. */
export function StaffPhone({
  f,
  field,
  legend,
  mark,
  required = false,
  hint,
}: {
  f: StaffForm
  field: PhoneFieldName
  legend: string
  mark?: string | undefined
  required?: boolean
  /** Id of a hint that stands under more than this field. */
  hint?: string
}): ReactElement {
  const { t, lang, config } = useStaff()
  const own = (name: string) => name.replace(/^tel(?=$|_)/, field)
  const ids = (list: string) =>
    list
      .split(' ')
      .map((id) =>
        id.startsWith(`${f.prefix}-`)
          ? `${f.prefix}-${id.slice(f.prefix.length + 1).replace(/^tel(?=$|[-_])/, field)}`
          : id,
      )
      .join(' ')
  const drawn = PhoneField({
    f: {
      lang,
      form: 'booking',
      prefix: f.prefix,
      values: partsOf(f, field),
      errors: f.errors.flatMap((e) =>
        e.field === field || e.field.startsWith(`${field}_`)
          ? [{ ...e, field: e.field.replace(field, 'tel') as FieldName }]
          : [],
      ),
    },
    config,
    legend,
    mark,
    optional: !required,
  })
  const renamed = (node: ReactNode): ReactNode => {
    if (Array.isArray(node)) return (node as ReactNode[]).map(renamed)
    if (!isValidElement<Record<string, unknown>>(node)) return node
    const p = node.props
    if (node.type === ErrorWords) {
      const e = p.e as StaffForm['errors'][number]
      return message(f, { ...e, field: own(e.field) as FieldName }, t)
    }
    const next: Record<string, unknown> = {}
    if (typeof p.name === 'string') next.name = own(p.name)
    if (typeof p.id === 'string') next.id = ids(p.id)
    if (typeof p.htmlFor === 'string') next.htmlFor = ids(p.htmlFor)
    if (typeof p['aria-describedby'] === 'string')
      next['aria-describedby'] = ids(p['aria-describedby'])
    if (p.type === 'tel' && hint !== undefined)
      next['aria-describedby'] = `${String(next['aria-describedby'])} ${hint}`
    if (p.autoComplete !== undefined) next.autoComplete = 'off'
    const kids = p.children as ReactNode
    if (kids === undefined) return cloneElement(node, next)
    return Array.isArray(kids)
      ? cloneElement(node, next, ...(kids as ReactNode[]).map(renamed))
      : cloneElement(node, next, renamed(kids))
  }
  return <>{renamed(drawn)}</>
}

function Group({ legend, children }: { legend: string; children: ReactNode }): ReactElement {
  const { t } = useStaff()
  return (
    <fieldset className="field group">
      <legend className="label group__legend">
        {legend} <span className="optional">{t.record.optional}</span>
      </legend>
      {children}
    </fieldset>
  )
}

function Select({
  f,
  field,
  label,
  options,
}: {
  f: StaffForm
  field: FieldName
  label: string
  options: readonly (readonly [string, string])[]
}): ReactElement {
  const { t } = useStaff()
  return (
    <div className="field">
      <label className="label" htmlFor={fid(f, field)}>
        {label}
      </label>
      <select
        className="input"
        id={fid(f, field)}
        name={field}
        defaultValue={val(f, field)}
        {...invalid(f, field)}
      >
        <option value="">{t.record.choose}</option>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
      <FieldErr f={f} field={field} />
    </div>
  )
}

export function RecordFields({
  f,
  provinces,
  insurers: lists,
}: {
  f: StaffForm
  provinces: readonly string[]
  insurers: { basic: readonly string[]; supplementary: readonly string[] }
}): ReactElement {
  const s = useStaff()
  const { lang, config } = s
  const r = s.t.record
  const label = (key: string, list: readonly { key: string; fa: string; en: string }[]) =>
    list.find((i) => i.key === key)?.[lang] ?? key
  const insurers = (
    keys: readonly string[],
    all: readonly { key: string; fa: string; en: string }[],
  ) =>
    [
      ...keys.map((k) => [k, label(k, all)] as const),
      ['other', r.insurerOther] as const,
      ['none', r.insurerNone] as const,
    ] as const
  const birthErr = invalid(f, 'birth')
  return (
    <>
      <StaffNames f={f} />
      <div className="pairs">
        <StaffPhone f={f} field="tel" legend={r.tel} hint={`${f.prefix}-one`} />
        <div className="field">
          <label className="label" htmlFor={fid(f, 'email')}>
            {r.email}
          </label>
          <input
            className="input input--tel"
            id={fid(f, 'email')}
            name="email"
            type="email"
            autoComplete="off"
            maxLength={254}
            defaultValue={val(f, 'email')}
            aria-invalid={invalid(f, 'email')['aria-invalid']}
            aria-describedby={[`${f.prefix}-one`, invalid(f, 'email')['aria-describedby']]
              .filter(Boolean)
              .join(' ')}
          />
          <FieldErr f={f} field="email" />
        </div>
      </div>
      <p className="hint" id={`${f.prefix}-one`}>
        {r.oneOf}
      </p>

      <Group legend={r.identity}>
        <div className="pairs">
          <Input f={f} field="father" label={r.father} maxLength={60} required={false} />
          <Input
            f={f}
            field="nid"
            label={r.nid}
            kind="numeric"
            className="input input--tel"
            maxLength={12}
            required={false}
          />
          <div className="field">
            <label className="label" htmlFor={fid(f, 'passport')}>
              {r.passport} <span className="optional">{r.passportNote}</span>
            </label>
            <input
              className="input input--tel"
              id={fid(f, 'passport')}
              name="passport"
              autoComplete="off"
              maxLength={20}
              dir="ltr"
              defaultValue={val(f, 'passport')}
              {...invalid(f, 'passport')}
            />
            <FieldErr f={f} field="passport" />
          </div>
          <Select
            f={f}
            field="nationality"
            label={r.nationality}
            options={countryCodes(config).map((c) => [c, s.country(c)] as const)}
          />
        </div>
        <fieldset
          className="field"
          id={fid(f, 'birth')}
          tabIndex={birthErr['aria-invalid'] ? -1 : undefined}
          aria-describedby={[`${f.prefix}-birth-h`, birthErr['aria-describedby']]
            .filter(Boolean)
            .join(' ')}
        >
          <legend className="label">{r.birth}</legend>
          <span className="vh" id={`${f.prefix}-birth-h`}>
            {r.birthHint}
          </span>
          <div className="date3">
            <div className="field">
              <label className="label small" htmlFor={`${f.prefix}-birth_day`}>
                {r.day}
              </label>
              <input
                className="input"
                id={`${f.prefix}-birth_day`}
                name="birth_day"
                inputMode="numeric"
                autoComplete="off"
                maxLength={2}
                defaultValue={val(f, 'birth_day')}
                aria-invalid={birthErr['aria-invalid']}
              />
            </div>
            <div className="field">
              <label className="label small" htmlFor={`${f.prefix}-birth_month`}>
                {r.month}
              </label>
              <select
                className="input"
                id={`${f.prefix}-birth_month`}
                name="birth_month"
                defaultValue={val(f, 'birth_month')}
                aria-invalid={birthErr['aria-invalid']}
              >
                <option value="">{r.choose}</option>
                {r.months.map((m, i) => (
                  <option key={m} value={String(i + 1)}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label className="label small" htmlFor={`${f.prefix}-birth_year`}>
                {r.year}
              </label>
              <input
                className="input"
                id={`${f.prefix}-birth_year`}
                name="birth_year"
                inputMode="numeric"
                autoComplete="off"
                maxLength={4}
                defaultValue={val(f, 'birth_year')}
                aria-invalid={birthErr['aria-invalid']}
              />
            </div>
          </div>
          <FieldErr f={f} field="birth" />
        </fieldset>
        <fieldset className="field">
          <legend className="label">{r.sex}</legend>
          <div className="choices choices--row">
            {(['female', 'male'] as const).map((v) => (
              <label className="choice" key={v}>
                <input type="radio" name="sex" value={v} defaultChecked={val(f, 'sex') === v} />
                {v === 'female' ? r.female : r.male}
              </label>
            ))}
          </div>
        </fieldset>
      </Group>

      <Group legend={r.contact}>
        <div className="pairs">
          <StaffPhone f={f} field="landline" legend={r.landline} />
          <Select
            f={f}
            field="lang"
            label={r.lang}
            options={(['fa', 'en', 'ar', 'tg'] as const).map((l) => [l, r.langs[l]] as const)}
          />
          <Select
            f={f}
            field="province"
            label={r.province}
            options={provinces.map((k) => [k, label(k, config.portal.provinces)] as const)}
          />
          <Input f={f} field="city" label={r.city} maxLength={60} required={false} />
        </div>
        <div className="field">
          <label className="label" htmlFor={fid(f, 'address')}>
            {r.address}
          </label>
          <textarea
            className="input"
            id={fid(f, 'address')}
            name="address"
            maxLength={300}
            defaultValue={val(f, 'address')}
            {...invalid(f, 'address')}
          />
          <FieldErr f={f} field="address" />
        </div>
        <div className="pairs">
          <div className="field">
            <label className="label" htmlFor={fid(f, 'postal')}>
              {r.postal}
            </label>
            <input
              className="input input--tel"
              id={fid(f, 'postal')}
              name="postal"
              inputMode="numeric"
              autoComplete="off"
              maxLength={12}
              defaultValue={val(f, 'postal')}
              aria-invalid={invalid(f, 'postal')['aria-invalid']}
              aria-describedby={[`${f.prefix}-postal-h`, invalid(f, 'postal')['aria-describedby']]
                .filter(Boolean)
                .join(' ')}
            />
            <p className="hint" id={`${f.prefix}-postal-h`}>
              {r.postalHint}
            </p>
            <FieldErr f={f} field="postal" />
          </div>
        </div>
        <div className="pairs">
          <Input f={f} field="em_first" label={r.emFirst} maxLength={NAME_MAX} required={false} />
          <Input f={f} field="em_last" label={r.emLast} maxLength={NAME_MAX} required={false} />
          <Input f={f} field="em_rel" label={r.emRel} maxLength={40} required={false} />
          <StaffPhone f={f} field="em_tel" legend={r.emTel} />
        </div>
      </Group>

      <Group legend={r.insurance}>
        <div className="pairs">
          <Select
            f={f}
            field="insurer"
            label={r.insurer}
            options={insurers(lists.basic, config.portal.insurers.basic)}
          />
          <Input
            f={f}
            field="insurance_no"
            label={r.insuranceNo}
            className="input input--tel"
            maxLength={30}
            required={false}
          />
          <Select
            f={f}
            field="supp"
            label={r.supp}
            options={insurers(lists.supplementary, config.portal.insurers.supplementary)}
          />
          <Input
            f={f}
            field="supp_no"
            label={r.suppNo}
            className="input input--tel"
            maxLength={30}
            required={false}
          />
          <Select
            f={f}
            field="source"
            label={r.source}
            options={SOURCES.map((k) => [k, s.t.sources[k]] as const)}
          />
          <Input f={f} field="ref_name" label={r.refName} maxLength={80} required={false} />
        </div>
      </Group>
    </>
  )
}
