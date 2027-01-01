// (bugs cr-11-sit4-functional-2-03, -accessibility-2-7; DS-196, BA-150, BA-164) The time step for two
// people in the markup: the whole period in each select, the last bookable date, and a refusal tied
// to the selects at fault. In a browser: e2e/cr-11-sit4-functional-2-03.spec.ts.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CoreLang } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStates } from '../src/fixtures/portal.js'
import { fixtureWeeks } from '../src/fixtures/weeks.js'
import { dayLabel, dayStart, slotLabel } from '../src/format-time.js'
import { dict } from '../src/i18n/index.js'
import { patientDict } from '../src/i18n/patient.js'
import { THEATRE } from '../src/images/manifest.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-c13-times-'))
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
    for (const s of portalStates())
      if (s.id.startsWith('portal-patient-book-time-two'))
        pages.set(`${lang}/${s.id.slice('portal-patient-'.length)}`, s.render(renderer, lang))
}, 300_000)

const page = (lang: CoreLang, id: string): string => {
  const html = pages.get(`${lang}/${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  return html.slice(html.indexOf('<main'), html.indexOf('</main>'))
}
const selects = (html: string) =>
  [...html.matchAll(/<select[^>]*name="slot"[^>]*>([\s\S]*?)<\/select>/g)].map((m) => ({
    tag: m[0].slice(0, m[0].indexOf('>')),
    options: [...(m[1] ?? '').matchAll(/<option([^>]*)>([^<]*)<\/option>/g)].map((o) => ({
      disabled: (o[1] ?? '').includes('disabled'),
      selected: (o[1] ?? '').includes('selected'),
      text: o[2] ?? '',
    })),
  }))

describe('DS-196: the time step for two people', () => {
  const days = fixtureWeeks(testConfig('sample'), { days: 14, closed: [2], full: [4] }).flatMap(
    (w) => w.days,
  )

  it('BA-150: each select holds the whole period in its order; a full or closed day says so and is disabled', () => {
    expect(days.map((d) => d.state)).toEqual(expect.arrayContaining(['closed', 'none_free']))
    for (const lang of LANGS) {
      const t = dict(lang).forms.booking
      const expected = days.flatMap((d) => {
        const free = d.slots.filter((s) => s.state === 'free')
        const word = d.state === 'closed' ? t.closed : (t.noneOpen ?? t.noneFree)
        return free.length === 0
          ? [{ disabled: true, text: `${dayLabel(dayStart(d), lang)}: ${word}` }]
          : free.map((s) => ({ disabled: false, text: slotLabel(s.startsAt, lang) }))
      })
      const all = selects(page(lang, 'book-time-two'))
      expect(all).toHaveLength(2)
      for (const { options } of all) {
        expect(options[0]?.selected).toBe(true)
        expect(options.slice(1)).toEqual(expected.map((o) => ({ ...o, selected: false })))
      }
    }
  })

  it('BA-150: the pair is first, and the last bookable date stands under the last select, as in the week list', () => {
    for (const lang of LANGS) {
      const m = page(lang, 'book-time-two')
      const last = days.at(-1)
      if (last === undefined) throw new Error('no days')
      const end = dict(lang).forms.booking.far.endCall(dayLabel(dayStart(last), lang))
      expect(m.split(end)).toHaveLength(2)
      expect(m.indexOf(end)).toBeGreaterThan(m.lastIndexOf('</select>'))
      expect(m.indexOf('class="pnext')).toBeGreaterThan(-1)
      expect(m.indexOf('class="pnext')).toBeLessThan(m.indexOf('<select'))
      expect(m).not.toContain('aria-invalid')
    }
  })

  it('WCAG 3.3.1: a refusal marks each select at fault, ties it to the one message and leads to the first', () => {
    for (const lang of LANGS)
      for (const [id, code, bad] of [
        ['book-time-two-empty', 'required', [1]],
        ['book-time-two-same', 'invalid', [0, 1]],
      ] as const) {
        const m = page(lang, id)
        const words = patientDict(lang).errors.slot?.[code] ?? 'x'
        selects(m).forEach((s, i) => {
          const at = (bad as readonly number[]).includes(i)
          expect(s.tag.includes('aria-invalid="true"')).toBe(at)
          expect(s.tag.includes('aria-describedby="bk-slot-e"')).toBe(at)
        })
        expect(m.split('id="bk-slot-e"')).toHaveLength(2)
        expect(m).toContain(`<a href="#${bad[0] === 0 ? 'bk-slot' : 'bk-slot-1'}">${words}</a>`)
      }
  })

  it('BA-164: the browser is asked not to fill the selects again after Back', () => {
    for (const lang of LANGS)
      expect(page(lang, 'book-time-two')).toMatch(
        /<form(?=[^>]*autoComplete="off")[^>]*>(?:(?!<\/form>)[\s\S])*<select/i,
      )
  })
})
