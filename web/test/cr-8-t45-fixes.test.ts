// (cr-8-T45, test fix round 1 of cr-8) The web bugs of test pass 1, each with the test that would
// have caught it, in Persian and English: test/bugs/<id>.md names the criterion.
// - cr-8-sit11-mobile-3 (= -functional-3; DS-84, R91): the staff booking form's reasons and the
//   operation question; "Book" on a check-up keeps `post-op` chosen.
// - cr-8-accessibility-p1-4 (= cr-8-sit11-accessibility-3, cr-8-sit11-mobile-2): a <bdi> takes its
//   own direction; numbers in groups are set left to right.
// - cr-8-mobile-p1-2 and the designer's wording notes.
// The merge compare (cr-8-sit11-functional-1) is tested in admin-pages-2.test.ts.
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStates } from '../src/fixtures/portal.js'
import { galleryStates } from '../src/fixtures/states.js'
import { portalStaffStates, staffStates } from '../src/fixtures/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { admin2Dict } from '../src/i18n/admin-2.js'
import { staffDict } from '../src/i18n/staff.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-t45-'))
const LANGS = ['fa', 'en'] as const
const pages = new Map<string, string>()
const config = testConfig('sample')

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
  for (const lang of LANGS) {
    for (const s of galleryStates(config)) pages.set(`${lang}/${s.id}`, s.render(renderer, lang))
    for (const s of portalStates()) pages.set(`${lang}/${s.id}`, s.render(renderer, lang))
    for (const s of portalStaffStates(config, lang))
      pages.set(`${lang}/${s.id}`, s.render(renderer))
  }
  // cr-7's staff pages (Persian): the phone booking form as the desk opens it.
  for (const s of staffStates(config)) pages.set(`cr7/${s.id}`, s.render(renderer))
}, 300_000)

const body = (lang: 'fa' | 'en' | 'cr7', id: string) => {
  const html = pages.get(`${lang}/${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  return html.slice(html.indexOf('<body')).replace(/<template\b[\s\S]*?<\/template>/g, '')
}
const main = (lang: 'fa' | 'en' | 'cr7', id: string) => {
  const b = body(lang, id)
  return b.slice(b.indexOf('<main'), b.indexOf('</main>'))
}
const text = (html: string) =>
  html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
const css = (file: string) => readFileSync(join(PRODUCT_ROOT, 'web/src/styles', file), 'utf8')
const rule = (sheet: string, selector: string) => {
  const at = sheet.indexOf(`\n${selector} {`)
  if (at === -1) throw new Error(`no rule ${selector}`)
  return sheet.slice(at, sheet.indexOf('}', at))
}

describe('cr-8-sit11-mobile-3 (DS-84, R91): the staff booking form', () => {
  it('lists the areas, the routine reason, the check-up reason and "other", in that order', () => {
    for (const lang of LANGS) {
      const t = staffDict(lang)
      const m = main(lang, 'staff-follow-up-book')
      const select = m.slice(
        m.indexOf('name="reason"'),
        m.indexOf('</select>', m.indexOf('name="reason"')),
      )
      const values = [...select.matchAll(/<option[^>]*value="([^"]+)"/g)].map((x) => x[1])
      const areas = config.areas.list.map((a) => a.id)
      expect(values).toEqual([...areas, 'routine', 'post-op', 'other'])
      expect(text(select)).toContain(t.row.routine)
      expect(text(select)).toContain(t.row.postOp)
      expect(text(select)).toContain(t.row.other)
    }
  })
  it('"Book" on a check-up: `post-op` from the server is chosen, not the first area', () => {
    for (const lang of LANGS) {
      const m = main(lang, 'staff-follow-up-book')
      expect(m).toMatch(/<option(?=[^>]*value="post-op")(?=[^>]*selected="")/)
      const reasons = m.slice(
        m.indexOf('name="reason"'),
        m.indexOf('</select>', m.indexOf('name="reason"')),
      )
      expect(reasons.match(/<option[^>]*selected=""/g)?.length).toBe(1)
      expect(m).toContain('name="follow_up" value="73"')
    }
  })
  it('then the optional operation question with three choices, none chosen', () => {
    for (const [lang, id] of [
      ['fa', 'staff-follow-up-book'],
      ['en', 'staff-follow-up-book'],
      ['cr7', 'staff-booking-new'],
      ['cr7', 'staff-booking-request'],
    ] as const) {
      const t = staffDict(lang === 'cr7' ? 'fa' : lang).bookingForm
      {
        const m = main(lang, id)
        const radios = [...m.matchAll(/<input[^>]*name="op"[^>]*>/g)].map((x) => x[0])
        expect(radios.map((r) => /value="([^"]+)"/.exec(r)?.[1])).toEqual(['yes', 'no', 'unsure'])
        expect(radios.some((r) => r.includes('checked'))).toBe(false)
        expect(radios.some((r) => r.includes('required'))).toBe(false)
        expect(text(m)).toContain(`${t.op} ${t.optional}`)
        expect(m.indexOf('name="op"')).toBeGreaterThan(m.indexOf('name="reason"'))
      }
    }
  })
  it('a refused form and a request keep the reason sent', () => {
    expect(main('cr7', 'staff-booking-taken')).toMatch(
      /<option(?=[^>]*value="strabismus")(?=[^>]*selected="")/,
    )
    expect(main('cr7', 'staff-booking-request')).toMatch(
      /<option(?=[^>]*value="eyelids")(?=[^>]*selected="")/,
    )
  })
})

describe('cr-8-accessibility-p1-4 (with cr-8-sit11-accessibility-3, -mobile-2): bdi direction', () => {
  it('a <bdi> no longer forces left to right or one line; dir="ltr" and .ltr still do', () => {
    const base = css('base.css')
    const bdi = rule(base, 'bdi')
    expect(bdi).not.toMatch(/direction|white-space/)
    const ltr = rule(base, ":where(bdi[dir='ltr']),\n.ltr")
    expect(ltr).toContain('direction: ltr')
    expect(ltr).toContain('white-space: nowrap')
  })
  it('long values wrap in the merge and change-request tables; the h2, h3 and row-name rules stay', () => {
    const portal = css('portal.css')
    // (cr-9-T4, bug cr-8-mobile-p3-1) between words only: break-word, never anywhere
    expect(rule(portal, '.tbl td bdi:not(.phone)')).toContain('overflow-wrap: break-word')
    expect(rule(portal, '.tbl td bdi:not(.phone)')).not.toContain('anywhere')
    expect(portal).toContain('.staff h2 bdi {')
    expect(portal).toContain('.staff .row__name bdi,\n.staff h3 bdi {')
  })
  it('a number in groups (phone, reference, patient number) is always dir="ltr", on every page', () => {
    // Digits split by spaces have no direction of their own: under dir="auto" in a Persian page
    // the groups would be drawn in reverse order.
    const grouped = /^\+?[0-9۰-۹]+(?:[\s\u00a0][0-9۰-۹]+)+$/
    let seen = 0
    for (const [key, html] of pages) {
      const b = html.slice(html.indexOf('<body'))
      for (const m of b.matchAll(/<bdi(\s[^>]*)?>([\s\S]*?)<\/bdi>/g)) {
        const attrs = m[1] ?? ''
        seen++
        if (attrs.includes('dir="ltr"')) continue
        expect(grouped.test(text(m[2] ?? '')), `${key}: <bdi${attrs}>${m[2] ?? ''}`).toBe(false)
      }
    }
    expect(seen).toBeGreaterThan(1000)
  })
  it('free text takes its own direction: notes, messages, reasons, and the dates in words', () => {
    for (const lang of LANGS) {
      const ch = main(lang, 'change-requests-long')
      const row = (field: string) => {
        const name =
          field === 'birth'
            ? staffDict(lang).record.birth
            : (admin2Dict(lang).change.fields[field] ?? '')
        const at = ch.indexOf(`>${name}<`)
        expect(at, field).toBeGreaterThan(-1)
        return ch.slice(at, ch.indexOf('</tr>', at))
      }
      expect(row('birth').match(/<bdi dir="auto">/g)?.length).toBe(2)
      expect(row('email').match(/<bdi dir="ltr">/g)?.length).toBe(2)
      expect(row('tel').match(/<bdi dir="ltr" class="phone">/g)?.length).toBe(2)
      const merge = main(lang, 'admin-merge-contact')
      const address = merge.slice(merge.indexOf('id="mg-address"'))
      expect(address.slice(0, address.indexOf('</tr>'))).toContain('<bdi dir="auto">')
    }
  })
})

describe('designer suggestions: wording and CSS', () => {
  it('cr-8-mobile-p1-2: a patient link in a request is at least 24 px high', () => {
    const r = css('portal.css')
    const at = r.indexOf('.staff-main .entry p > a:not(.btn) {')
    expect(at).toBeGreaterThan(-1)
    const block = r.slice(at, r.indexOf('}', at))
    expect(block).toContain('display: inline-block')
    expect(block).toContain('min-block-size: 24px')
    expect(block).toContain('padding-block: 3px')
  })
  it('the English error summary says "1 field needs" for one, "fields need" for more', () => {
    const m = main('en', 'admin-merge-refused')
    expect(text(m)).toContain('1 field needs your attention')
    expect(staffDict('en').bookingForm.summary('2')).toBe('2 fields need your attention')
  })
  it("the day list's count keeps each number with its word", () => {
    for (const lang of LANGS) {
      const t = staffDict(lang).day
      expect(t.counts('3', '5')).toMatch(/^3\u00a0\S+.*5\u00a0\S+/)
      expect(t.unconfirmed('1')).toMatch(/^1\u00a0/)
    }
  })
})
