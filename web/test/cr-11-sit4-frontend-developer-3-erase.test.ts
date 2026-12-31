// The erase page and the locked record after round 4 on sit: every visit with its own reason
// (cr-11-sit4-functional-03), what goes when medical records may be deleted (-functional-04), the
// records a kept login still opens (-functional-05), and the page that changed (-pen-04).
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { AdminEraseVM, CoreLang } from '@clinic/shared/core'
import {
  PATIENT_NUMBERS,
  PORTAL_NAMES,
  PRODUCT_ROOT,
  testConfig,
  writeConfig,
} from '@clinic/shared/fixtures'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { eraseDict } from '../src/i18n/admin-erase.js'
import { staffDict } from '../src/i18n/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import type { WebRenderer } from '../src/renderer-core.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const LANGS: CoreLang[] = ['fa', 'en']
const root = mkdtempSync(join(tmpdir(), 'web-fd3-erase-'))
const pages = new Map<string, string>()
let renderer: WebRenderer

beforeAll(async () => {
  const outDir = join(root, 'out')
  const config = join(root, 'config')
  mkdirSync(config)
  await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath: writeConfig(config, 'sample'),
    outDir,
    states: false,
    contentDir: fixtureContent(join(root, 'content')),
    images: () => [THEATRE],
  })
  renderer = createRenderer(outDir)
  for (const lang of LANGS)
    for (const s of portalStaffStates(testConfig('sample'), lang))
      if (/^admin-(erase|sealed)/.test(s.id)) pages.set(`${lang}/${s.id}`, s.render(renderer))
})
afterAll(() => {
  rmSync(root, { recursive: true, force: true })
})

const main = (lang: CoreLang, id: string) => {
  const html = pages.get(`${lang}/${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  return /<main[\s\S]*<\/main>/.exec(html)?.[0] ?? ''
}
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .replace(/ ([).،,:;؛])/g, '$1')
    .replace(/\( /g, '(')
    .trim()
const box = (html: string, id: string) =>
  text(new RegExp(`<section[^>]*aria-labelledby="${id}"[\\s\\S]*?</section>`).exec(html)?.[0] ?? '')
const nameOf = (p: { first: string; last: string }) => `${p.first} ${p.last}`

/** The state's view model with other values, drawn by the real renderer. */
function draw(lang: CoreLang, id: string, change: (vm: AdminEraseVM) => AdminEraseVM): string {
  const state = portalStaffStates(testConfig('sample'), lang).find((s) => s.id === id)
  if (state === undefined) throw new Error(`no state ${id}`)
  return state.render({
    ...renderer,
    admin: { ...renderer.admin, erase: (vm: AdminEraseVM) => renderer.admin.erase(change(vm)) },
  })
}

describe('cr-11-sit4-functional-03 (R103, BA-104): a locked record says the reason of each visit', () => {
  it('the area by its name; "Something else" only where that is the reason', () => {
    const areas = {
      fa: ['انحراف چشم', 'پلک'],
      en: ['Squint', 'Eyelids'],
    }
    for (const lang of LANGS) {
      const visits = box(main(lang, 'admin-sealed-record'), 'pv-h')
      for (const name of areas[lang]) expect(visits).toContain(name)
      expect(visits.split(staffDict(lang).row.other)).toHaveLength(2)
    }
  })
})

describe('cr-11-sit4-functional-04 (R103, DS-111): everything that goes is named and counted', () => {
  it('medical records may be deleted: the notes, messages, pathway and check-ups are under "will be deleted"', () => {
    const said = {
      fa: ['۲ یادداشت', '۴ پیام', 'مسیر جراحی', '۲ معاینهٔ پس از عمل یا قدم بعدی'],
      en: ['2 notes', '4 messages', 'the surgical pathway', '2 check-ups or next steps'],
    }
    const rows = { fa: ['۳ ویزیت گذشته', '۲ پرداخت'], en: ['3 past visits', '2 payments'] }
    for (const lang of LANGS) {
      const w = eraseDict(lang)
      const m = main(lang, 'admin-erase-medical')
      for (const words of said[lang]) {
        expect(box(m, 'er-g'), words).toContain(words)
        expect(box(m, 'er-s'), words).not.toContain(words)
      }
      // (cr-11-sit6-functional-04) the visits and payments stay, naming nobody
      for (const words of rows[lang]) {
        expect(box(m, 'er-g'), words).not.toContain(words)
        expect(box(m, 'er-s'), words).toContain(words)
      }
      expect(text(m)).not.toContain(w.locked)
      // with the switch off they are all locked
      const locked = main(lang, 'admin-erase')
      for (const words of [...said[lang], ...rows[lang]]) {
        expect(box(locked, 'er-g'), words).not.toContain(words)
        expect(box(locked, 'er-k'), words).toContain(words)
      }
      // nothing medical: no line about it ("after visits" is in the line that is always there)
      expect(box(main(lang, 'admin-erase-all'), 'er-g').replace(w.texts, '')).not.toMatch(
        /ویزیت|visit|۰|\b0\b/,
      )
    }
  })
})

describe('cr-11-sit4-functional-05 (DS-111, B-7): the records a kept login still opens', () => {
  it('one record: its name and relationship, as drawn', () => {
    const son = nameOf(PORTAL_NAMES.son)
    expect(box(main('fa', 'admin-erase'), 'er-k')).toContain(
      `پروندهٔ ${son} (فرزند) به آن وصل است؛ از این پس فقط آن پرونده را باز می‌کند.`,
    )
    expect(box(main('en', 'admin-erase'), 'er-k')).toContain(
      `The record of ${son} (child) is linked to it; from now on it opens only that one.`,
    )
  })
  it('two records, one of them the person’s own', () => {
    const [son, mother] = [nameOf(PORTAL_NAMES.son), nameOf(PORTAL_NAMES.mother)]
    expect(box(main('fa', 'admin-erase-medical'), 'er-s')).toContain(
      `پرونده‌های ${mother} (خودش) و ${son} (فرزند) به آن وصل‌اند؛ از این پس فقط آن پرونده‌ها را باز می‌کند.`,
    )
    expect(box(main('en', 'admin-erase-medical'), 'er-s')).toContain(
      `The records of ${mother} (own record) and ${son} (child) are linked to it; from now on it opens only those.`,
    )
  })
  it('the link holds what the account holder is to the patient; the page says what the patient is to them', () => {
    const said = { mother: 'child', guardian: 'child', child: 'parent', spouse: 'spouse' } as const
    for (const [relationship, word] of Object.entries(said)) {
      const html = draw('en', 'admin-erase', (vm) => ({
        ...vm,
        goes: {
          ...vm.goes,
          logins: vm.goes.logins.map((l) => ({
            ...l,
            opens: (l.opens ?? []).map((o) => ({
              ...o,
              relationship: relationship as keyof typeof said,
            })),
          })),
        },
      }))
      expect(box(html, 'er-k'), relationship).toContain(`(${word}) is linked to it`)
    }
  })
  it('a server that does not name them yet: the general sentence, which is true', () => {
    for (const lang of LANGS)
      expect(box(main(lang, 'admin-erase-logins'), 'er-k')).toContain(eraseDict(lang).loginOther)
  })
})

describe('cr-11-sit4-pen-04 (R103): the form says what the page showed, and a changed page says so', () => {
  it('`shown` goes back hidden, and only when the server gave it', () => {
    for (const lang of LANGS) {
      const field = /<input type="hidden" name="shown" value="([^"]*)"/
      expect(field.exec(main(lang, 'admin-erase'))?.[1]).toBe('sample-shown-1')
      expect(field.exec(main(lang, 'admin-erase-changed'))?.[1]).toBe('sample-shown-2')
      const without = draw(lang, 'admin-erase', ({ shown, ...vm }) => {
        expect(shown).toBeDefined()
        return vm
      })
      expect(without).not.toContain('name="shown"')
    }
  })
  it('409 changed: said first, with the lists of now; what was typed is kept but the tick is not', () => {
    for (const lang of LANGS) {
      const w = eraseDict(lang)
      const m = main(lang, 'admin-erase-changed')
      expect(m).toMatch(/role="alert"/)
      expect(text(m)).toContain(w.changed)
      expect(m.indexOf('role="alert"')).toBeLessThan(m.indexOf('class="twolists"'))
      expect(m).toMatch(/<input type="radio"[^>]*checked=""[^>]*value="phone"/)
      expect(m).toContain(`value="${PATIENT_NUMBERS.mother}"`)
      const tick = /<input type="checkbox"[^>]*name="checked"[^>]*>/.exec(m)?.[0] ?? ''
      expect(tick).not.toBe('')
      expect(tick).not.toContain('checked=""')
      expect(text(main(lang, 'admin-erase'))).not.toContain(w.changed)
    }
  })
  it('changed and refused at once: both are said, and the change comes first and takes the focus', () => {
    for (const lang of LANGS) {
      const html = draw(lang, 'admin-erase-changed', (vm) => ({
        ...vm,
        form: { ...vm.form, errors: [{ field: 'patient_no', code: 'required' }] },
      }))
      expect(text(html)).toContain(eraseDict(lang).changed)
      expect(html).toContain('href="#er-patient_no"')
      // session.js gives the focus to the first of them
      expect(html).toMatch(/class="notice notice--danger"[^>]*data-focus="summary"/)
      expect(html.indexOf('notice--danger')).toBeLessThan(html.indexOf('class="errsum"'))
    }
  })
})
