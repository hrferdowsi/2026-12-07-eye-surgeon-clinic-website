// cr-2-T4, cr-2-T5 on the built site, through the product's own server (BA-1 to BA-4, MK-1, MK-3,
// MK-4, MK-7; DS-1, DS-2, DS-10 to DS-13, DS-15): every built page, in Persian and English, read
// as a visitor reads it (the rendered text, not the source).
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { isAbsolute, join, relative, sep } from 'node:path'
import { paths, type Lang } from '@clinic/shared'
import { testConfig } from '@clinic/shared/fixtures'
import type { Page } from '@playwright/test'
import { formatPhone } from '../../dist/format.js'
import { dict } from '../../dist/i18n/index.js'
import { places } from '../../dist/i18n/places.js'
import { outDir, readManifest } from '../support/env.js'
import { expect, test } from './product.js'

const config = testConfig('sample')
const STREETS = ['شریعتی', 'زیبا', 'Shariati', 'Ziba']
const RETIRED = [
  'این سایتِ مطب',
  "doctor's own site",
  'نمای ساختمان از خیابان',
  'The building from the street',
  'جای عکس',
  'Photograph needed',
  // cr-2-3: the Tehran time-zone paragraph (cr-2-T6 adds it to this search).
  'سه ساعت و نیم جلوتر',
]

/** The sample build's public directory. */
function publicRoot(): string {
  const dir = readManifest(outDir('sample')).publicDir
  return isAbsolute(dir) ? dir : join(outDir('sample'), dir)
}

/** Every page of the static build as its served path ("/", "/en/office/", "/404.html"). The
 *  test gallery the global setup writes beside it (`_gallery`, never in a production build) is left
 *  out; the pages with a ticket are checked in flows/booking.spec.ts and flows/check.spec.ts. */
function builtPages(): string[] {
  const root = publicRoot()
  const found: string[] = []
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name)
      if (statSync(full).isDirectory()) walk(full)
      else if (name.endsWith('.html'))
        found.push(`/${relative(root, full).split(sep).join('/')}`.replace(/index\.html$/, ''))
    }
  }
  walk(root)
  return found.filter((p) => !p.includes('/_')).sort()
}
/** (cr-2-T6) The page's language from its prefix: /en/, /ar/, /tg/, or none for Persian. */
const langOf = (path: string): Lang =>
  (/^\/(en|ar|tg)\//.exec(path)?.[1] as Lang | undefined) ?? 'fa'
const isOffice = (path: string) => path === paths.office(langOf(path))

/** The rendered text of the whole page and of its footer, and the footer's office links. */
async function read(page: Page) {
  return page.evaluate(() => {
    const foot = document.querySelector('footer.foot')
    return {
      body: document.body.innerText,
      footer: foot instanceof HTMLElement ? foot.innerText : '',
      links: [...(foot?.querySelectorAll('a') ?? [])].map((a) => ({
        href: a.getAttribute('href') ?? '',
        text: a.textContent,
      })),
    }
  })
}
const count = (text: string, word: string) => text.split(word).length - 1

test('BA-1, MK-3, MK-4, DS-1: outside the office page each street name appears at most once, in the footer, under which one link leads to the office page', async ({
  page,
  product,
}) => {
  const pages = builtPages().filter((p) => !isOffice(p))
  expect(pages.filter((p) => p.startsWith('/en/')).length).toBeGreaterThan(10)
  expect(pages.filter((p) => langOf(p) === 'fa').length).toBeGreaterThan(10)
  for (const lang of ['ar', 'tg'] as const)
    expect(pages.filter((p) => langOf(p) === lang).length, lang).toBeGreaterThan(5)
  for (const path of pages) {
    const lang = langOf(path)
    await page.goto(`${product.url}${path}`)
    const seen = await read(page)
    for (const street of STREETS) {
      const n = count(seen.body, street)
      expect(n, `${path} ${street}`).toBeLessThanOrEqual(1)
      expect(count(seen.footer, street), `${path} ${street} in the footer`).toBe(n)
    }
    expect(seen.footer, path).toContain(config.office.address[lang])
    expect(seen.links, path).toContainEqual({
      href: paths.office(lang),
      text: places(lang).about.officeLink,
    })
  }
})

test('BA-2, DS-2, DS-13: the office page gives the full address once, beside the map; its footer has no address and no office link', async ({
  page,
  product,
}) => {
  for (const lang of ['fa', 'en'] as const) {
    await page.goto(`${product.url}${paths.office(lang)}`)
    const seen = await read(page)
    expect(count(seen.body, config.office.address[lang]), lang).toBe(1)
    await expect(page.locator('.facts dd').first()).toHaveText(config.office.address[lang])
    expect(seen.footer).not.toContain(config.office.address[lang])
    // the site column keeps its "Office" entry; the address link under the address is gone
    expect(seen.links.map((l) => l.text)).not.toContain(places(lang).about.officeLink)
    await expect(page.locator('h1')).toHaveText(dict(lang).nav.office)
    expect(await page.locator('h1 small').count()).toBe(0)
  }
})

test('DS-15, DS-16: the built office page ends with the two photographs, front then panel; each served variant is in budget', async ({
  page,
  product,
}) => {
  for (const lang of ['fa', 'en'] as const) {
    await page.goto(`${product.url}${paths.office(lang)}`)
    const last = page.locator('main .sheet > :last-child')
    await expect(last.locator('h2')).toHaveText(places(lang).office.look)
    const figures = last.locator('figure')
    await expect(figures).toHaveCount(2)
    await expect(figures.nth(0)).toHaveClass(/shot--front/)
    await expect(figures.nth(1)).toHaveClass(/shot--panel/)
    for (const img of await last.locator('img').all()) {
      await expect(img).toHaveAttribute('loading', 'lazy')
      await expect(img).toHaveAttribute('width', /\d+/)
      await expect(img).toHaveAttribute('height', /\d+/)
    }
  }
  const avif = (name: string) =>
    page.evaluate(
      (n) =>
        [...document.querySelectorAll('source[type="image/avif"]')]
          .flatMap((s) => (s.getAttribute('srcset') ?? '').split(', '))
          .find((c) => c.includes(n))
          ?.split(' ')[0] ?? '',
      name,
    )
  const front = await avif('slot_3-900')
  const panel = await avif('slot_4-492')
  const size = async (url: string) => (await page.request.get(`${product.url}${url}`)).body()
  expect((await size(front)).length).toBeLessThanOrEqual(35_000)
  expect((await size(panel)).length).toBeLessThanOrEqual(12_000)
})

test('BA-4, MK-1, MK-7, DS-11: no built page holds the retired words; home has no photograph slot and its office parts no street', async ({
  page,
  product,
}) => {
  const root = publicRoot()
  for (const path of builtPages()) {
    const file = join(root, path.endsWith('/') ? `${path}index.html` : path)
    const html = readFileSync(file, 'utf8').replace(/&#x27;/g, "'")
    for (const word of RETIRED) expect(html, `${path}: ${word}`).not.toContain(word)
  }
  for (const lang of ['fa', 'en'] as const) {
    await page.goto(`${product.url}${paths.home(lang)}`)
    await expect(page.locator('.slot-photo, .shot, #h-look')).toHaveCount(0)
    const strip = page.locator('section[aria-labelledby="h-office"]')
    await expect(strip.locator('img, picture, .chip')).toHaveCount(0)
    await expect(strip.locator(`a[href="${paths.office(lang)}"]`)).toHaveText(
      places(lang).about.officeLink,
    )
  }
})

// BA-4: the first viewport of each key page still holds a book control and the office number.
// Gap, not made by cr-2: the booking page at 360 px shows no number in its first screen, in the
// product as in mockups/booking.*.html (the number is under the form). Raised as
// build/cr-2/change-requests/booking-number-first-screen.md; until it is decided, that one case
// checks the book control only.
const KEY = (lang: Lang) => [
  paths.home(lang),
  paths.about(lang),
  paths.area(lang, 'strabismus'),
  `${paths.area(lang, 'strabismus')}children/`,
  paths.office(lang),
  paths.booking(lang),
]
for (const [width, height] of [
  [360, 640],
  [768, 1024],
  [1024, 768],
  [1280, 800],
] as const)
  test(`BA-4: at ${String(width)} px the first viewport of home, about, an area, a topic, office and booking holds a book control and the number as digits`, async ({
    page,
    product,
  }) => {
    await page.setViewportSize({ width, height })
    for (const lang of ['fa', 'en'] as const)
      for (const path of KEY(lang)) {
        await page.goto(`${product.url}${path}`)
        await page.evaluate(() => document.fonts.ready)
        await page.waitForTimeout(700)
        const found = await page.evaluate(
          ({ number, booking }) => {
            const inView = (el: Element) => {
              const r = el.getBoundingClientRect()
              const s = getComputedStyle(el)
              return (
                r.width > 0 &&
                r.top >= 0 &&
                r.bottom <= innerHeight &&
                s.visibility !== 'hidden' &&
                Number(s.opacity) > 0
              )
            }
            const book = [
              ...document.querySelectorAll(
                `a[href^="${booking}"], a[href^="#s-"], [data-form-region="booking"] label.slot`,
              ),
            ].some(inView)
            const digits = [...document.querySelectorAll('a[href^="tel:"], .bar__num')].some(
              (el) => el.textContent.includes(number) && inView(el),
            )
            return { book, digits }
          },
          { number: formatPhone(config.office.phone, lang), booking: paths.booking(lang) },
        )
        const gap = width === 360 && path === paths.booking(lang)
        expect(found, `${path} at ${String(width)}`).toEqual({ book: true, digits: !gap })
      }
  })
