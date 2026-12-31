// (cr-11-T88; R106, openapi Q15 and Q16; BA-126, BA-128, DS-135, DS-137) What the look-up draws:
// the field without script, the piece that answers it, and the person chosen in a form.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { brotliCompressSync, constants } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { minifyScript, readScript } from '../src/build/scripts.js'
import { Combo, PickField, Suggestions } from '../src/components/combo.js'
import { comboPatients, suggestStates } from '../src/fixtures/combo.js'
import { portalDict } from '../src/i18n/portal.js'

const LANGS = ['fa', 'en'] as const
const words = (html: string) =>
  html
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
const answer = (lang: 'fa' | 'en', id: string) => {
  const vm = suggestStates(lang)[id]
  if (vm === undefined) throw new Error(`no answer ${id}`)
  return renderToStaticMarkup(createElement(Suggestions, { vm }))
}
const options = (html: string) =>
  [
    ...html.matchAll(
      /<div class="combo__opt[^>]*role="option"[^>]*>[\s\S]*?(?=<div class="combo__opt|<\/div>)/g,
    ),
  ].map((m) => m[0])

describe('cr-11-T88: the answer of the suggestions', () => {
  it('BA-128: an option reads name, number, birth, phone, then the marks, in the page’s language', () => {
    const [one, two] = options(answer('fa', 'results'))
    expect(words(one ?? '')).toBe(
      'مریم نمونه شمارهٔ پرونده ۲۰۰۰۰۱۱ متولد ۱۳۶۴ چهار رقم آخر تلفن ۰۰۱۱',
    )
    expect(words(two ?? '')).toMatch(/^نگار نمونه‌ای شمارهٔ پرونده ۲۰۰۰۰۱۳ .*بررسی نشده/)
    const [en] = options(answer('en', 'results'))
    expect(words(en ?? '')).toBe(
      'Maryam Nemouneh Patient number 2000011 born 1985 phone ending in 0011',
    )
  })

  it('Q15: beside its words an option holds only its value; the whole birth date is nowhere', () => {
    for (const lang of LANGS)
      for (const id of ['results', 'users']) {
        const html = answer(lang, id)
        for (const o of options(html))
          expect(/^<div ([^>]*)>/.exec(o)?.[1]).toMatch(
            /^class="combo__opt" role="option" aria-selected="false" data-value="\d+"$/,
          )
        expect(html).not.toContain('1985-05')
        expect(html).not.toContain('<!--')
      }
  })

  it('a merge names a record by its number, a link names a login by its sign-in', () => {
    const { results, users } = suggestStates('en')
    if (results?.kind !== 'patients' || users === undefined) throw new Error('fixture')
    const draw = (vm: Parameters<typeof Suggestions>[0]['vm']) =>
      renderToStaticMarkup(createElement(Suggestions, { vm }))
    expect(draw({ ...results, place: 'merge' })).toContain('data-value="2000011"')
    if (users.kind === 'patients') throw new Error('fixture')
    expect(draw({ ...users, kind: 'logins' })).toContain('data-value="2000011"')
    expect(draw(users)).toContain('data-value="21"')
  })

  it('the typed letters are underlined, not bold', () => {
    expect(answer('en', 'results')).toContain('Maryam <mark>Nemou</mark>neh')
  })

  it('DS-137: the count and how to choose; more than eight; one; nothing; paused', () => {
    const say = (lang: 'fa' | 'en', id: string) =>
      words(/<p hidden="" data-say="">([\s\S]*?)<\/p>/.exec(answer(lang, id))?.[1] ?? '')
    expect(say('fa', 'results')).toBe('۳ بیمار پیدا شد. با کلیدهای بالا و پایین انتخاب کنید.')
    expect(say('en', 'one')).toBe('1 patient found. Use the up and down arrow keys to choose.')
    expect(say('en', 'more')).toMatch(/^The first 8\. Press Search to see all\. Use/)
    expect(answer('en', 'more')).not.toContain('patients found')
    expect(options(answer('en', 'more'))).toHaveLength(8)
    expect(say('en', 'users')).toMatch(/^2 users found/)
    expect(say('fa', 'paused')).toBe(portalDict('fa').combo.paused)
    for (const id of ['none', 'noUsers', 'noLogins', 'paused'])
      expect(options(answer('en', id)), id).toHaveLength(0)
    expect(answer('en', 'create')).toContain('data-act="create"')
    expect(answer('en', 'continue')).toContain('data-act="continue"')
  })

  it('what was typed is text, never markup', () => {
    const vm = suggestStates('en').none
    if (vm === undefined) throw new Error('fixture')
    const html = renderToStaticMarkup(
      createElement(Suggestions, { vm: { ...vm, q: '<img src=x onerror=1>' } }),
    )
    expect(html).not.toContain('<img')
  })
})

describe('cr-11-T88: the field', () => {
  it('DS-135: without script a label, a hint, a text field with no role, and a Search button', () => {
    for (const lang of LANGS) {
      const w = portalDict(lang).combo
      const html = renderToStaticMarkup(
        createElement(Combo, {
          id: 'x',
          lang,
          kind: 'patients',
          ...w.patients,
          value: '',
          open: (id: number) => `/staff/patients/${String(id)}/`,
        }),
      )
      const input = /<input[^>]*>/.exec(html)?.[0] ?? ''
      expect(input).toContain('type="text"')
      expect(input).toContain('autoComplete="off"')
      expect(input).not.toMatch(/role=|aria-expanded|placeholder/)
      expect(html).toContain(`<label class="label" for="x">${w.patients.label}</label>`)
      expect(html).toContain(`data-find="">${w.search}</button>`)
      expect(html).toContain('data-open="/staff/patients/*/"')
    }
  })

  it('Q16: rows of a plain search are radio buttons and none is chosen, also when there is one', () => {
    const w = portalDict('en').combo
    const draw = (pick: Parameters<typeof PickField>[0]['pick']) =>
      renderToStaticMarkup(
        createElement(PickField, {
          id: 'x',
          name: 'patient',
          lang: 'en',
          kind: 'patients',
          place: 'message',
          ...w.pick,
          pick,
        }),
      )
    const people = comboPatients('en')
    const one = draw({ q: 'nem', chosen: null, results: people.slice(0, 1), more: false })
    expect(one).toMatch(/type="radio"[^>]* name="patient" value="11"/)
    expect(one).not.toContain('checked')
    // Only one field named `patient` is sent.
    const hidden = /<input type="hidden"[^>]*>/.exec(one)?.[0] ?? ''
    expect(hidden).toContain('name="patient"')
    expect(hidden).toContain('disabled=""')
    const chosen = draw({ q: '', chosen: people[0] ?? null, results: null, more: false })
    expect(chosen).toContain('type="hidden" name="patient" value="11"')
    expect(chosen).toContain('aria-label="Change patient"')
  })
})

// The browser check is web/e2e/cr-11-sit5-frontend-3-lookup.spec.ts; this one runs where there is
// no WebKit too.
it('bug cr-11-sit5-mobile-2-1: the rows of the list are as high as their text, in every engine', () => {
  const css = readFileSync(new URL('../src/styles/portal.css', import.meta.url), 'utf8')
  expect(/^\.combo__list \{([^}]*)\}/m.exec(css)?.[1]).toMatch(/grid-auto-rows: max-content;/)
})

describe('cr-11-T88: combo.js', () => {
  const js = minifyScript(readScript('combo.js'))
  it('is at most 2.5 kB Brotli', () => {
    expect(
      brotliCompressSync(Buffer.from(js), { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } })
        .length,
    ).toBeLessThanOrEqual(2_500)
  })
  it('cr-11-T160: the scripts of the phone booking page are at most 9 000 bytes together (standards 13h)', () => {
    const sizes = (['forms.js', 'fields.js', 'combo.js', 'session.js'] as const).map(
      (name) =>
        brotliCompressSync(Buffer.from(minifyScript(readScript(name))), {
          params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
        }).length,
    )
    expect(sizes.reduce((sum, n) => sum + n, 0)).toBeLessThanOrEqual(9_000)
  })
  it('holds no sentence and stores nothing', () => {
    expect(js).not.toMatch(/[آ-ی]{2}/)
    expect(js).not.toMatch(/localStorage|sessionStorage|cookie|history\.|innerHTML/)
  })
})
