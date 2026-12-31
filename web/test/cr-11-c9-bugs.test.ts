// (cr-11, cycle 9) The bugs of round 2 on the staff pages: "check the name" on bookings, "too many
// searches" as an alert, and where focus goes after an answer. From the gallery, in both languages.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { portalPaths, type CoreLang } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { staffEn, staffFa } from '../src/i18n/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-c9-bugs-'))
const LANGS: CoreLang[] = ['fa', 'en']
const pages = new Map<string, string>()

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
  const renderer = createRenderer(outDir)
  for (const lang of LANGS)
    for (const s of portalStaffStates(testConfig('sample'), lang))
      pages.set(`${lang}/${s.id}`, s.render(renderer))
})

describe.each(LANGS)('cycle 9, bugs of round 2 (%s)', (lang) => {
  const t = lang === 'fa' ? staffFa : staffEn
  const main = (id: string) => {
    const m = /<main\b[\s\S]*<\/main>/.exec(pages.get(`${lang}/${id}`) ?? '')?.[0]
    if (m === undefined) throw new Error(`no page ${id}`)
    return m
  }
  const check = `<span class="tag tag--off">${t.row.nameCheck}</span>`
  const count = (html: string, x: string) => html.split(x).length - 1
  const button = (html: string, re: RegExp) =>
    [...html.matchAll(/<button\b[^>]*>/g)].map((m) => m[0]).filter((b) => re.test(b))

  it('functional-2-04, BA-93: the visits list marks a name to check in both drawings, and the key names the mark', () => {
    const rows = main('portal-staff-visits-match').split('<li class="visit"').slice(1)
    expect(rows).toHaveLength(4)
    // the key of the tags stands before the first row or after the last
    expect(count(rows[0] ?? '', check)).toBe(2)
    expect(count(rows[1] ?? '', check)).toBe(0)
    const key = /<p class="tagkey[\s\S]*?<\/p>/.exec(main('portal-staff-visits-match'))?.[0]
    expect(key).toContain(check)
  })
  it('functional-2-04, BA-93: the booking found by the search, and its edit page, say it too', () => {
    const rows = main('portal-staff-find-name-check')
      .split(/<li class="row[ "]/)
      .slice(1)
    expect(rows.map((r) => count(r, check))).toEqual([1, 0])
    expect(count(main('portal-staff-edit-name-check'), check)).toBe(1)
    expect(count(main('portal-staff-edit-booking'), check)).toBe(0)
  })
  it('functional-2-02, -2-03, DS-148: too many searches is an alert on the danger wash, with its words, taking focus', () => {
    for (const id of [
      'portal-staff-patients-limited',
      'portal-staff-booking-limited',
      'link-limited',
      'record-link-login-limited',
    ]) {
      const m = main(id)
      const at = m.indexOf(t.patients.limited)
      expect(at, id).toBeGreaterThan(0)
      const box = m.slice(m.lastIndexOf('<div class="notice', at), at)
      expect(box, id).toMatch(
        /^<div class="notice notice--danger" role="alert" tabindex="-1" data-focus="summary" autofocus="">/,
      )
    }
  })
  it('functional-2-01: "continue without a record" opens the answer at the first name, "change" at the field', () => {
    const open = main('portal-staff-booking-new')
    const without = button(open, /data-do="continue"/)
    expect(without).toHaveLength(1)
    expect(without[0]).toMatch(/formaction="[^"]*\/staff\/bookings\/#n-first"/i)
    expect(without[0]).toContain('name="clear"')
    expect(without[0]).toContain('value="patient"')
    expect(open).toContain('id="n-first"')
    const change = button(main('portal-staff-booking-chosen'), /name="clear"/).at(-1)
    expect(change).toMatch(/formaction="[^"]*\/staff\/bookings\/#n-patient"/i)
    expect(change).toContain('value="patient"')
  })
  it('accessibility-2-3: what the plain search found takes the focus, and so does "nobody"', () => {
    const focus = (m: string) =>
      [...m.matchAll(/<[^>]*data-focus="results"[^>]*>/g)].map((x) => x[0])
    const [row, ...more] = focus(main('portal-staff-booking-search'))
    expect(row).toMatch(/^<input type="radio"[^>]* name="patient"/)
    expect(more).toHaveLength(0)
    // a refused form keeps the focus on its error
    expect(focus(main('portal-staff-booking-found'))).toHaveLength(0)
    expect(focus(main('portal-staff-booking-nobody'))[0]).toMatch(/role="status" tabindex="-1"/)
  })
  it('accessibility-2-3: the details and "use this for both" land on their notice; a refused account says so with focus', () => {
    const at = portalPaths.staff.section(lang, 11, 'details')
    expect(main('record-details')).toContain(`action="${at}#done"`)
    expect(main('record-emails-settle')).toContain(
      `action="${portalPaths.staff.recordEmail(lang, 11)}#done"`,
    )
    expect(main('record-links-problem')).toMatch(
      /<div class="notice notice--danger" role="alert" tabindex="-1" data-focus="summary" autofocus="">/,
    )
  })
  it('accessibility-2-5: the results of the check-in search have a heading, and it takes the focus', () => {
    const m = main('link-results')
    expect(m).toContain(`<h2 id="ci-r" tabindex="-1" data-focus="heading">${t.visit.results}</h2>`)
    expect(count(m, 'data-focus=')).toBe(1)
    expect(main('link')).toMatch(/<h1 tabindex="-1" data-focus="heading">/)
  })
})
