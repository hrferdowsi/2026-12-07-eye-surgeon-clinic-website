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
      expect(exp).toContain(
        `<button class="btn btn--line btn--s" type="submit">${w.users.export}</button>`,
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
      for (const name of ['name_fa', 'name_en', 'role', 'title', 'email', 'doctor', 'form_token'])
        expect(m).toContain(`name="${name}"`)
      const bad = main(page(lang, 'admin-new-user-refused'))
      expect(bad).toContain('data-focus="summary"')
      expect(bad).toContain(w.newUser.errors.email?.required)
      const taken = main(page(lang, 'admin-new-user-taken'))
      expect(taken).toMatch(/role="alert" tabindex="-1" data-focus="summary"/)
      expect(taken).toContain(w.newUser.problems.email_taken)
      expect(taken).toContain('value="assistant@example.com"')
    }
  })
  it('bug cr-11-T52-regression-1, BA-105: a new calendar has a value of its own; none is chosen; not answering is refused in words', () => {
    for (const lang of LANGS) {
      const n = adminDict(lang).newUser
      const m = main(page(lang, 'admin-new-user'))
      const select = /<select[^>]*name="doctor"[^>]*>.*?<\/select>/s.exec(m)?.[0] ?? ''
      expect(select).toContain(`<option value="" selected="">${n.calendarChoose}</option>`)
      expect(select).toContain(`<option value="new">${n.calendarNew}</option>`)
      const refused = main(calendarPage(lang, ''))
      expect(refused).toContain(n.errors.doctor?.required)
      expect(refused).toMatch(/<select[^>]*id="nu-doctor"[^>]*aria-invalid="true"/)
      // Another field refused: the new calendar stays chosen.
      expect(main(calendarPage(lang, 'new'))).toContain('<option value="new" selected="">')
    }
  })
})
