// (cr-11-T145; R68a, BA-157, DS-170) A doctor's weekly hours: every stored value shows again, each
// day has its own two times, each refusal stands beside its own day with everything sent kept, and
// the doctors' table leads there. From the gallery states, in Persian and English.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { brotliCompressSync } from 'node:zlib'
import { hoursForm, paths, portalPaths, type CoreLang } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { hoursDict } from '../src/i18n/hours.js'
import { staffEn, staffFa } from '../src/i18n/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-hours-'))
const LANGS: CoreLang[] = ['fa', 'en']
const DAYS = ['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri'] as const
const dict = (lang: CoreLang) => (lang === 'fa' ? staffFa : staffEn)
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
  for (const lang of LANGS)
    for (const s of portalStaffStates(testConfig('sample'), lang))
      if (/^(hours|doctors)/.test(s.id)) pages.set(`${lang}/${s.id}`, s.render(renderer))
}, 300_000)

const page = (lang: CoreLang, id: string) => {
  const html = pages.get(`${lang}/${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  return /<main[\s\S]*<\/main>/.exec(html)?.[0] ?? ''
}
const text = (html: string) => html.replace(/<[^>]+>/g, '')
/** What a browser sends when the form is saved as it stands. */
const sent = (html: string): Record<string, string> => {
  const out: Record<string, string> = {}
  for (const [tag = ''] of html.matchAll(/<input[^>]*>/g)) {
    const name = /name="([^"]+)"/.exec(tag)?.[1] ?? ''
    if (tag.includes('type="checkbox"')) {
      if (tag.includes('checked=""')) out[name] = 'on'
    } else out[name] = /value="([^"]*)"/.exec(tag)?.[1] ?? ''
  }
  for (const [, name = '', options = ''] of html.matchAll(
    /<select[^>]*name="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g,
  ))
    out[name] =
      /<option value="([^"]*)" selected=""/.exec(options)?.[1] ??
      /<option value="([^"]*)"/.exec(options)?.[1] ??
      ''
  return out
}
const selectOf = (html: string, name: string) =>
  new RegExp(`<select[^>]*name="${name}"[^>]*>`).exec(html)?.[0] ?? ''

describe('BA-157: the form and what it sends', () => {
  it('saved without a change, it sends exactly what is stored, also a time and a length outside the choices', () => {
    for (const lang of LANGS)
      for (const [id, hours, slotMinutes] of [
        [
          'hours',
          [
            { day: 'sun', opens: '10:00', closes: '13:00' },
            { day: 'tue', opens: '16:30', closes: '19:00' },
          ],
          20,
        ],
        ['hours-odd', [{ day: 'mon', opens: '16:10', closes: '18:46' }], 12],
      ] as const) {
        const body = sent(page(lang, id))
        expect(body.ticks).toBe('on')
        const got = hoursForm(body)
        expect(got).toMatchObject({ ok: true, data: { hours, slotMinutes } })
      }
  })
  it('a tick for each weekday, quarter hours from 06:00 to 22:00, each select named with its day', () => {
    for (const lang of LANGS) {
      const m = page(lang, 'hours-first')
      const h = hoursDict(lang)
      expect(m.match(/type="checkbox"/g)).toHaveLength(7)
      expect(m).not.toContain('checked=""')
      const options = /<select[^>]*name="sat_opens"[^>]*>([\s\S]*?)<\/select>/.exec(m)?.[1] ?? ''
      expect(options.match(/<option/g)).toHaveLength(66)
      for (const d of DAYS) {
        const name = dict(lang).weekdays[d]
        expect(m).toContain(
          `<label class="label small" for="h-${d}-o">${h.from}<span class="vh">${h.ofDay(name)}</span></label>`,
        )
        expect(m).toContain(
          `<label class="label small" for="h-${d}-c">${h.to}<span class="vh">${h.ofDay(name)}</span></label>`,
        )
      }
    }
  })
  it('the heading names the doctor for staff; the doctor’s own page goes back to the working days; booked visits stay', () => {
    for (const lang of LANGS) {
      const h = hoursDict(lang)
      const staff = page(lang, 'hours')
      expect(text(staff)).toContain(h.of(lang === 'fa' ? 'دکتر نمونه' : 'Dr Sample'))
      expect(staff.split(`href="${portalPaths.staff.doctors(lang)}"`)).toHaveLength(3)
      const own = page(lang, 'hours-own')
      expect(own).toContain(h.own)
      const days = `${lang === 'fa' ? '' : '/en'}${paths.staff.closures()}`
      expect(own.split(`href="${days}"`)).toHaveLength(3)
      for (const m of [staff, own])
        expect(m.indexOf(h.stay)).toBeLessThan(m.indexOf('type="submit"'))
    }
  })
})

describe('BA-157, DS-170: refused', () => {
  it('bug cr-11-sit2-accessibility-1: it posts with #done, where the next page’s notice takes the focus', () => {
    for (const lang of LANGS)
      expect(page(lang, 'hours')).toContain(`action="${portalPaths.staff.hours(lang, 2)}#done"`)
  })

  it('bug cr-11-sit3-functional-3, MK-93: the notice says whose hours were saved, and never guesses', () => {
    const said = (lang: CoreLang, id: string) =>
      /<p [^>]*id="done"[^>]*>[\s\S]*?<\/p>/.exec(page(lang, id))?.[0] ?? ''
    for (const id of ['doctors-saved', 'doctors-saved-one']) {
      expect(said('en', id)).toContain('>The weekly hours of Sample Optometrist are saved.<')
      expect(said('fa', id)).toContain('>ساعت کار هفتگی بینایی‌سنج نمونه ثبت شد.<')
    }
    expect(said('en', 'doctors-saved-many')).toContain('>The weekly hours are saved.<')
    expect(said('fa', 'doctors-saved-many')).toContain('>ساعت کار هفتگی ثبت شد.<')
  })

  it('no day: one message under the days, every tick described by it, focus on the first, the length kept', () => {
    for (const lang of LANGS) {
      const m = page(lang, 'hours-none')
      expect(m).toContain(hoursDict(lang).noDay)
      expect(m.match(/aria-invalid="true" aria-describedby="h-days-e"/g)).toHaveLength(7)
      expect(m.match(/data-focus="field"/g)).toHaveLength(1)
      expect(/<input[^>]*data-focus="field"[^>]*>/.exec(m)?.[0]).toContain('name="sat"')
      expect(sent(m).slot_minutes).toBe('30')
    }
  })
  it('two days wrong: each message beside its own day, focus on the first in the page’s order, everything sent kept', () => {
    for (const lang of LANGS) {
      const m = page(lang, 'hours-refused')
      const h = hoursDict(lang)
      const item = (d: string) =>
        (m.match(/<li class="hday">[\s\S]*?<\/li>/g) ?? []).find((x) =>
          x.includes(`id="h-${d}"`),
        ) ?? ''
      expect(item('sun')).toContain(h.order)
      expect(item('tue')).toContain(h.both)
      expect(selectOf(m, 'sun_closes')).toMatch(
        /aria-invalid="true" aria-describedby="h-sun-e" data-focus="field"/,
      )
      expect(selectOf(m, 'tue_closes')).toContain('aria-describedby="h-tue-e"')
      expect(selectOf(m, 'tue_opens')).not.toContain('aria-invalid')
      expect(m.match(/data-focus="field"/g)).toHaveLength(1)
      expect(sent(m)).toMatchObject({
        sun: 'on',
        sun_opens: '13:00',
        sun_closes: '10:00',
        tue: 'on',
        tue_opens: '16:30',
        tue_closes: '',
      })
    }
  })
  it('a length the server refuses stays chosen, with its message', () => {
    for (const lang of LANGS) {
      const m = page(lang, 'hours-length')
      expect(sent(m).slot_minutes).toBe('7')
      expect(m).toContain('id="h-len-e"')
      expect(selectOf(m, 'slot_minutes')).toContain('data-focus="field"')
    }
  })
})

describe('R68a, R20a: the doctors’ table', () => {
  it('days with different hours are a line each; a doctor opens their own hours only', () => {
    for (const lang of LANGS) {
      const m = page(lang, 'doctors')
      const list = /<ul class="hlist">[\s\S]*?<\/ul>/.exec(m)?.[0] ?? ''
      expect(list.match(/<li>/g)).toHaveLength(2)
      expect(text(m)).toContain(hoursDict(lang).fixed)
      const own = page(lang, 'doctors-own')
      expect(own).toContain(`href="${portalPaths.staff.hours(lang, 3)}"`)
      expect(own).not.toContain(`href="${portalPaths.staff.hours(lang, 2)}"`)
    }
  })
  it('standards 13h: the pages are within 28 kB with their styles, compressed', () => {
    for (const [id, html] of pages)
      expect(brotliCompressSync(html).length, id).toBeLessThanOrEqual(28_000)
  })
})
