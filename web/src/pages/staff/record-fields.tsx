// (cr-8-T15a, cr-8-T15b) The fields of a patient record (R60; design-spec F12): the three
// required fields first (first name, last name, mobile or email), then identity, contact and
// address, insurance and referral, each group marked optional. Shared by the new-record form
// (S44) and the record's "Correct the details" form (S48), which post the same RecordForm
// fields. Dates are three fields (P16): Jalali on a Persian page, Gregorian on an English one.
import { countryCodes, type FieldName, type HeardFrom } from '@clinic/shared/core'
import type { ReactElement, ReactNode } from 'react'
import { FieldErr, Input, fid, invalid, val, type StaffForm } from './parts.js'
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
  fallback = () => '',
  provinces,
  insurers: lists,
}: {
  f: StaffForm
  /** A value shown when the form came back empty (the booking's name and phone at check-in). */
  fallback?: (field: FieldName) => string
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
      <div className="pairs">
        <Input f={f} field="first" label={r.first} maxLength={60} fallback={fallback('first')} />
        <Input f={f} field="last" label={r.last} maxLength={60} fallback={fallback('last')} />
      </div>
      <div className="pairs">
        <div className="field">
          <label className="label" htmlFor={fid(f, 'tel')}>
            {r.tel}
          </label>
          <input
            className="input input--tel"
            id={fid(f, 'tel')}
            name="tel"
            type="tel"
            inputMode="tel"
            autoComplete="off"
            defaultValue={val(f, 'tel', fallback('tel'))}
            aria-invalid={invalid(f, 'tel')['aria-invalid']}
            aria-describedby={[`${f.prefix}-one`, invalid(f, 'tel')['aria-describedby']]
              .filter(Boolean)
              .join(' ')}
          />
          <FieldErr f={f} field="tel" />
        </div>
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
          <Input
            f={f}
            field="landline"
            label={r.landline}
            kind="tel"
            className="input input--tel"
            required={false}
          />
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
          <Input f={f} field="em_name" label={r.emName} maxLength={80} required={false} />
          <Input f={f} field="em_rel" label={r.emRel} maxLength={40} required={false} />
          <Input
            f={f}
            field="em_tel"
            label={r.emTel}
            kind="tel"
            className="input input--tel"
            required={false}
          />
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
