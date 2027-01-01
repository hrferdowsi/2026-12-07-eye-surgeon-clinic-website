// (cr-8 cycle 10) The web bugs of SIT round 4 and of the T29 regression run, each with the test
// that would have caught it, in Persian and English: test/bugs/<id>.md names the criterion.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { portalPaths, type CoreLang } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStates } from '../src/fixtures/portal.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { galleryStates } from '../src/fixtures/states.js'
import { THEATRE } from '../src/images/manifest.js'
import { dict as publicDict } from '../src/i18n/index.js'
import { portalDict } from '../src/i18n/portal.js'
import { staffEn, staffFa } from '../src/i18n/staff.js'
import { reasonName, type StaffCtx } from '../src/pages/staff/parts.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-sit4-'))
const LANGS: CoreLang[] = ['fa', 'en']
const dict = (lang: CoreLang) => (lang === 'fa' ? staffFa : staffEn)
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
  const config = testConfig('sample')
  for (const lang of LANGS) {
    for (const s of portalStaffStates(config, lang))
      pages.set(`${lang}/${s.id}`, s.render(renderer))
    for (const s of portalStates()) pages.set(`${lang}/${s.id}`, s.render(renderer, lang))
    for (const s of galleryStates(config)) pages.set(`${lang}/${s.id}`, s.render(renderer, lang))
  }
})

const page = (lang: CoreLang, id: string) => {
  const html = pages.get(`${lang}/${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  return html
}
const body = (html: string) =>
  html.slice(html.indexOf('<body')).replace(/<template\b[\s\S]*?<\/template>/g, '')
const text = (html: string) =>
  body(html)
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, ' ')
/** The free row of a day list (the one with "Free"). */
const freeRow = (html: string) =>
  [...body(html).matchAll(/<li class="v v--free"[^>]*>([\s\S]*?)<\/li>/g)]
    .map((m) => m[1] ?? '')
    .find((r) => r.includes('/staff/closures/')) ?? ''

describe('bug cr-8-T29-regression-2 (BA-60, R68): a doctor’s own list books and closes that doctor', () => {
  it('"Enter a phone booking" on the optometrist’s list has the doctor segment', () => {
    for (const lang of LANGS) {
      const row = freeRow(page(lang, 'portal-staff-visits-optometrist'))
      expect(row).toContain(
        `href="${portalPaths.staff.newBooking(lang, '2026-12-12', '16:40', 3)}"`,
      )
    }
  })
  it('"Close this time" on that list posts doctor=3', () => {
    for (const lang of LANGS) {
      const row = freeRow(page(lang, 'portal-staff-visits-optometrist'))
      expect(row).toContain('name="doctor" value="3"')
      expect(row).toContain(dict(lang).day.closeTime)
    }
  })
  it('the all-doctors list keeps the doctor-1 address and posts an empty doctor', () => {
    for (const lang of LANGS) {
      const row = freeRow(page(lang, 'portal-staff-visits'))
      expect(row).toContain(`href="${portalPaths.staff.newBooking(lang, '2026-12-12', '17:00')}"`)
      expect(row).toContain('name="doctor" value=""')
    }
  })
  it('Dr Ferdousi’s own list (doctor 1) names doctor 1 in both', () => {
    for (const lang of LANGS) {
      const row = freeRow(page(lang, 'portal-staff-visits-doctor'))
      expect(row).toContain(
        `href="${portalPaths.staff.newBooking(lang, '2026-12-12', '17:00', 1)}"`,
      )
      expect(row).toContain('name="doctor" value="1"')
    }
  })
})

describe('bug cr-8-T29-regression-3 (BA-61, R69, R91, R94): the routine and post-operation reasons', () => {
  const ctx = { areas: [{ id: 'strabismus', name: 'Strabismus' }] } as unknown as StaffCtx
  it('reasonName names routine and post-op, not "Something else"', () => {
    for (const lang of LANGS) {
      const t = dict(lang)
      expect(reasonName(ctx, t, 'routine')).toBe(t.row.routine)
      expect(reasonName(ctx, t, 'post-op')).toBe(t.row.postOp)
      expect(reasonName(ctx, t, 'strabismus')).toBe('Strabismus')
      expect(reasonName(ctx, t, 'other')).toBe(t.row.other)
      expect(t.row.routine).not.toBe(t.row.other)
    }
  })
  it('the optometrist’s day list shows both names', () => {
    for (const lang of LANGS) {
      const t = dict(lang)
      const words = text(page(lang, 'portal-staff-visits-optometrist'))
      expect(words).toContain(t.row.routine)
      expect(words).toContain(t.row.postOp)
      expect(words).not.toContain(t.row.other)
    }
  })
})

describe('bug cr-8-sit4-accessibility-1 (DS-59, R58): the error page keeps the portal chrome', () => {
  for (const status of [403, 404] as const)
    it(`a ${String(status)} while acting: the tag with "Stop", sections, "Sign out"`, () => {
      for (const lang of LANGS) {
        const t = portalDict(lang)
        const html = body(page(lang, `portal-error-acting-${String(status)}`))
        const banner = html.indexOf('data-acting=""')
        expect(banner).toBeGreaterThan(-1)
        // (cr-11-T37, DS-121) The tag stands under the bar, above everything else; in the page's
        // header, so in a landmark (bug cr-11-sit1-accessibility-4).
        expect(banner).toBeGreaterThan(html.indexOf('class="ptop on-dark"'))
        expect(banner).toBeLessThan(html.indexOf('</header>'))
        expect(banner).toBeLessThan(html.indexOf('<nav'))
        expect(html).toContain(`>${t.acting.stop}<`)
        expect(html).toContain(`aria-label="${t.navStaff}"`)
        expect(html).toContain(`</svg>${t.signOut}</button>`)
        expect(html).toContain(`href="${portalPaths.staff.today(lang)}"`)
        // Not the public site: no "Book a visit" button, no public footer.
        expect(html).not.toContain('class="foot')
        expect(page(lang, `portal-error-acting-${String(status)}`)).toContain(
          `<html lang="${lang}"`,
        )
        const words = text(page(lang, `portal-error-acting-${String(status)}`))
        expect(words).toContain(
          status === 403 ? t.refused.heading : publicDict(lang).forms.errorPage.notFound,
        )
        // One h1, and main is the skip link's target.
        expect([...html.matchAll(/<h1\b/g)]).toHaveLength(1)
        expect(html).toContain('id="main"')
      }
    })
  it('without chrome the public error page stays (language strip, footer)', () => {
    for (const lang of LANGS) {
      const html = body(page(lang, 'not-found'))
      expect(html).not.toContain('data-acting')
      expect(html).toContain('class="foot')
    }
  })
})

describe('bug cr-8-sit4-accessibility-2 (design-spec "Accessibility", WCAG 3.3.1)', () => {
  it('the phone booking’s "taken" message is the focus target', () => {
    for (const lang of LANGS) {
      const html = body(page(lang, 'portal-staff-booking-taken'))
      const at = html.indexOf(dict(lang).bookingForm.taken)
      expect(at).toBeGreaterThan(-1)
      const open = html.lastIndexOf('<div class="notice notice--danger"', at)
      const tag = html.slice(open, html.indexOf('>', open) + 1)
      expect(tag).toContain('role="alert"')
      expect(tag).toContain('tabindex="-1"')
      expect(tag).toContain('data-focus="summary"')
    }
  })
})
