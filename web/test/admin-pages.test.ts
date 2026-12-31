// (cr-8-T40 part 1) The admin's users and new staff account (S60, S61, DS-80; R56, R84;
// admin.fa.html #users, #user-new), from the gallery states, in Persian and English. The home and
// acting as a user are in cr-11-home.test.ts.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { portalPaths, type CoreLang } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalChrome } from '../src/fixtures/portal.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { adminDict } from '../src/i18n/admin.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-admin-'))
const LANGS: CoreLang[] = ['fa', 'en']
const pages = new Map<string, string>()
let renderer: ReturnType<typeof createRenderer>

beforeAll(async () => {
  const outDir = tmp()
  await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath: writeConfig(tmp(), 'sample'),
    outDir,
    states: false,
    contentDir: fixtureContent(join(tmp(), 'content')),
    images: () => [THEATRE],
  })
  renderer = createRenderer(outDir)
  const config = testConfig('sample')
  for (const lang of LANGS)
    for (const s of portalStaffStates(config, lang))
      pages.set(`${lang}/${s.id}`, s.render(renderer))
}, 300_000)

/** The new account sent as a doctor's with `doctor` as the calendar: refused for it when empty,
 *  else for the email. The calendar is the one of the state `admin-new-user`. */
const calendarPage = (lang: CoreLang, doctor: string): string => {
  const chrome = portalChrome(lang, 'admin', {}, portalPaths.admin.newUser)
  return renderer.admin.newUser({
    chrome,
    calendarsWithoutLogin: [{ id: 1, name: 'Dr Sample', role: 'doctor', title: 'doctor' }],
    form: {
      token: 't',
      values: { role: 'doctor', doctor },
      errors: [
        doctor === ''
          ? { field: 'doctor', code: 'required' }
          : { field: 'email', code: 'required' },
      ],
      problem: null,
    },
  })
}

const page = (lang: CoreLang, id: string) => {
  const html = pages.get(`${lang}/${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  return html
}
const main = (html: string) => html.slice(html.indexOf('<main'), html.indexOf('</main>'))

describe('cr-8-T40, S60, DS-80: the users table', () => {
  it('a captioned table with column headers in a focusable, named scrolling region', () => {
    for (const lang of LANGS) {
      const m = main(page(lang, 'admin-users'))
      expect(m).toMatch(
        /<div class="tblwrap" role="region" aria-labelledby="ut-c" tabindex="0"><table class="tbl"><caption id="ut-c">/,
      )
      expect(m.match(/<th scope="col">/g)?.length).toBe(8)
      // (cr-8 cycle 16) the admin's own row too; each row header is named by the row's actions
      expect(m.match(/<th scope="row" id="u-\d+">/g)?.length).toBe(5)
    }
  })
  it('filters labelled above, sent by POST; "Export for Excel" is a button carrying the filter; the pager is small POST forms', () => {
    for (const lang of LANGS) {
      const w = adminDict(lang)
      const m = main(page(lang, 'admin-users'))
      expect(m).toMatch(
        new RegExp(
          `<form class="filters"[^>]*action="${portalPaths.admin.users(lang)}" method="post"`,
        ),
      )
      for (const id of ['uf-q', 'uf-role', 'uf-status'])
        expect(m).toMatch(new RegExp(`<label class="label small" for="${id}">`))
      const exp = new RegExp(
        `<form class="export" action="${portalPaths.admin.export(lang)}" method="post">(?:(?!</form>)[\\s\\S])*</form>`,
      ).exec(m)?.[0]
      expect(exp).toMatch(
        new RegExp(
          `<button class="btn btn--line btn--s" type="submit"><svg[\\s\\S]*?</svg>${w.users.export}</button>`,
        ),
      )
      expect(exp).toContain('<input type="hidden" name="role" value="assistant"/>')
      expect(m).toContain('<input type="hidden" name="page" value="1"/>')
      expect(m).toContain('<input type="hidden" name="page" value="3"/>')
      expect(m).not.toMatch(/<a [^>]*href="[^"]*\?/)
    }
  })
  it('status in words; close or reopen an account as a POST', () => {
    for (const lang of LANGS) {
      const w = adminDict(lang)
      const m = main(page(lang, 'admin-users'))
      for (const k of ['active', 'must_change', 'locked', 'disabled'] as const)
        expect(m).toContain(w.statuses[k])
      expect(m).toContain(`action="${portalPaths.admin.user(lang, 6, 'enable')}"`)
      expect(m).toContain(`action="${portalPaths.admin.user(lang, 5, 'disable')}"`)
    }
  })
  it('contract 1.27.9: the linked records by name, each a link; without the names, the number', () => {
    for (const lang of LANGS) {
      const m = main(page(lang, 'admin-users'))
      for (const id of [42, 12])
        expect(m).toContain(`<a href="${portalPaths.staff.section(lang, id, 'details')}"><bdi>`)
      // DS-80, bug cr-11-sit4-mobile-2-2: after the link who it is to the account holder, then the number.
      const said = [...m.matchAll(/<\/bdi><\/a> \(([^)]+)\)(.)[^<]*<(\w+) class="code"/g)]
      expect(said.map((x) => x[1])).toEqual(
        lang === 'fa' ? ['خودش', 'پدر یا مادر'] : ['own record', 'parent'],
      )
      const numbers = main(page(lang, 'admin-users-numbers'))
      expect(numbers).toContain('class="code"')
      expect(numbers).not.toContain('/staff/patients/')
    }
  })
  it('a refused date: the summary takes focus and links to the date', () => {
    for (const lang of LANGS) {
      const m = main(page(lang, 'admin-users-refused'))
      expect(m).toContain('data-focus="summary"')
      expect(m).toContain('href="#uf-from"')
      expect(m).toMatch(
        /id="uf-from_month"[^>]*value="13"[^>]*aria-invalid="true"|id="uf-from_month"[^>]*aria-invalid="true"/,
      )
      expect(m).toContain(adminDict(lang).users.noMatch)
    }
  })
})

describe('cr-8-T40, S61, R56: a new staff account', () => {
  it('names, role, title for doctors, email; the token; refused with its summary; 409 in words', () => {
    for (const lang of LANGS) {
      const w = adminDict(lang)
      const m = main(page(lang, 'admin-new-user'))
      const sent = [...m.slice(m.indexOf('newstaff')).matchAll(/<input[^>]* name="(\w+)"/g)].map(
        (x) => x[1],
      )
      // in the page's order (admin.fa.html#user-new)
      expect([...new Set(sent)]).toEqual([
        'csrf',
        'form_token',
        'first_fa',
        'last_fa',
        'first_en',
        'last_en',
        'role',
        'title',
        'doctor',
        'email',
      ])
      const bad = main(page(lang, 'admin-new-user-refused'))
      expect(bad).toContain('data-focus="summary"')
      expect(bad).toContain(w.newUser.errors.email?.required)
      for (const field of ['first_fa', 'last_fa', 'first_en', 'last_en'])
        expect(bad).toMatch(new RegExp(`id="nu-${field}"[^>]*aria-invalid="true"`))
      const taken = main(page(lang, 'admin-new-user-taken'))
      expect(taken).toMatch(/role="alert" tabindex="-1" data-focus="summary"/)
      expect(taken).toContain(w.newUser.problems.email_taken)
      expect(taken).toContain('value="assistant@example.com"')
      // the four names typed are still there
      for (const [field, typed] of [
        ['first_fa', 'منشی'],
        ['last_fa', 'نمونه'],
        ['first_en', 'Assistant'],
        ['last_en', 'Sample'],
      ] as const)
        expect(taken).toMatch(new RegExp(`id="nu-${field}"[^>]*value="${typed}"`))
    }
  })
  it('cr-11-T54, Q1: each name in its own language, refused under its own field', () => {
    for (const lang of LANGS) {
      const n = adminDict(lang).newUser
      const m = main(page(lang, 'admin-new-user-names'))
      for (const [field, code] of [
        ['first_fa', 'required'],
        ['last_fa', 'chars'],
        ['last_en', 'required'],
      ] as const) {
        expect(m).toMatch(
          new RegExp(
            `<input(?=[^>]*id="nu-${field}")(?=[^>]*lang="${field.slice(-2)}")(?=[^>]*aria-invalid="true")(?=[^>]*aria-describedby="nu-${field}-e")`,
          ),
        )
        expect(m).toContain(`href="#nu-${field}"`)
        expect(m.split(n.errors[field]?.[code] ?? '?')).toHaveLength(3)
      }
      expect(m).toContain('value="Sample"')
    }
  })
  it('cr-11-T54: the summary names the wrong fields in the page’s order, whatever the server’s', () => {
    for (const lang of LANGS) {
      const html = renderer.admin.newUser({
        chrome: portalChrome(lang, 'admin', {}, portalPaths.admin.newUser),
        calendarsWithoutLogin: [],
        form: {
          token: 't',
          values: {},
          errors: (['role', 'first_fa', 'email', 'last_en'] as const).map((field) => ({
            field,
            code: 'required',
          })),
          problem: null,
        },
      })
      expect([...main(html).matchAll(/href="#nu-(\w+)"/g)].map((x) => x[1])).toEqual([
        'first_fa',
        'last_en',
        'role',
        'email',
      ])
    }
  })
  it('DS-112, bug cr-11-T52-regression-1, BA-105: the calendar question, nothing chosen in advance; not answering is refused in words', () => {
    const question = (html: string) =>
      /<fieldset class="field whichcal"[\s\S]*?<\/fieldset>/.exec(main(html))?.[0] ?? ''
    for (const lang of LANGS) {
      const n = adminDict(lang).newUser
      const asked = question(page(lang, 'admin-new-user-calendar'))
      expect(asked).toContain(`<legend class="label">${n.calendar}</legend>`)
      expect(asked).toContain(n.calendarNew)
      expect(asked).toContain(n.calendarHint)
      expect(asked).toContain(
        lang === 'fa'
          ? 'تقویم بینایی‌سنج نمونه (۴ نوبت پیش رو)'
          : 'Sample Optometrist’s calendar (4 upcoming bookings)',
      )
      expect(asked).toContain(lang === 'fa' ? '(۱ نوبت پیش رو)' : '(1 upcoming booking)')
      expect(asked.match(/name="doctor"/g)).toHaveLength(3)
      expect(asked).not.toContain('checked=')
      expect(asked).toContain(n.errors.doctor?.required)
      // `upcoming` is optional: without it the calendar has its name only
      const plain = question(page(lang, 'admin-new-user-names'))
      expect(plain).not.toMatch(/\([\d۰-۹]+ /)
      // Another field refused: the new calendar stays chosen.
      expect(plain).toMatch(/checked="" value="new"|value="new" checked=""/)
      expect(question(calendarPage(lang, ''))).toContain('aria-invalid="true"')
      // every calendar has an account: no question
      expect(question(page(lang, 'admin-new-user-taken'))).toBe('')
      expect(page(lang, 'admin-new-user-calendar')).not.toContain('Existing calendar')
    }
  })
})
