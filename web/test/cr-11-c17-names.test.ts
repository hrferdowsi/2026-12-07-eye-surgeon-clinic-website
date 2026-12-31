// (cr-11-T176; bug cr-11-sit10-functional-3; Q25, R2b, BA-167, DS-202) The gallery's admin, check and
// ticket pages, drawn again with one person in every place a person stands: with an English spelling,
// with half of one, and without. And (cr-11-T177) marketing's words on two admin pages.
import type { CoreLang } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { galleryStates } from '../src/fixtures/states.js'
import { admin2Dict } from '../src/i18n/admin-2.js'
import { eraseDict } from '../src/i18n/admin-erase.js'
import { THEATRE } from '../src/images/manifest.js'
import { createRenderer } from '../src/renderer.js'
import type { WebRenderer } from '../src/renderer-core.js'
import { fixtureContent } from './support/content-fixture.js'

const TYPED = 'آرمان تستی'
const ENGLISH = 'Arman Testi'
const BESIDE = `<bdi lang="fa" dir="rtl">${TYPED}</bdi>`
const SPELLINGS = {
  whole: { firstEn: 'Arman', lastEn: 'Testi' },
  half: { firstEn: 'Arman', lastEn: '' },
  none: { firstEn: '', lastEn: '' },
}
type Spelling = keyof typeof SPELLINGS

/** The same view model with every person in it replaced, as the server sends them (Q25). */
function people(value: unknown, lang: string, spelling: Spelling): unknown {
  if (Array.isArray(value)) return value.map((v) => people(v, lang, spelling))
  if (typeof value !== 'object' || value === null) return value
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(value)) out[k] = people(v, lang, spelling)
  const en = SPELLINGS[spelling]
  if (typeof out.first === 'string' && typeof out.last === 'string')
    Object.assign(out, { first: 'آرمان', last: 'تستی' }, en)
  if (out.role === 'patient' && 'nameFa' in out)
    Object.assign(out, {
      nameFa: { first: 'آرمان', last: 'تستی' },
      nameEn: { first: en.firstEn, last: en.lastEn },
    })
  if (out.role === 'patient' && typeof out.name === 'string') {
    const shown = lang === 'en' && spelling === 'whole'
    Object.assign(out, { name: shown ? ENGLISH : TYPED, typed: shown ? TYPED : '' })
  }
  return out
}
const withPeople = (part: object, lang: string, spelling: Spelling): object =>
  new Proxy(part, {
    get(target, key) {
      const value: unknown = Reflect.get(target, key)
      if (typeof value === 'function')
        return (vm: unknown, ...rest: unknown[]) =>
          (value as (...x: unknown[]) => unknown).call(target, people(vm, lang, spelling), ...rest)
      return typeof value === 'object' && value !== null ? withPeople(value, lang, spelling) : value
    },
  })

const config = testConfig('sample')
let renderer: WebRenderer

beforeAll(async () => {
  const tmp = () => mkdtempSync(join(tmpdir(), 'web-c17-names-'))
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
}, 300_000)

function page(lang: CoreLang | 'ar' | 'tg', id: string, spelling: Spelling): string {
  const r = withPeople(renderer, lang, spelling) as WebRenderer
  const open = galleryStates(config).find((s) => s.id === id)
  const html =
    open !== undefined
      ? open.render(r, lang)
      : portalStaffStates(config, lang as CoreLang)
          .find((s) => s.id === id)
          ?.render(r)
  if (html === undefined) throw new Error(`no state ${id}`)
  return /<main[\s\S]*<\/main>/.exec(html)?.[0] ?? ''
}
const count = (html: string, what: string) => html.split(what).length - 1

/** The admin chooses or confirms one person there: both names. */
const BOTH = [
  'admin-act-found',
  'admin-profile',
  'admin-merge-compare',
  'admin-erase',
  'admin-sealed-record',
]
/** Elsewhere the English name alone. */
const ALONE = [
  'admin-requests',
  'admin-requests-erase',
  'change-requests',
  'admin-users',
  'admin-sealed',
  'check-result',
  'check-confirm',
  'ticket-details',
]

describe('BA-167, DS-202: the name on an English page', () => {
  it('both names where the admin chooses or confirms a person, the typed one marked as Persian', () => {
    for (const id of BOTH) {
      const html = page('en', id, 'whole')
      expect(html, id).toContain(ENGLISH)
      expect(html, id).toContain(BESIDE)
      // never in a heading or a link
      for (const m of html.matchAll(/<(h1|h2|h3|a|summary)\b[^>]*>([\s\S]*?)<\/\1>/g))
        expect(m[2], `${id} ${m[1] ?? ''}`).not.toContain('آرمان')
    }
  })
  it('the typed name is the first item of the soft line', () => {
    const first = (html: string) => /<(?:small|p class="small soft")>(?=<bdi lang="fa")/.test(html)
    for (const id of BOTH) expect(first(page('en', id, 'whole')), id).toBe(true)
  })
  it('the English spelling alone on the other pages, the printed slip included', () => {
    for (const id of ALONE) {
      const html = page('en', id, 'whole')
      expect(html, id).toContain(ENGLISH)
      // A request to change a name holds the name as it was typed: a detail, not whose request it is.
      if (id !== 'change-requests') expect(html, id).not.toContain('آرمان')
    }
  })
  it('without a whole spelling the name as typed, once, and never one part of each', () => {
    for (const spelling of ['none', 'half'] as const)
      for (const id of [...BOTH, ...ALONE]) {
        const html = page('en', id, spelling)
        expect(html, id).toContain(TYPED)
        expect(html, id).not.toContain(BESIDE)
        // the merge table shows each detail as it is stored
        if (id !== 'admin-merge-compare') expect(html, id).not.toContain('Arman')
      }
  })
  it('a page in another language shows the name as typed and nothing beside it', () => {
    for (const id of BOTH.concat(ALONE)) {
      const html = page('fa', id, 'whole')
      expect(html, id).not.toContain(BESIDE)
      if (id !== 'admin-profile' && id !== 'admin-merge-compare') {
        expect(html, id).toContain(TYPED)
        expect(html, id).not.toContain(ENGLISH)
      }
    }
    for (const lang of ['ar', 'tg'] as const)
      for (const id of ['check-result', 'ticket-details']) {
        expect(page(lang, id, 'whole'), `${lang} ${id}`).toContain(TYPED)
        expect(page(lang, id, 'whole'), `${lang} ${id}`).not.toContain(ENGLISH)
      }
  })
  it('the merge page names each record once on each side, also when nothing differs', () => {
    expect(count(page('en', 'admin-merge-compare', 'whole'), BESIDE)).toBe(2)
    expect(count(page('en', 'admin-merge-compare', 'none'), `<bdi>${TYPED}</bdi>`)).toBe(2)
  })
  it('no page of these joins the two parts itself', () => {
    const pages = join(import.meta.dirname, '../src/pages')
    const files = [
      ...readdirSync(join(pages, 'admin')).map((f) => join(pages, 'admin', f)),
      join(pages, 'check.tsx'),
      join(pages, 'ticket.tsx'),
    ]
    const joins = /\.first\}\s*\$?\{[^}]*\.last\}/
    expect(joins.test('`${p.first} ${p.last}`') && joins.test('{p.first} {p.last}')).toBe(true)
    for (const f of files) expect(joins.test(readFileSync(f, 'utf8')), f).toBe(false)
  })
})

describe('cr-11-T177: marketing’s words of 2027-01-01', () => {
  it('how many requests "Show" found, and a full list', () => {
    const { shown: fa } = admin2Dict('fa').requests
    const { shown: en } = admin2Dict('en').requests
    expect([fa('۱', 1, false), fa('۳', 3, false), fa('۵۰', 50, true)]).toEqual([
      '۱ درخواست',
      '۳ درخواست',
      '۵۰ درخواست تازه‌تر',
    ])
    expect([en('1', 1, false), en('3', 3, false), en('50', 50, true)]).toEqual([
      '1 request',
      '3 requests',
      'The 50 newest requests',
    ])
  })
  it('the open requests a deletion closes', () => {
    const { requests: fa } = eraseDict('fa')
    const { requests: en } = eraseDict('en')
    expect([fa('۱', false), fa('۲', true)]).toEqual([
      '۱ درخواست باز: بسته می‌شود و متن آن پاک می‌شود',
      '۲ درخواست باز: بسته می‌شوند و متن آن‌ها پاک می‌شود',
    ])
    expect([en('1', false), en('2', true)]).toEqual([
      '1 open request: closed, and its words deleted',
      '2 open requests: closed, and their words deleted',
    ])
  })
})
