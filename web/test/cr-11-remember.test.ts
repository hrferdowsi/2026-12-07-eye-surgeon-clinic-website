// cr-11-T121: the tick that remembers the country of a phone number (R1b, BA-137, MK-96, DS-159).
import { join } from 'node:path'
import { loadConfig, type FormValues, type Lang, type PhoneOpensVM } from '@clinic/shared'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { PhoneField } from '../src/components/phone-field.js'
import { dict } from '../src/i18n/index.js'
import { PRODUCT_ROOT } from '@clinic/shared/fixtures'

const config = loadConfig(join(PRODUCT_ROOT, 'config', 'site.yaml'))

const draw = (values: FormValues, opens?: PhoneOpensVM, keep = true, lang: Lang = 'en') => {
  const html = renderToStaticMarkup(
    createElement(PhoneField, {
      f: { lang, form: 'booking', prefix: 'b', values, errors: [] },
      config,
      opens,
      keep,
    }),
  )
  const box = /<div class="tel3__keep"[^>]*>/.exec(html)?.[0]
  const tick = /<input[^>]*name="remember_country"[^>]*>/.exec(html)?.[0] ?? ''
  return { html, there: box !== undefined, shown: box?.includes('hidden') === false, tick }
}

describe('cr-11-T121: the country tick', () => {
  it('stands behind Iran and "another country", and shows, not ticked, for any other', () => {
    expect(draw({})).toMatchObject({ there: true, shown: false })
    expect(draw({ tel_country: 'other', tel_cc: '999' }).shown).toBe(false)
    const iraq = draw({ tel_country: 'IQ', tel_cc: '964' })
    expect(iraq.shown).toBe(true)
    expect(iraq.tick).not.toContain('checked')
    expect(iraq.html).toContain(dict('en').forms.phone.keep[1])
  })
  it('is on when the country came from the cookie, with the way to remove it', () => {
    for (const lang of ['fa', 'en', 'ar', 'tg'] as const) {
      const got = draw({}, { country: 'IQ', remembered: true }, true, lang)
      expect(got.shown).toBe(true)
      expect(got.tick).toContain('checked')
      expect(got.html).toContain(dict(lang).forms.phone.keep[2])
    }
  })
  it('a form that came back keeps the answer it was sent with', () => {
    const opens: PhoneOpensVM = { country: 'IQ', remembered: true }
    const phone = { tel_country: 'IQ', tel_cc: '964' }
    expect(draw(phone, opens).tick).not.toContain('checked')
    expect(draw({ ...phone, remember_country: 'on' }).tick).toContain('checked')
  })
  it('is not on a form that cannot keep it', () => {
    expect(draw({}, undefined, false).there).toBe(false)
  })
})
