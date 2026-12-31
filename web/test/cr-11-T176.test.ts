// cr-11-T176 (openapi Q25; R2b, BA-92, BA-167, DS-202; bug cr-11-sit10-functional-3): whom an English
// page names. Every gallery state of the patient, account and staff pages is drawn with one patient in
// every place a person stands: typed in Persian, with a whole English spelling.
import type { Lang, SuggestVM } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { Suggestions } from '../src/components/combo.js'
import { suggestStates } from '../src/fixtures/combo.js'
import { portalStates } from '../src/fixtures/portal.js'
import { portalStaffStates } from '../src/fixtures/staff.js'
import { THEATRE } from '../src/images/manifest.js'
import { profileNames } from '../src/pages/account/profile.js'
import { rowName } from '../src/pages/staff/parts.js'
import type { WebRenderer } from '../src/renderer-core.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

type CoreLang = 'fa' | 'en'
const A = { first: 'آرمان', last: 'تستی', firstEn: 'Arman', lastEn: 'Testi' }
const TYPED = 'آرمان تستی'
const ENGLISH = 'Arman Testi'
const BESIDE = new RegExp(`<bdi class="name-wrap[^"]*" lang="fa" dir="rtl">${TYPED}</bdi>`, 'g')

const config = testConfig('sample')
let renderer: WebRenderer

/** The view model with patient `who` wherever a person or a row with a person's name stands. */
function named(x: unknown, who: typeof A): unknown {
  if (Array.isArray(x)) return x.map((y) => named(y, who))
  if (typeof x !== 'object' || x === null) return x
  const o: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(x)) o[k] = named(v, who)
  // The last two: a form's own fields, on the page that asks about similar records.
  if (typeof o.first === 'string' && typeof o.last === 'string')
    Object.assign(o, who, { first_en: who.firstEn, last_en: who.lastEn })
  if ('nameEn' in o) o.nameEn = { first: who.firstEn, last: who.lastEn }
  if (typeof o.name === 'string' && 'reference' in o)
    Object.assign(o, { name: `${who.first} ${who.last}`, person: { ...who } })
  return o
}

function rendererWith(who: typeof A): WebRenderer {
  const wrap = (part: object): object =>
    new Proxy(part, {
      get(target, key) {
        const value: unknown = Reflect.get(target, key)
        if (typeof value === 'function')
          return (vm: unknown, ...rest: unknown[]) =>
            (value as (...x: unknown[]) => unknown).call(target, named(vm, who), ...rest)
        return typeof value === 'object' && value !== null ? wrap(value) : value
      },
    })
  return wrap(renderer) as WebRenderer
}

beforeAll(async () => {
  const tmp = () => mkdtempSync(join(tmpdir(), 'web-t176-'))
  const outDir = tmp()
  await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath: writeConfig(tmp(), 'sample'),
    outDir,
    contentDir: fixtureContent(join(tmp(), 'content')),
    images: () => [THEATRE],
  })
  renderer = createRenderer(outDir)
})

const states = (lang: CoreLang) =>
  [
    ...portalStates().map((s) => ({
      id: s.id,
      render: (r: WebRenderer) => s.render(r, lang),
    })),
    ...portalStaffStates(config, lang).map((s) => ({
      id: s.id,
      render: (r: WebRenderer) => s.render(r),
    })),
  ]
    // Drawn by pages/admin/, the other half of the task.
    .filter((s) => !/^(admin-|own-requests|change-requests)/.test(s.id))
const drawn = (lang: CoreLang, id: string, who = A): string => {
  const state = states(lang).find((s) => s.id === id)
  if (state === undefined) throw new Error(`no gallery state ${id}`)
  return state.render(rendererWith(who))
}

describe('an English page names a patient in English', () => {
  it('the typed name stands only beside the English one, on every state', () => {
    const left: string[] = []
    for (const s of states('en')) {
      const html = s
        .render(rendererWith(A))
        .replace(BESIDE, '')
        // A person's own profile shows the name in both scripts (R99).
        .replace(`<bdi lang="fa">${TYPED}</bdi>`, '')
        // What was typed into a field stays, and the admin's forms on a record are the other half's.
        .replaceAll(`value="${TYPED}"`, '')
        .replace(/<h3 id="ad-archive-h">[\s\S]*?<\/h3>/, '')
        // The patient's own details: the name as typed is a fact there, "Name in English" another.
        .replace(new RegExp(`<dd><bdi>${TYPED}</bdi>`), '')
      if (html.includes(TYPED) || /آرمان\s+Testi|Arman\s+تستی/.test(html)) left.push(s.id)
    }
    expect(left).toEqual([])
  })

  it.each([
    'portal-profile-patient',
    'portal-patient-home',
    'portal-patient-visits',
    'portal-patient-record',
    'portal-patient-details',
    'portal-patient-book',
    'portal-patient-book-time',
    'portal-patient-book-done',
    'portal-staff-visits',
    'portal-staff-requests',
    'portal-staff-cancel',
    'portal-staff-delete-booking',
    'record-details',
    'record-visits',
    'record-talk',
    'staff-follow-ups',
    'staff-follow-up-book',
    'staff-messages-patients',
    'staff-patient-thread',
    'record-link-login',
    'close-day',
    'assistant-home',
    'portal-staff-closures',
    'move',
    'link',
    'unlink',
  ])('%s says "Arman Testi"', (id) => {
    expect(drawn('en', id)).toContain(ENGLISH)
  })

  it('a Persian page shows the name as typed, once, and nothing beside it', () => {
    for (const s of states('fa')) {
      const html = s.render(rendererWith(A))
      expect(html.match(BESIDE), s.id).toBeNull()
      // "Name in English" on the details is a fact of its own.
      expect(
        html.replace(/<bdi (?:dir="ltr"|lang="en")>Arman Testi<\/bdi>/g, ''),
        s.id,
      ).not.toContain(ENGLISH)
    }
  })
})

describe('both names where staff choose or confirm one person (DS-202)', () => {
  const FIRST = `<bdi class="name-wrap" lang="fa" dir="rtl">${TYPED}</bdi>`
  it.each([
    ['portal-staff-patients', 'row__meta'],
    ['link', 'row__meta'],
    ['link-results', 'row__meta'],
    ['record-similar', 'row__meta'],
    ['record-details', 'rechead__meta'],
    ['portal-staff-booking-chosen', 'combo__meta'],
  ])('%s: the typed name is the first item of .%s', (id, line) => {
    const html = drawn('en', id)
    const lines = html.split(`class="${line}">`).slice(1)
    expect(lines.length).toBeGreaterThan(0)
    // The rows of bookings and requests on the search page name whom the row is for, and no more.
    expect(lines.some((x) => x.startsWith(FIRST))).toBe(true)
    for (const x of lines) if (x.includes(FIRST)) expect(x.startsWith(FIRST)).toBe(true)
    // Never in a heading or a link.
    for (const [, inside] of html.matchAll(/<(?:h[1-6]|a)\b[^>]*>([\s\S]*?)<\/(?:h[1-6]|a)>/g))
      expect(inside).not.toContain(TYPED)
  })

  it('without a whole spelling the typed name stands once, in the name’s place', () => {
    for (const spelling of [
      { firstEn: '', lastEn: '' },
      { firstEn: 'Arman', lastEn: '' },
    ]) {
      const html = drawn('en', 'record-details', { ...A, ...spelling })
      expect(html).toMatch(new RegExp(`<h1><bdi class="name-wrap">${TYPED}</bdi>`))
      expect(html.match(BESIDE)).toBeNull()
    }
  })

  it('the suggestions mark the letters in the name they are found in', () => {
    const { results } = suggestStates('en')
    const html = (q: string) =>
      renderToStaticMarkup(
        createElement(Suggestions, { vm: { ...(named(results, A) as SuggestVM), q } }),
      )
    expect(html('Arm')).toContain('<bdi class="combo__who"><mark>Arm</mark>an Testi</bdi>')
    expect(html('Arm')).toContain(`<span class="combo__meta">${FIRST}`)
    expect(html('آرما')).toContain('<bdi class="combo__who">Arman Testi</bdi>')
    expect(html('آرما')).toContain('lang="fa" dir="rtl"><mark>آرما</mark>ن تستی</bdi>')
  })

  it('a login shows the two names the server sends', () => {
    const { users } = suggestStates('en')
    if (users?.state !== 'results' || users.kind === 'patients') throw new Error('no users')
    const [one] = users.items
    if (one === undefined) throw new Error('no user')
    const html = (typed?: string) =>
      renderToStaticMarkup(
        createElement(Suggestions, {
          vm: {
            ...users,
            q: '',
            items: [{ ...one, name: ENGLISH, ...(typed === undefined ? {} : { typed }) }],
          },
        }),
      )
    expect(html(TYPED)).toContain(`<span class="combo__meta">${FIRST}`)
    expect(html('')).not.toContain('lang="fa"')
    expect(html()).not.toContain('lang="fa"')
  })
})

describe('the names of a row and of the profile', () => {
  const row = { name: 'سارا نادری', person: { ...A }, patient: null }
  it('a row: the record once linked, else the names of the booking, else its text', () => {
    expect(rowName('en', row)).toBe(ENGLISH)
    expect(rowName('fa', row)).toBe(TYPED)
    expect(rowName('en', { ...row, patient: { ...A, firstEn: 'Sara', lastEn: 'Naderi' } })).toBe(
      'Sara Naderi',
    )
    expect(rowName('en', { name: 'سارا نادری' })).toBe('سارا نادری')
    expect(rowName('en', { name: '', person: { first: '', last: '' }, patient: null })).toBe('')
  })

  it('the profile: the page’s own name first, the other on the soft line, half a spelling nowhere', () => {
    const p = (en: { first: string; last: string }) =>
      ({ nameFa: { first: A.first, last: A.last }, nameEn: en }) as Parameters<
        typeof profileNames
      >[0]
    const whole = { first: A.firstEn, last: A.lastEn }
    const names = (lang: Lang & CoreLang, en: typeof whole) => {
      const { own, other } = profileNames(p(en), lang)
      return [own, other]
    }
    expect(names('en', whole)).toEqual([ENGLISH, TYPED])
    expect(names('fa', whole)).toEqual([TYPED, ENGLISH])
    expect(names('en', { first: 'Arman', last: '' })).toEqual([TYPED, ''])
  })
})
