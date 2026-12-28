// cr-2-T7 in the browser, on the sample build of the real content: the Arabic and Tajik static
// pages as designed (DS-9, DS-17 to DS-21; BA-2, BA-9, BA-14, BA-15; MK-12, MK-13, MK-15).
import { paths, type Lang } from '@clinic/shared'
import { testConfig, TOKEN } from '@clinic/shared/fixtures'
import { expect, test, type Page } from '@playwright/test'
import { cityLine, formatPhone } from '../dist/format.js'
import { dict } from '../dist/i18n/index.js'
import { places } from '../dist/i18n/places.js'
import { createRenderer } from '../dist/renderer.js'
import { countryName } from '../dist/format.js'
import { baseUrl, outDir } from './support/env.js'

const config = testConfig('sample')
const KEY_LANGS = ['ar', 'tg'] as const
// (cr-6-4) The configured areas, six since cr-6, rather than a pinned list.
const AREAS = config.areas.list.map((a) => a.id)
const keyPages = (lang: Lang) => [
  paths.home(lang),
  paths.about(lang),
  paths.office(lang),
  paths.abroad(lang),
  paths.privacy(lang),
  ...AREAS.map((a) => paths.area(lang, a)),
]
const open = async (page: Page, path: string) => {
  await page.goto(`${baseUrl('sample')}${path}`)
  await page.evaluate(() => document.fonts.ready)
}

for (const lang of KEY_LANGS) {
  test(`DS-17, BA-9: at 360 by 640 the ${lang} home page shows name, role line ending with the city, every area, book and call with the number, without scrolling`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    await open(page, paths.home(lang))
    await page.waitForTimeout(700)
    const t = dict(lang)
    const role = `${config.doctor.role[lang]}${t.listSep}${cityLine(config, lang)}`
    await expect(page.locator('.hero__role')).toHaveText(role)
    const seen = await page.evaluate(
      ({ number }) => {
        const inView = (el: Element | null) => {
          if (el === null) return false
          const r = el.getBoundingClientRect()
          return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight
        }
        const call = [...document.querySelectorAll('.hero__actions a[href^="tel:"]')]
        return {
          name: inView(document.querySelector('.hero__name')),
          role: inView(document.querySelector('.hero__role')),
          areas: inView(document.querySelector('.hero__areas')),
          book: inView(document.querySelector('.hero__actions a.btn:not(.btn--line)')),
          call: call.some((a) => inView(a) && a.textContent.includes(number)),
        }
      },
      { number: formatPhone(config.office.phone, lang) },
    )
    expect(seen).toEqual({ name: true, role: true, areas: true, book: true, call: true })
    const areas = (await page.locator('.hero__areas').textContent()) ?? ''
    expect(areas.split(' · ')).toHaveLength(AREAS.length)
  })

  test(`DS-18: the ${lang} home page's sections are abroad, areas, the booking band with the call link and the form for patients abroad beside it, the doctor, the office strip; no articles and no call request`, async ({
    page,
  }) => {
    await open(page, paths.home(lang))
    const order = await page.evaluate(() =>
      [...document.querySelectorAll('main section[aria-labelledby]')]
        .map((s) => s.getAttribute('aria-labelledby'))
        .filter((id) => id !== 'name'),
    )
    // (cr-4-T15, DS-40, DS-18 amended) The Tajik page starts with the Dushanbe panel.
    const first = lang === 'tg' ? ['h-dushanbe'] : []
    expect(order).toEqual([...first, 'h-abroad', 'h-areas', 'h-book', 'h-doc', 'h-office'])
    // (cr-11-T84, MK-85) Beside the card: the call link and the form for patients abroad.
    await expect(page.locator('.band__side a.btn')).toHaveAttribute(
      'href',
      `${paths.abroad(lang)}#h-form`,
    )
    // (cr-10-4) The band holds no privacy line; the booking form keeps its own notice.
    await expect(page.locator('.band .small.soft')).toHaveCount(0)
    await expect(page.locator(`a[href*="/request/"]`)).toHaveCount(0)
    await expect(page.locator('.abroad .langs-line')).toHaveText(config.office.languages_line[lang])
  })

  test(`DS-19, MK-12, BA-2: the ${lang} office page shows the Persian address for a driver, lang="fa" dir="rtl", larger than the address; otherwise the address appears once`, async ({
    page,
  }) => {
    await open(page, paths.office(lang))
    const box = page.locator('.facts .addr-fa')
    await expect(box.locator('.addr-fa__label')).toHaveText(
      places(lang).office.persianAddress ?? '',
    )
    const text = box.locator('.addr-fa__text')
    await expect(text).toHaveAttribute('lang', 'fa')
    await expect(text).toHaveAttribute('dir', 'rtl')
    await expect(text).toHaveText(config.office.address.fa)
    const sizes = await page.evaluate(() => {
      const px = (s: string) => {
        const el = document.querySelector(s)
        return el === null ? 0 : parseFloat(getComputedStyle(el).fontSize)
      }
      return { fa: px('.addr-fa__text'), own: px('.facts dd') }
    })
    expect(sizes.fa).toBeGreaterThan(sizes.own)
    // It sits inside the address block, before the phone.
    const order = await page.evaluate(() => {
      const addr = document.querySelector('.addr-fa')
      const tel = document.querySelector('.facts a[href^="tel:"]')
      return addr !== null && tel !== null
        ? addr.compareDocumentPosition(tel) & Node.DOCUMENT_POSITION_FOLLOWING
        : 0
    })
    expect(order).toBeGreaterThan(0)
    const body = await page.evaluate(() => document.body.innerText)
    expect(body.split(config.office.address[lang]).length - 1).toBe(1)
  })

  test(`DS-9, BA-15, MK-13: on every ${lang} key page the languages line follows the office number wherever it is text, and not in the header, hero or bar`, async ({
    page,
  }) => {
    const line = config.office.languages_line[lang]
    for (const path of keyPages(lang)) {
      await open(page, path)
      const found = await page.evaluate(
        ({ words, tel }) => {
          const out: string[] = []
          // (cr-4-T15) Only the office's number: the Dushanbe place's number is not the office's.
          for (const a of document.querySelectorAll(`a[href="tel:${tel}"]`)) {
            // A notice shown only when sending fails is not text the page shows.
            if (!a.checkVisibility()) continue
            // (cr-11-T84) Beside the booking card the language stands in the next line.
            const place =
              a.closest('.band__side') ?? a.closest('.top, .hero, .bar, dl > div, p, li')
            if (place === null) {
              out.push('a number outside a known place')
              continue
            }
            const text = place instanceof HTMLElement ? place.innerText : ''
            const inBarOrHero = place.matches('.top, .hero, .bar')
            if (inBarOrHero && text.includes(words)) out.push(`line in ${place.className}`)
            // A number inside a content file's paragraph (marketing's words: the abroad page says the
            // language in its next paragraph, the privacy notice does not) is the content's; the
            // template adds nothing inside content text. Gap raised in the cycle report.
            if (!inBarOrHero && place.closest('.prose') === null) {
              const after = text.slice(text.indexOf(a.textContent.trim()))
              if (!after.includes(words)) out.push(`no line after the number in ${place.tagName}`)
            }
          }
          return out
        },
        { words: line, tel: config.office.phone },
      )
      expect(found, path).toEqual([])
    }
  })

  test(`DS-21, BA-14, MK-14: the ${lang} contact page lists its countries first, then a disabled divider; the panel names the language and ends with the office link`, async ({
    page,
  }) => {
    await open(page, paths.abroad(lang))
    const first = config.abroad.countries_first[lang]
    const options = await page.locator('select[name="country"] option').evaluateAll((os) =>
      os.map((o) => ({
        value: o.getAttribute('value'),
        text: o.textContent,
        off: o instanceof HTMLOptionElement && o.disabled,
      })),
    )
    expect(options.slice(1, 1 + first.length)).toEqual(
      first.map((code) => ({ value: code, text: countryName(code, lang), off: false })),
    )
    expect(options[1 + first.length]?.off).toBe(true)
    expect(options.filter((o) => first.includes(o.value ?? ''))).toHaveLength(first.length)
    await expect(page.locator('#a-note-h')).toHaveText(dict(lang).forms.abroad.noteHint)
    const panel = page.locator('.aside .panel')
    await expect(panel.locator('.langs-line')).toHaveText(config.office.languages_line[lang])
    await expect(panel.locator('> :last-child a')).toHaveAttribute('href', paths.office(lang))
  })

  test(`MK-15: ${paths.privacy(lang)} holds the seven sections of the Persian notice, and the ${lang} pages link to it without "(in English)"`, async ({
    page,
  }) => {
    const ids = async (path: string) => {
      await open(page, path)
      return page.locator('main h2[id]').evaluateAll((hs) => hs.map((h) => h.id))
    }
    const persian = await ids(paths.privacy('fa'))
    expect(persian).toHaveLength(7)
    expect(await ids(paths.privacy(lang))).toEqual(persian)
    for (const path of [paths.home(lang), paths.abroad(lang)]) {
      await open(page, path)
      const links = page.locator(`a[href="${paths.privacy(lang)}"]`)
      expect(await links.count(), path).toBeGreaterThan(0)
      for (const text of await links.allTextContents()) expect(text).not.toMatch(/\(/)
    }
  })
}

for (const lang of KEY_LANGS)
  test(`DS-20, BA-10: the ${lang} area pages list their topics under a heading naming the language, each link marked English with hreflang, no related articles, one book button`, async ({
    page,
  }) => {
    const inEnglish = { ar: '(بالإنجليزية)', tg: '(бо забони англисӣ)' }[lang]
    for (const area of AREAS) {
      await open(page, paths.area(lang, area))
      await expect(page.locator('#h-topics'), area).toHaveText(dict(lang).reading.areaTopics(''))
      const links = page.locator('nav[aria-labelledby="h-topics"] a')
      expect(await links.count(), area).toBeGreaterThan(0)
      for (const link of await links.all()) {
        expect((await link.textContent())?.trim().endsWith(inEnglish), area).toBe(true)
        await expect(link).toHaveAttribute('hreflang', 'en')
        expect(await link.getAttribute('href')).toMatch(/^\/en\//)
      }
      await expect(page.locator('#h-more'), area).toHaveCount(0)
      await expect(page.locator('.visit .btn'), area).toHaveCount(1)
    }
  })

test('DS-9: Persian and English pages show no languages line', async ({ page }) => {
  for (const path of [paths.home('fa'), paths.office('en'), paths.abroad('en')]) {
    await open(page, path)
    await expect(page.locator('.langs-line'), path).toHaveCount(0)
  }
})

// Bug cr-2-sit2-mobile-1 (DS-21): the divider shares no value with the prompt, so an empty form
// opens on the prompt, and a refused form keeps the country that was sent.
const countrySelect = (page: Page) =>
  page.locator('select[name="country"]').evaluate((s) => {
    const select = s as HTMLSelectElement
    return {
      value: select.value,
      index: select.selectedIndex,
      marked: select.querySelectorAll('option[selected]').length,
      dividers: select.querySelectorAll('option[disabled]').length,
      prompt: select.options[0]?.value,
    }
  })

for (const lang of ['ar', 'tg', 'fa', 'en'] as const)
  test(`DS-21, cr-2-sit2-mobile-1: the empty ${lang} contact form opens on its prompt, with one option marked selected`, async ({
    page,
  }) => {
    await open(page, paths.abroad(lang))
    expect(await countrySelect(page)).toEqual({
      value: '',
      index: 0,
      marked: 1,
      dividers: lang === 'ar' || lang === 'tg' ? 1 : 0,
      prompt: '',
    })
  })

for (const lang of KEY_LANGS)
  test(`DS-21, cr-2-sit2-mobile-1: a refused ${lang} contact form keeps the country that was sent selected`, async ({
    page,
  }) => {
    const renderer = createRenderer(outDir('sample'))
    const first = config.abroad.countries_first[lang][0] ?? ''
    const rest = lang === 'ar' ? 'TJ' : 'IQ'
    for (const country of [first, rest]) {
      const html = renderer.requestForm(
        {
          kind: 'abroad',
          form: { token: TOKEN, values: { country }, errors: [], problem: 'failed' },
        },
        lang,
      )
      await page.setContent(html)
      const seen = await countrySelect(page)
      expect({ value: seen.value, marked: seen.marked }, country).toEqual({
        value: country,
        marked: 1,
      })
    }
  })
