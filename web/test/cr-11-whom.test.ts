// cr-11-T18, cr-11-T19: whom to see, the "Can't find a time" panel, the optional email and "Request a
// call" as the renderer writes them (R20c, R20d, R23; BA-99; DS-105, DS-106, DS-107, DS-164; MK-53,
// MK-66, MK-85).
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { brotliCompressSync, constants } from 'node:zlib'
import { paths, portalPaths, type Lang } from '@clinic/shared'
import { PRODUCT_ROOT, testConfig, writeConfig } from '@clinic/shared/fixtures'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildSite } from '../src/build/build.js'
import { galleryStates } from '../src/fixtures/states.js'
import { formatPhone, hoursLine } from '../src/format.js'
import { coreDict, dict } from '../src/i18n/index.js'
import { THEATRE } from '../src/images/manifest.js'
import { createRenderer } from '../src/renderer.js'
import { fixtureContent } from './support/content-fixture.js'

const CORE = ['fa', 'en'] as const
const LANGS = ['fa', 'en', 'ar', 'tg'] as const
const config = testConfig('sample')
const pages = new Map<string, string>()

beforeAll(async () => {
  const tmp = () => mkdtempSync(join(tmpdir(), 'web-whom-'))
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
  for (const s of galleryStates(config))
    for (const lang of LANGS)
      if (s.coreOnly !== true || lang === 'fa' || lang === 'en')
        pages.set(`${lang}/${s.id}`, s.render(renderer, lang))
})

const whole = (lang: Lang, id: string) => {
  const html = pages.get(`${lang}/${id}`)
  if (html === undefined) throw new Error(`no state ${lang}/${id}`)
  return html
}
const page = (lang: Lang, id: string) => {
  const html = whole(lang, id)
  return html
    .slice(html.indexOf('<main'), html.indexOf('</main>'))
    .replace(/<template\b[\s\S]*?<\/template>/g, '')
}
const esc = (s: string) => s.replaceAll("'", '&#x27;')
const count = (html: string, needle: string) => html.split(needle).length - 1
const panel = (html: string) =>
  /<div class="or".*?<\/div><\/div>|<div class="or".*?<\/p><\/div>/s.exec(html)?.[0] ?? ''

describe('cr-11-T18: whom to see (R20d, BA-99, DS-106, MK-66)', () => {
  const cards = (lang: 'fa' | 'en', id: string) =>
    [
      ...(/<nav class="field who".*?<\/nav>/s
        .exec(page(lang, id))?.[0]
        .matchAll(/<a class="choice" href="([^"]+)"( aria-current="page")?>/g) ?? []),
    ].map((m) => [m[1], m[2] !== undefined])

  it('two links, first on step 1, the current page marked; each page books its own calendar', () => {
    for (const lang of CORE) {
      const main = paths.booking(lang)
      const routine = portalPaths.bookingRoutine(lang)
      expect(cards(lang, 'booking')).toEqual([
        [main, true],
        [routine, false],
      ])
      for (const id of ['booking-routine', 'booking-routine-phone', 'booking-routine-none'])
        expect(cards(lang, id), id).toEqual([
          [main, false],
          [routine, true],
        ])
      const html = page(lang, 'booking')
      const at = html.indexOf('class="field who"')
      expect(at).toBeGreaterThan(html.indexOf('<ol class="steps"'))
      expect(at).toBeLessThan(html.indexOf('class="known"'))
      expect(html).toContain(`action="${main}"`)
      expect(html).toContain('name="calendar" value="main"')
      const other = page(lang, 'booking-routine')
      expect(other).toContain(`action="${routine}"`)
      expect(other).toContain('name="calendar" value="routine"')
      const t = coreDict(lang).forms.whom
      for (const w of [t.doctor, t.optometrist])
        expect(html).toContain(`<b>${w.name}</b><small>${w.line}</small>`)
    }
  })

  it('the optometrist asks for no reason; the doctor’s list has no routine check', () => {
    for (const lang of CORE) {
      const html = page(lang, 'booking-routine')
      expect(html).not.toMatch(/<input[^>]*type="radio"[^>]*name="reason"/)
      expect(html).toContain('<input type="hidden" name="reason" value="routine"/>')
      expect(page(lang, 'booking')).not.toContain('value="routine"')
      expect(page(lang, 'request')).not.toContain('value="routine"')
    }
  })

  it('no free time with the optometrist: the choice stays, the panel says so, no time and no form', () => {
    for (const lang of CORE)
      for (const id of ['booking-routine-phone', 'booking-routine-none']) {
        const html = page(lang, id)
        expect(panel(html)).toContain(`role="status"><p>${dict(lang).cant.optometrist}</p>`)
        expect(html).not.toContain('<form')
        expect(html).not.toContain('name="slot"')
        expect(html).toContain(`href="${paths.request(lang)}optometrist/"`)
      }
  })

  it('DS-107: the chosen time ends with whom the visit is with', () => {
    for (const lang of CORE)
      for (const [id, whom] of [
        ['booking-chosen', 'doctor'],
        ['booking-routine-chosen', 'optometrist'],
      ] as const) {
        const { withThem } = coreDict(lang).forms.whom[whom]
        expect(page(lang, id)).toMatch(
          new RegExp(`<b data-chosen-time="${withThem}">[^<]{8,}${withThem}</b>`),
        )
      }
    for (const lang of ['ar', 'tg'] as const)
      expect(page(lang, 'booking-chosen')).toMatch(/<b data-chosen-time="">[^<]{8,}<\/b>/)
  })

  it('Arabic and Tajik pages book Dr Ferdousi only, with no choice', () => {
    for (const lang of ['ar', 'tg'] as const) {
      expect(page(lang, 'booking')).not.toContain('class="field who"')
      expect(page(lang, 'booking')).not.toContain('/booking/routine/')
    }
  })

  it('a routine reason from a page of before cr-11 is told the way to the optometrist’s times, entries kept', () => {
    for (const lang of CORE) {
      const html = page(lang, 'booking-routine-refused')
      expect(html).toMatch(/<div class="notice notice--warn"[^>]*data-focus="problem"/)
      expect(html).toContain(`<a class="btn btn--s" href="${portalPaths.bookingRoutine(lang)}">`)
      expect(html).toMatch(/name="first"[^>]*value="مریم"/)
    }
  })
})

describe('cr-11-T18: "Can’t find a time that suits you?" (DS-105, DS-164, MK-85)', () => {
  it('under the times of both calendars: the sentence, the number as a call link in digits, the hours, the second action', () => {
    for (const lang of LANGS)
      for (const id of lang === 'fa' || lang === 'en'
        ? ['booking', 'booking-routine']
        : ['booking']) {
        const html = page(lang, id)
        const box = panel(html)
        const t = dict(lang).cant
        expect(html.indexOf('class="or"')).toBeGreaterThan(html.indexOf('</form>'))
        expect(box).toContain(`<p>${esc(`${t.ask} ${t.ways}`)}</p>`)
        expect(box).toContain(`href="tel:${config.office.phone}"`)
        expect(box).toContain(
          `<span>${t.call} <bdi dir="ltr">${formatPhone(config.office.phone, lang)}</bdi></span>`,
        )
        expect(box).toContain(`${t.hours} ${hoursLine(config, lang)}`)
        const to =
          lang === 'fa' || lang === 'en'
            ? paths.request(lang) + (id === 'booking' ? '' : 'optometrist/')
            : `${paths.abroad(lang)}#h-form`
        expect(box).toContain(`<a class="btn btn--line" href="${to}">${t.go}</a>`)
        // Exactly one link to the request page, and the number once after the times.
        if (lang === 'fa' || lang === 'en')
          expect(count(html, `href="${paths.request(lang)}`)).toBe(1)
        expect(count(html.slice(html.indexOf('</form>')), 'href="tel:')).toBe(1)
      }
  })

  it('the form of the page for patients abroad is where the Arabic and Tajik link leads', () => {
    for (const lang of ['ar', 'tg'] as const)
      expect(whole(lang, 'abroad-invalid')).toContain('id="h-form"')
  })

  it('the retired sentences are on no page', () => {
    for (const [name, html] of pages)
      for (const old of [
        'Leave your number and the office will call you',
        'you would rather be called',
        'Ask to be called',
        'شماره‌تان را بگذارید تا مطب با شما تماس بگیرد',
        'ترجیح می‌دهید با شما تماس بگیرند',
      ])
        expect(html.includes(old), `${name}: ${old}`).toBe(false)
  })
})

describe('cr-11-T18: the optional email (R20c, MK-53)', () => {
  it('on booking in four languages and on "Request a call", marked optional, with its line', () => {
    for (const lang of LANGS)
      for (const id of lang === 'fa' || lang === 'en' ? ['booking', 'request'] : ['booking']) {
        const html = page(lang, id)
        const t = dict(lang).forms.booking
        const p = id === 'booking' ? 'b' : 'r'
        expect(html).toContain(
          `<label class="label" for="${p}-email">${t.email} <span class="optional">${t.optional}</span></label>`,
        )
        const input = new RegExp(`<input[^>]*id="${p}-email"[^>]*>`).exec(html)?.[0] ?? ''
        expect(input).toContain('type="email"')
        expect(input).toContain('autoComplete="email"')
        expect(input).toContain(`aria-describedby="${p}-email-h"`)
        expect(input).not.toContain('required')
        expect(html).toContain(`id="${p}-email-h">${t.emailHint}</p>`)
      }
  })
})

describe('cr-11-T19: "Request a call" is its own page (R23, DS-105)', () => {
  it('heading, promise, the two ways out, one form, whom to see as radio buttons with the asked one chosen', () => {
    for (const lang of CORE)
      for (const [id, whom] of [
        ['request', 'doctor'],
        ['request-optometrist', 'optometrist'],
      ] as const) {
        const html = page(lang, id)
        const t = coreDict(lang).forms
        expect(html).toContain(`<h1 id="request-h">${t.request.heading}</h1>`)
        expect(html).toContain(config.booking.request_promise[lang])
        expect(html).toContain(`<a href="${paths.booking(lang)}">${t.request.book[1]}</a>`)
        expect(html).toContain(`<a href="${paths.abroad(lang)}">${t.request.abroad[1]}</a>`)
        expect(count(html, '<form')).toBe(1)
        const radios = [...html.matchAll(/<input[^>]*name="whom"[^>]*>/g)].map((m) => m[0])
        expect(radios).toHaveLength(2)
        expect(radios.filter((r) => r.includes('checked')).join()).toContain(`value="${whom}"`)
        expect(html).toMatch(/<fieldset class="field for-doctor" id="r-reason"/)
        expect(html).toContain(`<span class="optional">${t.request.forDoctor}</span>`)
      }
  })

  it('noindex, with an address in each of its two languages; the page keeps what was sent', () => {
    for (const lang of CORE)
      for (const id of ['request', 'request-optometrist', 'request-invalid', 'request-failed'])
        expect(whole(lang, id), id).toMatch(/<meta name="robots" content="noindex/)
    expect(page('fa', 'request-invalid')).toMatch(/name="last"[^>]*value="نمونه"/)
  })

  it('the sent page: the reference, the promise, what to do when nobody calls, no text message, a way to book', () => {
    for (const lang of CORE) {
      const html = page(lang, 'request-done')
      const t = coreDict(lang).forms
      expect(html).toContain(`>${t.requestDone.heading}</h1>`)
      expect(html).toContain(config.booking.request_promise[lang])
      expect(html).toContain(t.requestDone.noCall)
      expect(html).toContain(t.done.noSms)
      expect(html).toContain(`<a href="${paths.booking(lang)}">${t.requestDone.book}`)
      expect(page(lang, 'request-done-abroad')).not.toContain(t.requestDone.noCall)
    }
  })

  it('standards 13h: booking at most 32 kB of HTML with its styles, "Request a call" 28 kB (Brotli)', () => {
    const br = (s: string) =>
      brotliCompressSync(s, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length
    for (const [name, html] of pages) {
      if (/\/(booking|phone-|invalid|taken|under-age)/.test(name))
        expect(br(html), name).toBeLessThanOrEqual(32_000)
      if (name.includes('/request')) expect(br(html), name).toBeLessThanOrEqual(28_000)
    }
  })
})
