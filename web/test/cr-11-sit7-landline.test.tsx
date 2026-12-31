// (bugs cr-11-sit7-accessibility-2-3, WCAG 3.3.2, and cr-11-sit7-mobile-5, WCAG 3.3.3; BA-163) The
// landline's example is a landline, and a refusal speaks of an area code only for Iran.
import { recordForm, type CoreLang, type FormValues } from '@clinic/shared'
import { testConfig } from '@clinic/shared/fixtures'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { PhoneField, foreignLandline } from '../src/components/phone-field.js'
import { dict } from '../src/i18n/index.js'

const config = testConfig('sample')
const AREA = 'with its area code'
const draw = (lang: CoreLang, field: 'tel' | 'landline', values: FormValues = {}) => {
  const read = recordForm(config, { first: 'Sara', last: 'Sample', ...values }, lang)
  const errors = read.ok ? [] : read.errors.filter((e) => e.field === field)
  const f = { lang, form: 'booking' as const, prefix: 'x', values, errors }
  return renderToStaticMarkup(
    <PhoneField f={f} field={field} config={config} says={() => AREA} optional />,
  )
}
const hint = (html: string) => /id="x-\w+-h"><span data-iran="([^"]*)"[^>]*>([^<]*)</.exec(html)

describe('bug cr-11-sit7-accessibility-2-3: the example under a landline', () => {
  it('is a landline in the page’s digits, in the sentence of the mobile, in the page and for the script', () => {
    const nb = '\u00a0'
    for (const [lang, mobile, landline] of [
      ['en', `For example 0912${nb}000${nb}1234`, `For example 021${nb}0000${nb}1234`],
      ['fa', 'مثل ۰۹۱۲۰۰۰۱۲۳۴', `مثل ۰۲۱${nb}۰۰۰۰${nb}۱۲۳۴`],
    ] as const) {
      expect(hint(draw(lang, 'tel'))?.slice(1)).toEqual([mobile, mobile])
      expect(hint(draw(lang, 'landline'))?.slice(1)).toEqual([landline, landline])
    }
  })
  it('is a number the field takes', () => {
    for (const landline of ['021 0000 1234', '۰۲۱ ۰۰۰۰ ۱۲۳۴'])
      expect(
        recordForm(config, { first: 'Sara', last: 'Sample', tel: '0912 000 1234', landline }, 'en'),
      ).toMatchObject({ ok: true, data: { landline: { e164: '+982100001234' } } })
  })
})

describe('bug cr-11-sit7-mobile-5: a refused landline', () => {
  const error = (html: string) => /id="x-landline-e">.*?<span>([^<]*)</s.exec(html)?.[1]
  const sent = (country: string, cc: string, landline: string): FormValues => ({
    landline_country: country,
    landline_cc: cc,
    landline_was: 'IR',
    landline,
  })
  it('speaks of the area code with Iran, and uses the phone field’s own words for another country', () => {
    for (const lang of ['fa', 'en'] as const) {
      const own = dict(lang).forms.phone.errors.tel?.invalid
      for (const [values, want] of [
        [sent('IR', '98', '2284 5812'), AREA],
        [sent('IR', '98', '0912 000 1234'), AREA],
        [sent('IR', '98', '+98 912 000 1234'), AREA],
        [sent('DE', '49', '30 123456789012'), own],
        // The script off: one part changed, or a whole number pasted beside Iran.
        [sent('DE', '98', '30 123456789012'), own],
        [sent('IR', '49', '30 123456789012'), own],
        [sent('IR', '98', '+49 30 12345678901234'), own],
        [sent('other', '870', '1'), own],
      ] as const)
        expect(error(draw(lang, 'landline', values)), JSON.stringify(values)).toBe(want)
    }
  })
  it('is about the landline’s number only', () => {
    expect(foreignLandline(sent('DE', '49', 'x'), { field: 'landline', code: 'digits' })).toBe(
      false,
    )
    expect(foreignLandline(sent('DE', '49', '1'), { field: 'tel', code: 'invalid' })).toBe(false)
  })
})
