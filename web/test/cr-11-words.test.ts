// (cr-11-T157; contract Q21, 1.27.6; R98) Every notice of the contract and every action the server
// writes to the history has words in Persian and English; a calendar line reads with its days,
// hours and calendar; the staff homes with the date and the number in the office, and without.
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CoreLang } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { admin2Dict } from '../src/i18n/admin-2.js'
import { portalDict } from '../src/i18n/portal.js'
import { THEATRE } from '../src/images/manifest.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'web-words-'))
const LANGS: CoreLang[] = ['fa', 'en']
const source = (path: string) => readFileSync(join(PRODUCT_ROOT, path), 'utf8')
/** The words of a union of string literals, read from its source without its comments. */
const union = (path: string, name: string): string[] => {
  const text = source(path)
    .replace(/\/\/.*$/gm, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
  const body = new RegExp(`export type ${name} =((?:\\s*\\|?\\s*'[a-z_]+')+)`).exec(text)?.[1] ?? ''
  return [...body.matchAll(/'([a-z_]+)'/g)].map((m) => m[1] ?? '')
}

describe('cr-11-T157: no word of the contract or the server is left without words', () => {
  it('every notice (PortalNotice, Cr11Notice, Cr11Notice2) has a sentence in both languages', () => {
    const lists = [
      union('shared/src/portal-types.ts', 'PortalNotice'),
      union('shared/src/cr11-types.ts', 'Cr11Notice'),
      union('shared/src/cr11-types.ts', 'Cr11Notice2'),
    ]
    // A list that came out empty or short would let everything pass.
    expect(lists.map((l) => l.length >= 5)).toEqual([true, true, true])
    expect(lists[0]?.length).toBeGreaterThan(25)
    for (const lang of LANGS) {
      const words: Partial<Record<string, string>> = portalDict(lang).notices
      expect(lists.flat().filter((n) => (words[n] ?? '') === '')).toEqual([])
    }
  })
  it('every action of the server’s audit has words in both languages', () => {
    const actions = union('backend/worker/src/audit.ts', 'AuditAction')
    expect(actions.length).toBeGreaterThan(50)
    expect(actions).toContain('patient_delete')
    for (const lang of LANGS) {
      const words = admin2Dict(lang).audit.actions
      expect(actions.filter((a) => (words[a] ?? '') === '')).toEqual([])
    }
  })
})

const pages = new Map<string, string>()
const main = (lang: CoreLang, id: string) => {
  const html = pages.get(`${lang}/${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  return (/<main[\s\S]*<\/main>/.exec(html)?.[0] ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
}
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
      if (/^(admin-audit|admin-home|assistant-home)/.test(s.id))
        pages.set(`${lang}/${s.id}`, s.render(renderer))
}, 300_000)

describe('cr-11-T157, Q21: a calendar line in words', () => {
  it('days, hours and whose calendar, in both languages; no token and no code is left', () => {
    const name = (lang: CoreLang) => testConfig('sample').doctor.name[lang]
    const en = main('en', 'admin-audit-calendar')
    expect(en).toContain('Day or hours closed (Saturday 19 December 2026, the whole office)')
    expect(en).toContain(
      `(Monday 21 December 2026 to Wednesday 23 December 2026, 17:00 to 18:00, ${name('en')})`,
    )
    expect(en).toContain(
      `(Sunday 20 December 2026, 09:00 to 12:00, ${name('en')}, Sample Optometrist)`,
    )
    // a doctor the page does not name stays a number
    expect(en).toContain('Opened day removed (Sunday 20 December 2026, 09:00 to 12:00, doctor 4)')
    expect(en).toContain(
      'Working hours (Sample Optometrist, Saturday 16:00 to 17:00, Tuesday 16:30 to 19:00, each visit 15 minutes)',
    )
    // (1.27.8) a moved visit: old then new, without the names of the fields
    expect(en).toContain(
      `Booking moved (before: Saturday 19 December 2026, 16:30 to 16:45, ${name('en')}; now: Monday 21 December 2026, 17:00 to 17:20, Sample Optometrist)`,
    )
    expect(en).toContain('Booking moved (doctor)')
    const fa = main('fa', 'admin-audit-calendar')
    expect(fa).toContain(
      `(قبلاً: شنبه ۲۸ آذر ۱۴۰۵، ۱۶:۳۰ تا ۱۶:۴۵، ${name('fa')}؛ اکنون: دوشنبه ۳۰ آذر ۱۴۰۵، ۱۷:۰۰ تا ۱۷:۲۰، بینایی‌سنج نمونه)`,
    )
    expect(fa).toContain('همهٔ مطب')
    expect(fa).toContain(name('fa'))
    expect(fa).toContain('شنبه ۱۶:۰۰ تا ۱۷:۰۰، سه‌شنبه ۱۶:۳۰ تا ۱۹:۰۰، هر نوبت ۱۵ دقیقه')
    for (const html of [en, fa]) expect(html).not.toMatch(/=|slot_minutes|opening_|suggest_/)
  })
})

describe('cr-11-T157, R98: the date and the number in the office on the staff homes', () => {
  it('both beside the heading and on the card when they are sent', () => {
    expect(main('en', 'admin-home-today')).toContain('Home Saturday 12 December 2026')
    expect(main('en', 'admin-home-today')).toContain('8 booked, 2 in the office')
    expect(main('fa', 'admin-home-today')).toContain('خانه شنبه ۲۱ آذر ۱۴۰۵')
    expect(main('fa', 'admin-home-today')).toContain('۸ نوبت، ۲ نفر در مطب')
    expect(main('en', 'assistant-home-today')).toContain('8 booked, 0 in the office')
  })
  it('without them the page is as it was', () => {
    for (const id of ['admin-home', 'assistant-home']) {
      expect(main('en', id)).toContain('8 booked')
      expect(main('en', id)).not.toContain('in the office')
      expect(main('fa', id)).not.toContain('در مطب')
      expect(main('en', id)).not.toContain('2026')
    }
  })
})
