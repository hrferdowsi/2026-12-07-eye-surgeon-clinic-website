// (cr-11, sit round 3; bugs cr-11-sit3-functional-3-01, -accessibility-1, -accessibility-3-1 and
// -accessibility-3-2) What the pages of these bugs hold, from their gallery states.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { portalPaths, type CoreLang } from '@clinic/shared'
import { PRODUCT_ROOT, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStates, usersReused } from '../src/fixtures/portal.js'
import { switchesStates } from '../src/fixtures/switches.js'
import { adminDict } from '../src/i18n/admin.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-c10-bugs-'))
const LANGS: CoreLang[] = ['fa', 'en']
const pages = new Map<string, string>()
let r: ReturnType<typeof createRenderer>

beforeAll(async () => {
  const outDir = tmp()
  await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath: writeConfig(tmp(), 'sample'),
    outDir,
    states: false,
    contentDir: fixtureContent(join(tmp(), 'content')),
  })
  r = createRenderer(outDir)
  for (const lang of LANGS) {
    for (const s of portalStates()) pages.set(`${lang}/${s.id}`, s.render(r, lang))
    for (const s of switchesStates(lang)) pages.set(`${lang}/${s.id}`, s.render(r))
  }
}, 300_000)

const page = (lang: CoreLang, id: string) => {
  const html = pages.get(`${lang}/${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  return html
}
const main = (html: string) => html.slice(html.indexOf('<main'), html.indexOf('</main>'))
const row = (html: string, id: number) =>
  new RegExp(`<tr data-row="${String(id)}">[\\s\\S]*?</tr>`).exec(html)?.[0] ?? ''

describe.each(LANGS)('sit round 3 (%s)', (lang) => {
  it('P12, bug cr-11-sit3-functional-3-01: a "new password" form sent twice opens its own row, and says so', () => {
    const words = adminDict(lang).users.passwordReused.replaceAll('’', '&#x27;')
    const html = page(lang, 'portal-admin-users-password-reused')
    expect(row(html, 5)).toContain('<details class="more issue" open="">')
    expect(row(html, 5)).toMatch(/class="notice notice--danger" role="alert"[^>]*data-focus/)
    expect(row(html, 5)).toContain(words)
    // the form is there to make a new one, with its tick empty
    expect(row(html, 5)).toContain(`action="${portalPaths.staff.loginPassword(lang, 5)}"`)
    expect(row(html, 5)).not.toContain('checked=""')
    expect(row(html, 41)).toContain('<details class="more issue">')
    expect(html.split(words)).toHaveLength(2)
  })

  it('the users page is as before when no form was sent twice, and while the server sends no `issue`', () => {
    const before = usersReused(lang)
    delete before.issue
    for (const vm of [usersReused(lang, null), before]) {
      const html = r.admin.users(vm)
      expect(html).not.toContain(adminDict(lang).users.passwordReused.slice(0, 20))
      expect(html).not.toContain('<details class="more issue" open')
    }
  })

  it('bug cr-11-sit3-accessibility-1: every form of the online services lands on its answer, and no link does', () => {
    const at = portalPaths.staff.switches(lang)
    for (const id of ['services', 'services-saved', 'services-off', 'services-ask-some']) {
      const html = main(page(lang, id))
      const actions = [...html.matchAll(/<form\b[^>]*\baction="([^"]*)"/g)].map((m) => m[1])
      expect(actions.length).toBeGreaterThan(0)
      expect(new Set(actions)).toEqual(new Set([`${at}#done`]))
      expect(html).not.toContain(`href="${at}#done"`)
    }
    for (const id of ['services-saved', 'services-unchanged'])
      expect(main(page(lang, id))).toMatch(/role="status" id="done" tabindex="-1"/)
  })

  it('bug cr-11-sit3-accessibility-3-1: acting starts and stops on the heading of the home that opens', () => {
    const acting = page(lang, 'portal-chrome-acting')
    const stops = [...acting.matchAll(/action="([^"]*act\/stop[^"]*)"/g)].map((m) => m[1])
    expect(stops).toEqual([
      `${portalPaths.actStop(lang)}#home-h`,
      `${portalPaths.actStop(lang)}#home-h`,
    ])
    for (const id of ['portal-chrome-patient', 'services-home-admin', 'services-home-doctor'])
      expect(main(page(lang, id))).toContain('<h1 id="home-h" tabindex="-1">')
  })

  it("bug cr-11-sit3-accessibility-3-2: a staff login's password is in Admin, a patient's in Patients", () => {
    const current = (id: string) =>
      /<nav class="tabs"[\s\S]*?<\/nav>/
        .exec(page(lang, id))?.[0]
        .match(/<a[^>]*aria-current="page"[^>]*>/g)
        ?.map((a) => /href="([^"]*)"/.exec(a)?.[1])
    const admin = [portalPaths.admin.users(lang)]
    const patients = [portalPaths.staff.find(lang)]
    expect(current('portal-otp-staff')).toEqual(admin)
    expect(current('portal-otp-staff-reset')).toEqual(admin)
    expect(current('portal-otp-reset')).toEqual(patients)
    expect(current('portal-otp-desk')).toEqual(patients)
  })
})
