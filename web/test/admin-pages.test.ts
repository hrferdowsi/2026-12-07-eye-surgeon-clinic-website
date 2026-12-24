// (cr-8-T40 part 1) The admin's home, users, new staff account and acting (S59 to S61, DS-80;
// R56, R58, R84; admin.fa.html #home, #users, #user-new, #act-start), from the gallery states, in
// Persian and English.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { portalPaths, type CoreLang } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { adminDict } from '../src/i18n/admin.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-admin-'))
const LANGS: CoreLang[] = ['fa', 'en']
const pages = new Map<string, string>()

beforeAll(async () => {
  const outDir = tmp()
  await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath: writeConfig(tmp(), 'sample'),
    outDir,
    contentDir: fixtureContent(join(tmp(), 'content')),
    images: () => [THEATRE],
  })
  const renderer = createRenderer(outDir)
  const config = testConfig('sample')
  for (const lang of LANGS)
    for (const s of portalStaffStates(config, lang))
      pages.set(`${lang}/${s.id}`, s.render(renderer))
}, 300_000)

const page = (lang: CoreLang, id: string) => {
  const html = pages.get(`${lang}/${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  return html
}
const main = (html: string) => html.slice(html.indexOf('<main'), html.indexOf('</main>'))

describe('cr-8-T40, S59: the admin home', () => {
  it('the open requests with kind, raiser and reason; the tasks; the admin section current', () => {
    for (const lang of LANGS) {
      const w = adminDict(lang)
      const html = page(lang, 'admin-home')
      const m = main(html)
      expect(m).toContain(`<h1>${w.home.title}</h1>`)
      expect(m.match(/<li class="row"/g)?.length).toBe(2)
      expect(m).toContain(w.kinds.archive)
      expect(m).toContain(`href="${portalPaths.admin.users(lang)}"`)
      expect(m).toContain(`href="${portalPaths.admin.act(lang)}"`)
      expect(html).toMatch(new RegExp(`href="${portalPaths.admin.home(lang)}" aria-current="page"`))
      expect(main(page(lang, 'admin-home-empty'))).toContain(w.home.none)
    }
  })
})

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
})

describe('cr-8-T40, R58: acting as a user', () => {
  it('only staff and patients who are not admins and not closed; the reason required with its limit', () => {
    for (const lang of LANGS) {
      const m = main(page(lang, 'admin-act'))
      expect(m.match(/<option value="\d+">/g)?.length).toBe(3)
      expect(m).not.toContain('<option value="6">')
      expect(m).toMatch(/<textarea[^>]*name="reason"[^>]*aria-describedby="as-reason-h"/)
      const bad = main(page(lang, 'admin-act-refused'))
      expect(bad).toContain('data-focus="summary"')
      expect(bad).toContain(adminDict(lang).act.errors.reason?.too_short)
    }
  })
})
