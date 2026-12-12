// cr-2-1 and cr-2-4a: the address once per page, and the "own site" line gone, in fa and en.
// Requirements: R4, BA-1, BA-2, BA-3, BA-4, MK-1, MK-3, MK-4, DS-1, DS-2, DS-10 to DS-13, DS-22.
import { expect, test } from '@playwright/test'
import {
  LANGS,
  RETIRED_CR2,
  STREETS,
  bookVisit,
  count,
  pageSource,
  prefix,
  s,
  sitemapPaths,
} from './cr2-support.js'

const LINK_TEXT = { fa: 'نشانی، نقشه و مسیر', en: 'Address, map and directions' }
const OFFICE_PATH = { fa: '/office/', en: '/en/office/' }
// Pages whose body carries the address and whose footer therefore leaves it out.
const BODY_ADDRESS = /\/office\/$|\/booking\/done\//

for (const lang of LANGS) {
  test(`cr-2-4a BA-1 MK-3 MK-4 R4: each street name appears at most once, in the footer, on every public page (${lang})`, async ({
    page,
    request,
  }) => {
    const pages = (await sitemapPaths(request))[lang].filter((p) => !BODY_ADDRESS.test(p))
    // The sitemap lists pages with an address in them: home, about, areas, topics, articles,
    // questions, privacy and abroad. The booking and check pages are not in it.
    for (const extra of ['/booking/', '/check/']) pages.push(`${prefix(lang)}${extra}`)
    expect(pages.length).toBeGreaterThan(20)
    for (const url of pages) {
      const { visible } = await pageSource(page, url)
      const footer = await page.getByRole('contentinfo').innerText()
      for (const street of STREETS[lang]) {
        expect(
          count(visible, street),
          `${url}: ${s(street)} in the visible text`,
        ).toBeLessThanOrEqual(1)
        // Whatever mention there is lies in the footer, not the body.
        expect(count(visible, street), `${url}: ${s(street)} total vs footer`).toBe(
          count(footer, street),
        )
      }
      const link = page.getByRole('contentinfo').getByRole('link', { name: LINK_TEXT[lang] })
      await expect(link, `${url}: the footer link`).toHaveCount(1)
      await expect(link).toHaveAttribute('href', OFFICE_PATH[lang])
    }
  })

  test(`cr-2-4a BA-4 DS-10 DS-11 DS-12: home, about, an area, a topic and abroad name no street in the body (${lang})`, async ({
    page,
  }) => {
    for (const path of ['/', '/about/', '/eyelids/', '/orbit/thyroid-eye-disease/', '/abroad/']) {
      await page.goto(`${prefix(lang)}${path}`)
      const main = page.getByRole('main')
      const body = await main.innerText()
      for (const street of STREETS[lang]) {
        expect(count(body, street), `${path}: ${s(street)} in main`).toBe(0)
      }
      // Days and hours and a way to the office page stay in the page.
      await expect(page.locator('body')).toContainText(lang === 'fa' ? 'شنبه' : 'Saturday')
      await expect(page.locator(`a[href="${OFFICE_PATH[lang]}"]`).first()).toBeAttached()
    }
  })

  test(`cr-2-4a BA-2 DS-13 MK-6 R14: the office page gives the full address once, in the block beside the map, and its footer none (${lang})`, async ({
    page,
  }) => {
    await page.goto(OFFICE_PATH[lang])
    const footer = page.getByRole('contentinfo')
    for (const street of STREETS[lang]) await expect(footer).not.toContainText(street)
    // No link to itself in the footer.
    await expect(footer.getByRole('link', { name: LINK_TEXT[lang] })).toHaveCount(0)
    // The page heading is the page's name alone.
    const h1 = page.getByRole('heading', { level: 1 })
    await expect(h1).toHaveCount(1)
    for (const street of STREETS[lang]) await expect(h1).not.toContainText(street)
    const heading = await h1.innerText()
    expect(heading.trim().split('\n')).toHaveLength(1)
    const { visible } = await pageSource(page, OFFICE_PATH[lang])
    const full =
      lang === 'fa'
        ? /ایران، تهران، خیابان شریعتی، بین ظفر و میرداماد/g
        : /Unit 4, 2nd floor, No\. 58, Ziba St/g
    expect(count(visible, full), 'the full address, once').toBe(1)
    const addressBlock = page.locator('main').getByText(full)
    await expect(addressBlock).toHaveCount(1)
    // The old "east side of Shariati St" wording is gone; the directions open with the south side.
    await expect(page.locator('main')).toContainText(lang === 'fa' ? 'ضلع جنوبی' : 'south side')
  })

  test(`cr-2-4a BA-3 DS-2 DS-22 R22: a booking confirmation shows the address once, in the ticket, and a footer with the link and no address (${lang})`, async ({
    page,
  }) => {
    const time = lang === 'fa' ? '16:30' : '16:45'
    await bookVisit(page, lang, {
      time,
      phone: `0912 ${String(Date.now()).slice(-3)} ${s(Math.floor(1000 + Math.random() * 8999))}`,
    })
    const main = page.getByRole('main')
    const footer = page.getByRole('contentinfo')
    const body = await page.locator('body').innerText()
    for (const street of STREETS[lang]) {
      expect(count(body, street), `${s(street)} on the confirmation`).toBe(1)
      await expect(footer).not.toContainText(street)
    }
    await expect(main).toContainText(lang === 'fa' ? 'خیابان شریعتی' : 'Ziba St')
    await expect(footer.getByRole('link', { name: LINK_TEXT[lang] })).toHaveAttribute(
      'href',
      OFFICE_PATH[lang],
    )
  })

  test(`cr-2-1 MK-1: no page names the retired "own site" line, nor the retired cr-2 words, in its text, markup or structured data (${lang})`, async ({
    page,
    request,
  }) => {
    const pages = (await sitemapPaths(request))[lang]
    for (const url of pages) {
      const { html, visible } = await pageSource(page, url)
      for (const word of RETIRED_CR2) {
        expect(html, `${url}: markup has «${word}»`).not.toContain(word)
        expect(visible, `${url}: text has «${word}»`).not.toContain(word)
      }
    }
  })
}

const FIRST_VIEWPORT_PAGES = [
  '/',
  '/about/',
  '/eyelids/',
  '/orbit/thyroid-eye-disease/',
  '/office/',
  '/booking/',
]

for (const width of [360, 768, 1024, 1280]) {
  for (const path of FIRST_VIEWPORT_PAGES) {
    test(`cr-2-4a BA-4 R4: at ${s(width)} px the first viewport of ${path} holds the office number as digits and a book control`, async ({
      page,
    }) => {
      // Bug cr-2-sit1-functional-1: the booking page has no number in the first viewport at 360 px.
      // Expected to fail until it is fixed; the annotation flips to a failure when it is.
      test.fail(width === 360 && path === '/booking/', 'cr-2-sit1-functional-1')
      const height = width < 768 ? 640 : 800
      await page.setViewportSize({ width, height })
      for (const lang of LANGS) {
        await page.goto(`${prefix(lang)}${path}`)
        const phones = await page.locator('a[href^="tel:"]').evaluateAll(
          (els, h) =>
            els
              .filter((e) => {
                const r = e.getBoundingClientRect()
                return r.width > 0 && r.top < h && r.bottom > 0
              })
              .map((e) => e.textContent),
          height,
        )
        expect(
          phones.some((t) => /[\d\u06f0-\u06f9]{3}/.test(t)),
          `${lang}${path} @${s(width)}: the office number as digits in the first viewport`,
        ).toBe(true)
        if (path !== '/booking/') {
          // The booking pages themselves are the way to book (R4).
          const book = await page.locator(`a[href="${prefix(lang)}/booking/"]`).evaluateAll(
            (els, h) =>
              els.some((e) => {
                const r = e.getBoundingClientRect()
                return r.width > 0 && r.height > 0 && r.top < h && r.bottom > 0
              }),
            height,
          )
          expect(book, `${lang}${path} @${s(width)}: a book control in the first viewport`).toBe(
            true,
          )
        }
      }
    })
  }
}

for (const width of [320, 360, 390, 393, 412]) {
  test(`cr-2 scope criterion 2: no sideways scrolling at ${String(width)} px on the home, booking and office pages`, async ({
    page,
  }) => {
    // At 390 and 393 px /en/booking/ scrolls 1 to 3 px sideways: bug cr-2-sit1-mobile-1 (found with
    // device emulation; checked here in plain Chromium). Expected to fail while it stands.
    test.fail(width === 393 || width === 390, 'cr-2-sit1-mobile-1')
    await page.setViewportSize({ width, height: 800 })
    for (const lang of LANGS) {
      for (const path of ['/booking/', '/office/', '/']) {
        await page.goto(`${prefix(lang)}${path}`)
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        )
        expect(overflow, `${lang}${path} @${String(width)}`).toBeLessThanOrEqual(0)
      }
    }
  })
}
