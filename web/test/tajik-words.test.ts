// cr-7-T14 (standards 13f, "Locale data"; BA-13, BA-17, R21a, DS-24): the Worker's runtime has no
// ICU data for Tajik, and Intl with a `tg` locale resolves to en-US there. The Tajik words the
// renderer prints come from web-render.json, made in Node at build time. (a) Every Tajik booking,
// ticket, check, abroad-form and error state renders the same bytes when Intl falls back to en-US
// for `tg` as workerd does. (b) Control: that fallback does change a direct Intl call and the
// renderer without the build's data. (c) The data path equals Node's Intl for every day of two
// years, every country and the country order.
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  BUILT_CONFIG_FILE,
  COUNTRY_CODES,
  countryCodes,
  parseConfig,
  type BuildManifest,
  type Renderer,
  type SiteConfig,
} from '@clinic/shared/core'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { countryName, DATE_LOCALE, formatDay, sortCountries } from '../src/format.js'
import { THEATRE } from '../src/images/manifest.js'
import {
  TG_DATE_LOCALE,
  tgDay,
  tgParts,
  tgWordsFromIntl,
  type TgWords,
} from '../src/locale-words.js'
import { parseRenderData, RENDER_DATA_FILE, type RenderData } from '../src/render-data.js'
import { fixtureContent } from './support/content-fixture.js'

type RendererCore = typeof import('../src/renderer-core.js')
type States = typeof import('../src/fixtures/states.js')

/** `tg`, `tg-…` → en-US, as workerd resolves them; every other locale as given. */
function workerdLocales(locales: unknown): unknown {
  const one = (l: unknown) => (typeof l === 'string' && /^tg(-|$)/i.test(l) ? 'en-US' : l)
  return Array.isArray(locales) ? locales.map(one) : one(locales)
}

/** Intl.DateTimeFormat, Intl.DisplayNames and Intl.Collator without Tajik, the rest unchanged. */
function stubWorkerdIntl(): void {
  const real = globalThis.Intl
  const without = (C: new (locales: never, options: never) => object) =>
    function (locales: unknown, options: unknown): object {
      return new C(workerdLocales(locales) as never, options as never)
    }
  vi.stubGlobal(
    'Intl',
    Object.create(real, {
      DateTimeFormat: { value: without(real.DateTimeFormat) },
      DisplayNames: { value: without(real.DisplayNames) },
      Collator: { value: without(real.Collator) },
    }) as typeof Intl,
  )
}

/** The renderer core and the gallery states loaded afresh, so their module-level formatters and
 *  installed words are made under the Intl in force now. */
async function fresh(): Promise<{ core: RendererCore; states: States }> {
  vi.resetModules()
  return {
    core: await import('../src/renderer-core.js'),
    states: await import('../src/fixtures/states.js'),
  }
}

interface Inputs {
  manifest: BuildManifest
  config: SiteConfig
  data: RenderData
}

/** Every Tajik page the server renders from the fixtures: each gallery state the Tajik pages
 *  offer (booking, ticket, check, abroad form and its error re-render, errors), the calendar file
 *  and the 404, 405 and 500 pages. */
function tajikPages(r: Renderer, states: States, config: SiteConfig): Map<string, string> {
  const out = new Map<string, string>()
  for (const s of states.galleryStates(config))
    if (s.coreOnly !== true) out.set(s.id, s.render(r, 'tg'))
  out.set('visit.ics', r.visitIcs(states.fixtureTicket(config), 'tg'))
  for (const status of [404, 405, 500] as const)
    out.set(`error-${String(status)}`, r.error({ status }, 'tg'))
  return out
}

describe('cr-7-T14: Tajik pages render the same where Intl has no Tajik', () => {
  const tmp = () => mkdtempSync(join(tmpdir(), 'web-tajik-words-'))
  let inputs: Inputs
  let normal: Map<string, string>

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
    const json = (name: string): unknown => JSON.parse(readFileSync(join(outDir, name), 'utf8'))
    inputs = {
      manifest: json('manifest.json') as BuildManifest,
      config: parseConfig(json(BUILT_CONFIG_FILE), BUILT_CONFIG_FILE),
      data: parseRenderData(json(RENDER_DATA_FILE)),
    }
    const { core, states } = await fresh()
    const r = core.createRendererFrom({ ...inputs, renderData: inputs.data })
    normal = tajikPages(r, states, inputs.config)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('the build wrote the Tajik words into web-render.json', () => {
    const tg = inputs.data.locale?.tg
    expect(tg?.weekdays).toHaveLength(7)
    expect(tg?.months).toHaveLength(12)
    expect(tg?.months[11]).toBe('Декабр')
    expect(tg?.countries.IR).toBe('Эрон')
    expect(tg?.countryOrder).toHaveLength(COUNTRY_CODES.length)
  })

  it('every Tajik booking, ticket, check, abroad-form and error state is byte-identical', async () => {
    stubWorkerdIntl()
    const { core, states } = await fresh()
    const r = core.createRendererFrom({ ...inputs, renderData: inputs.data })
    const stubbed = tajikPages(r, states, inputs.config)
    expect([...stubbed.keys()]).toEqual([...normal.keys()])
    for (const id of [
      'booking',
      'booking-chosen',
      'ticket',
      'ticket-abroad',
      'check-result',
      'abroad-invalid',
    ])
      expect(stubbed.has(id), id).toBe(true)
    for (const [id, html] of normal) expect(stubbed.get(id), id).toBe(html)
    // The pages carry the words the stub would have turned into English.
    expect(normal.get('ticket')).toMatch(/Чоршанбе|Душанбе|Сешанбе|Панҷшанбе|Ҷумъа|Шанбе|Якшанбе/)
    expect(normal.get('abroad-invalid')).toContain('Эрон')
  })

  it('control: the stub turns a direct Tajik Intl call into English', () => {
    const date = new Date('2026-12-16T12:30:00Z')
    const options = { timeZone: 'Asia/Tehran', weekday: 'long', month: 'long' } as const
    const before = new Intl.DateTimeFormat(DATE_LOCALE.tg, options).format(date)
    stubWorkerdIntl()
    expect(before).toMatch(/Чоршанбе/)
    expect(new Intl.DateTimeFormat(DATE_LOCALE.tg, options).format(date)).toMatch(/Wednesday/)
    expect(new Intl.DateTimeFormat(DATE_LOCALE.tg).resolvedOptions().locale).toBe('en-US')
    expect(new Intl.DisplayNames(['tg'], { type: 'region' }).of('IR')).toBe('Iran')
    expect(new Intl.Collator('tg').resolvedOptions().locale).toBe('en-US')
    // Persian is untouched.
    expect(new Intl.DateTimeFormat('fa-IR-u-ca-persian').resolvedOptions().locale).toMatch(/^fa/)
  })

  it('control: without the build data, the stub changes the Tajik ticket and abroad form', async () => {
    stubWorkerdIntl()
    const { core, states } = await fresh()
    const withoutLocale: RenderData = { ...inputs.data }
    delete withoutLocale.locale
    const r = core.createRendererFrom({ ...inputs, renderData: withoutLocale })
    const old = tajikPages(r, states, inputs.config)
    expect(old.get('ticket')).not.toBe(normal.get('ticket'))
    expect(old.get('ticket')).toMatch(/Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday/)
    expect(old.get('abroad-invalid')).not.toBe(normal.get('abroad-invalid'))
  })
})

describe('cr-7-T14: the data path equals Node’s Intl', () => {
  const words: TgWords = tgWordsFromIntl()
  const full = new Intl.DateTimeFormat(TG_DATE_LOCALE, {
    timeZone: 'Asia/Tehran',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
  const day = new Intl.DateTimeFormat(TG_DATE_LOCALE, {
    timeZone: 'Asia/Tehran',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

  it('format.ts dates in Tajik use the same locale as the data', () => {
    expect(DATE_LOCALE.tg).toBe(TG_DATE_LOCALE)
  })

  it('every half hour of every 7th day and every day at midnight Tehran for two years', () => {
    const start = Date.UTC(2026, 0, 1)
    let checked = 0
    for (let d = 0; d < 731; d++) {
      const times =
        d % 7 === 0 ? Array.from({ length: 48 }, (_, i) => i * 30) : [-210 /* 00:00 Tehran */]
      for (const minutes of times) {
        const date = new Date(start + d * 86_400_000 + minutes * 60_000)
        const want: Record<string, string> = {}
        for (const p of full.formatToParts(date))
          if (p.type !== 'literal' && p.type !== 'dayPeriod') want[p.type] = p.value
        expect(tgParts(date), date.toISOString()).toEqual(want)
        expect(tgDay(date), date.toISOString()).toBe(day.format(date))
        checked++
      }
    }
    expect(checked).toBeGreaterThan(1000)
  })

  it('formatDay in Tajik is Intl’s', () => {
    const date = new Date('2026-12-16T12:00:00Z')
    expect(formatDay('2026-12-16', 'tg')).toBe(day.format(date))
  })

  it('country names and order: what Intl.DisplayNames and Intl.Collator give', () => {
    const config = testConfig('sample')
    const names = new Intl.DisplayNames(['tg'], { type: 'region' })
    const collator = new Intl.Collator('tg')
    const want = countryCodes(config)
      .map((code) => ({ code, name: names.of(code) ?? code }))
      .sort((a, b) => collator.compare(a.name, b.name))
    const codes = sortCountries(countryCodes(config), 'tg')
    expect(codes.map((code) => ({ code, name: countryName(code, 'tg') }))).toEqual(want)
    for (const code of COUNTRY_CODES) expect(words.countries[code], code).toBe(names.of(code))
  })
})
