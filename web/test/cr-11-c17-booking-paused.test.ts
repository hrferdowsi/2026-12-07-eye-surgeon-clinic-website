// (BA-168, R26a; bugs cr-11-sit10-functional-2-01, cr-11-sit10-accessibility-3-1, -3-2, -3-3) The
// answer to a booking form sent after the day's ceiling was reached; the name of the region of times;
// the h1 of the form for patients abroad when it comes back as a page of its own.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ALL_LANGS, type BookingPageVM, type Lang, type Renderer } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { galleryStates } from '../src/fixtures/states.js'
import { telHref } from '../src/format.js'
import { dict } from '../src/i18n/index.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const config = testConfig('sample')
let renderer: Renderer
beforeAll(async () => {
  const tmp = () => mkdtempSync(join(tmpdir(), 'web-paused-'))
  const outDir = tmp()
  await buildSite({
    productRoot: PRODUCT_ROOT,
    configPath: writeConfig(tmp(), 'sample'),
    outDir,
    states: false,
    contentDir: fixtureContent(join(tmp(), 'content')),
    images: () => [],
  })
  renderer = createRenderer(outDir)
})

const main = (html: string) => html.slice(html.indexOf('<main'), html.indexOf('</main>'))
const draw = (id: string, lang: Lang, change = (vm: BookingPageVM) => vm) => {
  const state = galleryStates(config).find((s) => s.id === id)
  if (state === undefined) throw new Error(id)
  return main(
    state.render({ ...renderer, booking: (vm, l) => renderer.booking(change(vm), l) }, lang),
  )
}
const sent =
  (more: Partial<BookingPageVM> = {}) =>
  (vm: BookingPageVM): BookingPageVM => ({
    ...vm,
    ...more,
    booking: { ...vm.booking, problem: 'paused' },
  })
const REGION = 'data-form-region="booking"'

describe.each(ALL_LANGS)('BA-168 %s: a form sent after the ceiling was reached', (lang) => {
  // The times are the server's to leave out, and the page draws none even when they are sent.
  it.each([
    ['the main page', 'paused', {}],
    ['a page that still brings its times', 'booking', {}],
    ['the optometrist', 'paused', { calendar: 'routine' as const }],
  ])('%s: the region, the message, the number and the link, and no time', (_, id, more) => {
    const html = draw(id, lang, sent(more))
    expect(html.split(REGION)).toHaveLength(2)
    const region = html.slice(html.lastIndexOf('<div', html.indexOf(REGION)))
    const notice = /<div class="notice[^>]*>/.exec(region)?.[0] ?? ''
    for (const part of ['role="alert"', 'tabindex="-1"', 'data-focus="problem"', 'autofocus=""'])
      expect(notice.toLowerCase()).toContain(part)
    expect(region).toContain(config.booking.paused_line[lang])
    expect(region).toContain(telHref(config.office.phone))
    expect(/\/request\/(optometrist\/)?"/.test(region)).toBe(lang === 'fa' || lang === 'en')
    expect(html).not.toMatch(/name="slot"|class="next-free|<form/)
    expect(html).not.toContain(dict(lang).forms.booking.noneFreeFirst)
  })
  it('opened by its address, the paused page moves no focus and is no alert', () => {
    const html = draw('paused', lang)
    expect(html).toContain(config.booking.paused_line[lang])
    expect(html).not.toContain(REGION)
    // The notices of forms.js wait in templates.
    expect(html.replace(/<template[\s\S]*?<\/template>/g, '')).not.toMatch(
      /autofocus|role="alert"|data-focus/i,
    )
  })
})

describe.each(ALL_LANGS)('%s: names', (lang) => {
  it('cr-11-sit10-accessibility-3-1: the region of times is named by its step, not by a week', () => {
    const html = draw('booking', lang)
    const id = /<section class="step" id="time" aria-labelledby="([^"]+)"/.exec(html)?.[1] ?? ''
    expect(html).toContain(`<span id="${id}">${dict(lang).forms.booking.stepLabels[0]}</span>`)
  })
  it.each(['abroad-invalid', 'abroad-refused'])(
    'cr-11-sit10-accessibility-3-3: %s has one h1, outside the region the script swaps',
    (id) => {
      const html = draw(id, lang)
      expect(html.match(/<h1/g)).toHaveLength(1)
      expect(html.indexOf('<h1')).toBeLessThan(html.indexOf('data-form-region="abroad"'))
      expect(html).toContain(`<h1>${dict(lang).nav.abroad}</h1>`)
    },
  )
})
