// (cr-11-T171; R103, BA-104, DS-111, DS-194; contract 1.27.13, Q11 f to h) What the erase page and the
// locked record say is exactly what happens: check-ups, visits and payments, logins, the figures,
// and nothing about what the server does not send. With the filter's kind of cr-11-sit6-functional-2-01.
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { AdminEraseVM, AdminSealedRecordVM, CoreLang } from '@clinic/shared/core'
import { PORTAL_NAMES, PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { eraseDict } from '../src/i18n/admin-erase.js'
import { THEATRE } from '../src/images/manifest.js'
import type { WebRenderer } from '../src/renderer-core.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const LANGS: CoreLang[] = ['fa', 'en']
const root = mkdtempSync(join(tmpdir(), 'web-fd3-t171-'))
let renderer: WebRenderer

beforeAll(async () => {
  const outDir = join(root, 'out')
  const config = join(root, 'config')
  mkdirSync(config)
  await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath: writeConfig(config, 'sample'),
    outDir,
    states: false,
    contentDir: fixtureContent(join(root, 'content')),
    images: () => [THEATRE],
  })
  renderer = createRenderer(outDir)
}, 300_000)
afterAll(() => {
  rmSync(root, { recursive: true, force: true })
})

type Change = {
  erase?: (vm: AdminEraseVM) => AdminEraseVM
  record?: (vm: AdminSealedRecordVM) => AdminSealedRecordVM
}
/** The <main> of a gallery state, with other values where a test asks for them. */
function main(lang: CoreLang, id: string, change: Change = {}): string {
  const state = portalStaffStates(testConfig('sample'), lang).find((s) => s.id === id)
  if (state === undefined) throw new Error(`no state ${id}`)
  const html = state.render({
    ...renderer,
    admin: {
      ...renderer.admin,
      erase: (vm: AdminEraseVM) => renderer.admin.erase(change.erase?.(vm) ?? vm),
      sealedRecord: (vm: AdminSealedRecordVM) =>
        renderer.admin.sealedRecord(change.record?.(vm) ?? vm),
    },
  })
  return /<main[\s\S]*<\/main>/.exec(html)?.[0] ?? ''
}
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ')
    .replace(/ ([).،,:;؛])/g, '$1')
    .replace(/\( /g, '(')
    .trim()
const section = (html: string, id: string) =>
  new RegExp(`<section[^>]*aria-labelledby="${id}"[\\s\\S]*?</section>`).exec(html)?.[0] ?? ''
const items = (html: string) =>
  [...html.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => text(m[1] ?? ''))

describe('cr-11-sit6-functional-01: check-ups and next steps are named where they go', () => {
  it('locked: one line, in the design’s order, after the identity line with the agreement’s date', () => {
    expect(items(section(main('fa', 'admin-erase'), 'er-k')).slice(0, 2)).toEqual([
      'نام، نام پدر، تاریخ تولد، جنسیت، شمارهٔ پرونده، تاریخ موافقت بیمار',
      '۳ ویزیت گذشته، ۲ یادداشت، ۴ پیام، مسیر جراحی، ۲ معاینهٔ پس از عمل یا قدم بعدی، ۲ پرداخت',
    ])
    expect(items(section(main('en', 'admin-erase'), 'er-k')).slice(0, 2)).toEqual([
      'Name, father’s name, date of birth, sex, patient number, date of the patient’s agreement',
      '3 past visits, 2 notes, 4 messages, the surgical pathway, 2 check-ups or next steps, 2 payments',
    ])
  })
  it('a check-up alone: the record is locked, one is "1 check-up or next step"', () => {
    const m = main('en', 'admin-erase-checkup')
    expect(items(section(m, 'er-k'))[1]).toBe('1 check-up or next step')
    expect(text(m)).toContain('This record has 1 check-up or next step.')
  })
  it('a server that does not send the count: no line and no "0", locked or not', () => {
    for (const lang of LANGS)
      for (const id of ['admin-erase', 'admin-erase-medical']) {
        const m = main(lang, id, {
          erase: ({ stays: { followUps, ...stays }, ...vm }) => {
            expect(followUps).toBe(2)
            return { ...vm, stays }
          },
        })
        const lists =
          text(section(m, 'er-g')) + text(section(m, id === 'admin-erase' ? 'er-k' : 'er-s'))
        expect(lists.replace(eraseDict(lang).figures, '')).not.toMatch(
          /check-up|معاینه|undefined|NaN|(^|[ (])[0۰] /,
        )
      }
  })
})

describe('cr-11-sit6-functional-04: visits and payments stay as rows that name nobody', () => {
  it('nothing is locked: "Stays" begins with them, and the figures’ line follows "always stays"', () => {
    for (const lang of LANGS) {
      const w = eraseDict(lang)
      const stays = section(main(lang, 'admin-erase-medical'), 'er-s')
      expect(items(stays)[0]).toBe(
        lang === 'fa'
          ? '۳ ویزیت گذشته و ۲ پرداخت در فهرست روز و در جمع‌ها می‌ماند، بدون نام، راه تماس و یادداشت.'
          : '3 past visits and 2 payments stay in the day’s list and the totals, without a name, contact or note.',
      )
      expect(text(stays).indexOf(w.figures)).toBeGreaterThan(text(stays).indexOf(w.always))
      expect(text(stays)).toContain(w.figures)
      expect(text(main(lang, 'admin-erase'))).not.toContain(w.figures)
    }
  })
  it('one visit the patient did not come to: "stays", under its heading, and no word about the figures', () => {
    const stays = section(main('en', 'admin-erase-rows'), 'er-s')
    expect(stays).toContain('<h2 id="er-s">Stays</h2>')
    expect(items(stays)).toEqual([
      '1 past visit stays in the day’s list and the totals, without a name, contact or note.',
    ])
    expect(text(stays)).not.toContain(eraseDict('en').figures)
  })
  it('no page says that the whole record is deleted', () => {
    for (const id of ['admin-erase-all', 'admin-erase-medical', 'admin-erase-rows']) {
      expect(text(main('fa', id))).not.toContain('همهٔ این پرونده پاک می‌شود')
      expect(text(main('en', id))).not.toMatch(/the whole of this record/i)
    }
    // nothing to say above the lists: no empty paragraph
    expect(main('en', 'admin-erase-all')).not.toMatch(/<p[^>]*>\s*<\/p>/)
  })
})

describe('cr-11-sit6-functional-03, contract Q11 (f): exact about a login that stays', () => {
  it('it loses this record; nothing is said of its sessions; a deleted login’s sessions go', () => {
    expect(items(section(main('en', 'admin-erase'), 'er-g'))).toContain(
      'The link of sign-in 2000011 to this record',
    )
    expect(text(main('en', 'admin-erase'))).not.toMatch(/session/)
    expect(text(main('fa', 'admin-erase'))).not.toMatch(/نشست/)
    expect(text(section(main('en', 'admin-erase-all'), 'er-g'))).toContain('and its sessions')
  })
  it('its own record: it signs in with its number, before what it still opens; else no such line', () => {
    const son = `${PORTAL_NAMES.son.first} ${PORTAL_NAMES.son.last}`
    for (const lang of LANGS) {
      const w = eraseDict(lang)
      const own = items(section(main(lang, 'admin-erase'), 'er-k'))
      expect(own.at(-2)).toContain(w.ownLogin)
      expect(own.at(-1)).toContain(son)
      for (const own of [false, undefined] as boolean[]) {
        const other = main(lang, 'admin-erase', {
          erase: (vm) => ({
            ...vm,
            goes: {
              ...vm.goes,
              logins: vm.goes.logins.map((l) => ({ ...l, own })),
            },
          }),
        })
        expect(text(other)).not.toContain(w.ownLogin)
        expect(items(section(other, 'er-k')).at(-1)).toContain(son)
      }
    }
  })
})

describe('DS-111 (a), (e), (f)', () => {
  it('earlier requests and comments are always the last line of what goes', () => {
    for (const lang of LANGS)
      for (const id of [
        'admin-erase',
        'admin-erase-all',
        'admin-erase-medical',
        'admin-erase-rows',
      ])
        expect(items(section(main(lang, id), 'er-g')).at(-1), id).toBe(eraseDict(lang).texts)
  })
  it('each red button is described by "This cannot be undone"', () => {
    for (const lang of LANGS)
      for (const id of ['admin-erase', 'admin-sealed-record-refused']) {
        const m = main(lang, id)
        const by = /<button class="btn btn--danger"[^>]*aria-describedby="([^"]+)"/.exec(m)?.[1]
        expect(by, id).toBeDefined()
        expect(
          text(new RegExp(`<p[^>]*id="${by ?? ''}"[^>]*>[\\s\\S]*?</p>`).exec(m)?.[0] ?? ''),
        ).toMatch(lang === 'fa' ? /^این کار برگشت ندارد\./ : /^This cannot be undone\./)
      }
  })
})

describe('DS-194: the locked record', () => {
  it('check-ups and next steps stand in the pathway section: date with year, which, the doctor’s words', () => {
    for (const lang of LANGS) {
      const path = section(main(lang, 'admin-sealed-record'), 'se-p')
      const after = path.slice(path.indexOf('<h3>'))
      expect(text(/<h3>.*?<\/h3>/.exec(after)?.[0] ?? '')).toBe(
        lang === 'fa' ? 'معاینه‌ها و قدم بعدی' : 'Check-ups and next steps',
      )
      const rows = after.match(/<li class="entry">[\s\S]*?<\/li>/g) ?? []
      expect(rows).toHaveLength(2)
      expect(text(rows[0] ?? '')).toBe(
        lang === 'fa'
          ? 'چهارشنبه ۱۸ آذر ۱۴۰۵ پس از عمل'
          : 'Wednesday 9 December 2026 After the operation',
      )
      expect(text(rows[1] ?? '')).toMatch(
        lang === 'fa' ? /اسفند ۱۴۰۵ به درخواست پزشک/ : /15 March 2027 Asked for by the doctor/,
      )
      expect(rows[1]).toMatch(/<bdi dir="auto">[^<]+<\/bdi>/)
      expect(after).not.toMatch(/<(a|button|form)\b/)
    }
  })
  it('without any, or from a server that does not send them, the heading is absent', () => {
    for (const followUps of [[], undefined])
      expect(
        main('en', 'admin-sealed-record', {
          record: (vm) => ({ ...vm, followUps }) as AdminSealedRecordVM,
        }),
      ).not.toContain('<h3>')
  })
  it('every date on the page has its year, the visits’ too', () => {
    const months = {
      fa: /[۰-۹] (فروردین|اردیبهشت|خرداد|تیر|مرداد|شهریور|مهر|آبان|آذر|دی|بهمن|اسفند)(?! [۰-۹]{4})/,
      en: /\d (January|February|March|April|May|June|July|August|September|October|November|December)(?! \d{4})/,
    }
    for (const lang of LANGS)
      for (const id of ['admin-sealed-record', 'admin-sealed'])
        expect(months[lang].exec(text(main(lang, id)))?.[0], `${lang} ${id}`).toBeUndefined()
    // the pattern finds one without (the erase page's upcoming visit)
    for (const lang of LANGS) expect(text(main(lang, 'admin-erase'))).toMatch(months[lang])
  })
  it('"Delete the medical part" says that visits and payments stay', () => {
    expect(text(main('en', 'admin-sealed-record-refused'))).toContain(
      'The visits and payments stay in the day’s list and the totals, without a name or note.',
    )
  })
})

describe('cr-11-sit6-functional-2-01 (BA-74, R83): the filter of the requests', () => {
  it('"Delete a patient’s information" is a kind of its own, value erase, and stays chosen', () => {
    const name = { fa: 'پاک کردن اطلاعات بیمار', en: 'Delete a patient’s information' }
    for (const lang of LANGS) {
      const kinds = (id: string) =>
        /<select[^>]*name="kind"[\s\S]*?<\/select>/.exec(main(lang, id))?.[0] ?? ''
      expect(kinds('admin-requests')).toContain(`<option value="erase">${name[lang]}</option>`)
      expect(kinds('admin-requests')).toMatch(/<option value="delete">/)
      expect(kinds('admin-requests-filter-erase')).toMatch(/<option value="erase" selected="">/)
    }
  })
})
