import { describe, expect, it } from 'vitest'
import { COUNTRY_CODES, countryCodes } from '../src/countries.js'
import {
  abroadForm,
  bookingForm,
  checkForm,
  closureForm,
  findForm,
  requestForm,
  trapFilled,
} from '../src/forms.js'
import { staffEditForm } from '../src/staff-forms.js'
import { BODIES, INVALID, PHONES, testConfig } from '../src/fixtures/index.js'
import type { SiteConfig } from '../src/config.js'

const config = testConfig()

describe('countries', () => {
  it('R15: every ISO 3166-1 alpha-2 code, minus the configured removals', () => {
    expect(COUNTRY_CODES).toHaveLength(249)
    const removed: SiteConfig = {
      ...config,
      abroad: { ...config.abroad, removed_countries: ['IR', 'OM'] },
    }
    const codes = countryCodes(removed)
    expect(codes).toHaveLength(247)
    expect(codes).not.toContain('OM')
  })
})

describe('form rules', () => {
  it('accepts the valid fixture bodies', () => {
    const booking = bookingForm(config, BODIES.booking)
    expect(booking.ok && booking.data).toMatchObject({
      phone: { e164: PHONES.mobile },
      child: true,
      age: 8,
      heardFrom: 'search',
    })
    const request = requestForm(config, BODIES.request)
    expect(request.ok && request.data).toMatchObject({
      phone: { kind: 'landline' },
      days: ['sat', 'wed'],
    })
    expect(abroadForm(config, BODIES.abroad).ok).toBe(true)
    expect(checkForm(BODIES.check)).toMatchObject({
      ok: true,
      data: { ref: '12345678', confirm: false },
    })
  })

  it.each(INVALID)(
    'gives the field errors of openapi.yaml for an invalid $form body',
    ({ form, body, errors }) => {
      const result =
        form === 'booking'
          ? bookingForm(config, body)
          : form === 'request'
            ? requestForm(config, body)
            : form === 'abroad'
              ? abroadForm(config, body)
              : checkForm(body)
      expect(result.ok).toBe(false)
      expect(result.ok ? [] : result.errors).toEqual(errors)
    },
  )

  it('never keeps the trap field in the values to refill', () => {
    const result = bookingForm(config, { ...BODIES.booking, company_site: 'x', name: '' })
    expect(result.values).not.toHaveProperty('company_site')
    expect(trapFilled({ company_site: 'x' })).toBe(true)
  })

  it('R17: consent is required on the patient forms', () => {
    const result = requestForm(config, { ...BODIES.request, consent: '' })
    expect(result.ok ? [] : result.errors).toEqual([{ field: 'consent', code: 'required' }])
  })

  it('drops preferred days that are not office days; the last of a repeated field wins', () => {
    const result = requestForm(config, {
      ...BODIES.request,
      days: ['sun', 'mon'],
      name: ['x', 'Sample Adult'],
    })
    expect(result.ok && result.data).toMatchObject({ days: ['mon'], name: 'Sample Adult' })
  })

  it('R15: email is read only when it is a configured way, and then required with via=email', () => {
    const emailConfig = testConfig('emailWay')
    const noTel = { ...BODIES.abroad, tel: '', via: 'email', email: '' }
    const missing = abroadForm(emailConfig, noTel)
    expect(missing.ok ? [] : missing.errors).toEqual([{ field: 'email', code: 'required' }])
    const ok = abroadForm(emailConfig, { ...noTel, email: 'a@example.org' })
    expect(ok.ok && ok.data).toMatchObject({ via: 'email', phone: null, email: 'a@example.org' })
    const ignored = abroadForm(config, { ...BODIES.abroad, email: 'a@example.org' })
    expect(ignored.ok && ignored.data.email).toBeNull()
  })

  it('staff forms: a request with an email may have no phone; closures need a later range', () => {
    expect(staffEditForm({ name: 'Sample Adult', tel: '' }, 'request', true).ok).toBe(true)
    expect(staffEditForm({ name: 'Sample Adult', tel: '' }, 'booking', false).ok).toBe(false)
    const bad = closureForm(
      { date: '2026-12-11', span: 'hours', from: '17:00', to: '16:00' },
      '2026-12-12',
    )
    expect(bad.ok ? [] : bad.errors).toEqual([
      { field: 'date', code: 'invalid' },
      { field: 'to', code: 'invalid' },
    ])
    expect(
      closureForm({ date: '۲۰۲۶-۱۲-۱۴', span: 'hours', from: '۱۶:۰۰', to: '۱۷:۰۰' }, '2026-12-12'),
    ).toMatchObject({
      ok: true,
      data: { date: '2026-12-14', hours: { from: '16:00', to: '17:00' } },
    })
    expect(findForm({ q: '۰۹۱۲ ۰۰۰ ۰۰۱۱' })).toMatchObject({ ok: true, data: { kind: 'phone' } })
  })
})
