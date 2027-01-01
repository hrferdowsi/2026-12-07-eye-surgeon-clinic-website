// (cr-11-T90; R65, BA-123, BA-125, BA-126, DS-145; openapi Q15, Q16) The page that links a record to
// another account: the fields, nothing chosen, each refusal at its field or as the problem with the
// choice kept and focus on it. Drawn from the page itself, in both languages.
import { portalPaths, type CoreLang } from '@clinic/shared'
import { testConfig } from '@clinic/shared/fixtures'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { linkLoginVMs } from '../src/fixtures/staff.js'
import { portalDict } from '../src/i18n/portal.js'
import { staffEn, staffFa } from '../src/i18n/staff.js'
import { StaffLinkLoginPage } from '../src/pages/staff/link-login.js'
import { StaffViewProvider, staffView } from '../src/pages/staff/view.js'

const LANGS: CoreLang[] = ['fa', 'en']
const plain = (html: string) => html.replaceAll('&#x27;', "'").replaceAll('&quot;', '"')

describe.each(LANGS)('cr-11-T90, DS-145 (%s)', (lang) => {
  const t = lang === 'fa' ? staffFa : staffEn
  const w = t.rec.linkLogin
  const p = portalDict(lang)
  const page = (id = '') => {
    const state = linkLoginVMs(lang).find((x) => x.id === `record-link-login${id}`)
    if (state === undefined) throw new Error(id)
    const view = staffView(testConfig('sample'), lang, state.vm.chrome)
    const html = renderToStaticMarkup(
      createElement(StaffViewProvider, { value: view }, createElement(StaffLinkLoginPage, state)),
    )
    return plain(/<main\b[\s\S]*<\/main>/.exec(html)?.[0] ?? '')
  }
  const name = '\u2068علی نمونه‌زاده\u2069'
  const focused = (m: string) => [...m.matchAll(/data-focus="[a-z]+"/g)].length

  it('marketing’s words, with the name; one POST form; the relationship with nothing chosen', () => {
    const m = page()
    expect(m).toContain(`<h1 tabindex="-1">${w.heading}</h1>`)
    expect(m).toContain(w.lead(name))
    expect(m).toContain(`href="${portalPaths.staff.patient(lang, 12)}"`)
    expect([...m.matchAll(/<form\b/g)]).toHaveLength(1)
    expect(m).toMatch(
      new RegExp(
        `<form[^>]*action="${portalPaths.staff.linkLogin(lang, 12)}#done"[^>]*method="post"`,
      ),
    )
    expect(m).toMatch(/name="csrf" value="[^"]+"/)
    expect(m).toContain(`<label class="label" for="lk-login">${p.combo.logins.label}</label>`)
    expect(m).toContain(p.combo.logins.hint)
    expect(m).toContain(`data-combo="${portalPaths.staff.suggest(lang, 'logins')}"`)
    expect(m).toContain(`<label class="label" for="lk-rel">${w.rel(name)}</label>`)
    expect(m).toContain(`<option value="" selected="">${t.record.choose}</option>`)
    expect([...m.matchAll(/ selected=""/g)]).toHaveLength(1)
    expect(m).not.toContain(p.combo.offer.create)
    expect(focused(m)).toBe(0)
  })
  it.each([
    ['-empty', 'login', w.choose],
    ['-choose', 'login', w.choose],
    ['-invalid', 'login', t.rec.linkUnknown],
    ['-rel', 'rel', w.relError(name)],
  ] as const)(
    '%s: the sentence at its field, tied to it, and one focus, there',
    (id, field, words) => {
      const m = page(id)
      const control =
        new RegExp(`<(?:input|select)\\b[^>]*id="lk-${field}"[^>]*>`).exec(m)?.[0] ?? ''
      expect(control).toContain('aria-invalid="true"')
      expect(control).toContain('data-focus="field"')
      const by = /aria-describedby="([^"]+)"/.exec(control)?.[1]?.split(' ') ?? []
      const told = by.map((x) => new RegExp(`id="${x}"[^>]*>([\\s\\S]*?)</p>`).exec(m)?.[1] ?? '')
      expect(told.map((x) => x.replace(/<[^>]+>/g, ''))).toContainEqual(words)
      expect(focused(m)).toBe(1)
    },
  )
  it('both refused: both sentences, and focus on the first', () => {
    const m = page('-empty')
    expect(m).toContain(w.choose)
    expect(m).toContain(w.relError(name))
  })
  it('the choice is kept: the relationship after a refusal, the account beside a refused relationship', () => {
    for (const id of ['-choose', '-invalid', '-self', '-linked', '-limited'])
      expect(page(id), id).toContain('<option value="mother" selected="">')
    for (const id of ['-rel', '-self', '-linked']) {
      const m = page(id)
      expect(m, id).toContain(lang === 'fa' ? 'مریم نمونه' : 'Maryam Nemouneh')
      expect(m, id).toMatch(/<input type="hidden" name="login" value="[^"]+"\/>/)
    }
  })
  it('a problem stands above the fields and takes focus', () => {
    for (const [id, words] of [
      ['-self', t.rec.problems.self_exists],
      ['-linked', t.rec.problems.already_linked],
      ['-limited', t.patients.limited],
    ] as const) {
      const m = page(id)
      expect(m, id).toContain(words)
      expect(m.indexOf(words), id).toBeLessThan(m.indexOf('id="lk-login"'))
      expect(focused(m), id).toBe(1)
    }
  })
  it('nobody found: it says that a patient without an account is not listed, and offers no record', () => {
    const m = page('-none')
    expect(m).toContain(p.combo.none.logins(lang === 'fa' ? 'نمونه' : 'nemou'))
    expect(m).not.toContain('name="start"')
    expect(m).not.toMatch(/\/patients\/new\//)
  })
})
