// cr-4-10 regression (cr-4-T11): the optometrist line on the office page. BA-35, MK-29, DS-43: in "At the office",
// directly under the services list, the configured line word for word in the page's language, then the office
// number as a `tel:` link in digits; no heading, no drawing, no name while unset; named in a test configuration
// when `office.optometrist.line_named` is set; and nowhere else (not in the menu, the footer, a title, a
// description, a heading, structured data, the home page, a booking or request reason).
import { expect, test, type Page } from '@playwright/test'
import { allSitemapPaths, fold } from './cr3-support.js'
import { at, fact, shippedConfig, startScratchSite, text, type ScratchSite } from './cr4-scratch.js'
import { CLANGS, lp, must, type CLang } from './cr4-support.js'

/** Words that name the optometrist in each language (the configured line uses them). */
const WORD: Record<CLang, RegExp> = {
  fa: /بینایی‌سنج|اپتومتریست/,
  en: /optometrist/i,
  ar: /أخصائي البصريات|أخصائية البصريات/,
  tg: /оптометрист/i,
}
/** (cr-8; MK-46, DS-71) The only words of the booking page that may name the optometrist. */
const CR8_BOOKING_WORDS = [
  'این معاینه‌ها را بینایی‌سنج مطب انجام می‌دهد و اگر لازم باشد، دکتر فردوسی هم شما را می‌بیند.',
  'انتخاب زمان با بینایی‌سنج',
  'پزشک یا بینایی‌سنج دیگری مرا فرستاده است',
  'These examinations are done by the office’s optometrist, and Dr Ferdousi also sees you if needed.',
  'Choose a time with the optometrist',
  'Another doctor or optometrist sent me',
  'نام پزشک یا بینایی‌سنج',
]

const ANY = new RegExp(
  Object.values(WORD)
    .map((r) => r.source)
    .join('|'),
  'i',
)

const servicesColumn = (page: Page) =>
  page.locator('#h-services').locator('xpath=ancestor::div[contains(@class,"stack")][1]')

for (const lang of CLANGS) {
  test(`BA-35, MK-29, DS-43 ${lang}: the office page shows the configured line under the services list, then the office number as a call link, with no heading or drawing of its own`, async ({
    page,
  }) => {
    const line = text('office.optometrist.line', lang)
    const phone = String(fact('office.phone'))
    await page.goto(`${lp(lang)}/office/`)
    const column = servicesColumn(page)
    const para = column.locator('p', { hasText: line.slice(0, 40) })
    await expect(para).toHaveCount(1)
    expect(fold(await para.innerText())).toBe(fold(line))
    // Under the services list, before the call link.
    const list = column.locator('ul.services')
    const call = column.locator('a[href^="tel:"]')
    await expect(call).toHaveAttribute('href', `tel:${phone}`)
    const [l, p, c] = await Promise.all([
      list.boundingBox(),
      para.boundingBox(),
      call.boundingBox(),
    ])
    expect(must(l, 'list').y + must(l, 'list').height).toBeLessThanOrEqual(must(p, 'line').y + 1)
    expect(must(p, 'line').y + must(p, 'line').height).toBeLessThanOrEqual(must(c, 'call').y + 1)
    // The number as digits, in the page's script.
    expect((await call.innerText()).replace(/[^\d۰-۹٠-٩]/g, '').length).toBeGreaterThanOrEqual(10)
    // No heading, drawing or name of its own.
    await expect(para.locator('xpath=self::*[starts-with(local-name(),"h")]')).toHaveCount(0)
    await expect(para.locator('svg')).toHaveCount(0)
    expect(at(shippedConfig(), 'office.optometrist.line_named.value')).toBeNull()
  })

  test(`MK-29, DS-43 ${lang}: the home page, menu, footer, titles, headings and structured data never name the optometrist`, async ({
    request,
  }) => {
    const home = await (await request.get(`${lp(lang)}/`)).text()
    expect(home, 'the home page').not.toMatch(ANY)
    for (const area of [
      'strabismus',
      'eyelids',
      'tear-ducts',
      'orbit',
      'cataract-lasik-glaucoma',
    ]) {
      const html = await (await request.get(`${lp(lang)}/${area}/`)).text()
      expect(html, `${area} area page`).not.toMatch(ANY)
    }
    // The booking page and the request form's reasons.
    for (const path of [`${lp(lang)}/booking/`, `${lp(lang)}/abroad/`]) {
      let html = await (await request.get(path)).text()
      // (cr-8) MK-46 and DS-71 put the routine-visit line and the "who sent you" entry on the
      // booking page, word for word; anything else naming the optometrist there still fails.
      for (const words of CR8_BOOKING_WORDS) html = html.replaceAll(words, '')
      expect(html, path).not.toMatch(ANY)
    }
  })
}

test('MK-29: no page of the sitemap names the optometrist in its title, description, headings, menu, footer or structured data, apart from the office page`s own line', async ({
  request,
}) => {
  test.setTimeout(240_000)
  const bad: string[] = []
  for (const path of await allSitemapPaths(request)) {
    const html = await (await request.get(path)).text()
    const parts = {
      title: /<title>(.*?)<\/title>/s.exec(html)?.[1] ?? '',
      description: /<meta name="description" content="([^"]*)"/.exec(html)?.[1] ?? '',
      headings: (html.match(/<h[1-6][^>]*>.*?<\/h[1-6]>/gs) ?? []).join(' '),
      menu: /<details class="menu".*?<\/details>/s.exec(html)?.[0] ?? '',
      footer: html.slice(html.indexOf('<footer')),
      data: (html.match(/<script type="application\/ld\+json">.*?<\/script>/gs) ?? []).join(' '),
    }
    for (const [name, value] of Object.entries(parts)) {
      if (ANY.test(value)) bad.push(`${path}: ${name}`)
    }
  }
  expect(bad).toEqual([])
})

test.describe('BA-35 with the optometrist named, in a test configuration', () => {
  test.describe.configure({ mode: 'serial' })
  let site: ScratchSite
  const NAMED: Record<CLang, string> = {
    fa: 'نمونه، بینایی‌سنج مطب، در معاینه‌ها به دکتر فردوسی کمک می‌کند. برای پرسش با مطب تماس بگیرید.',
    en: "Sample Name, the office's optometrist, assists Dr Ferdousi in examinations. To ask, phone the office.",
    ar: 'نموذج، أخصائي البصريات في العيادة، يساعد الدكتور فردوسي في الفحوص. للسؤال اتصل بالعيادة.',
    tg: 'Намуна, оптометристи кабинет, дар муоинаҳо ба духтур Фирдавсӣ кӯмак мекунад. Барои пурсидан занг занед.',
  }
  test.beforeAll(async () => {
    test.setTimeout(240_000)
    site = await startScratchSite((tree) => {
      const office = tree.office as { optometrist: { line_named: { value: unknown } } }
      office.optometrist.line_named.value = NAMED
    }, 3)
  })
  test.afterAll(async () => {
    await site.stop()
  })

  for (const lang of CLANGS) {
    test(`BA-35 ${lang}: the named line shows instead of the unnamed one, and the name stays off the home page`, async ({
      browser,
    }) => {
      const ctx = await browser.newContext({ baseURL: site.base, locale: 'fa' })
      try {
        const page = await ctx.newPage()
        await page.goto(`${lp(lang)}/office/`)
        const column = servicesColumn(page)
        await expect(column.locator('p', { hasText: NAMED[lang].slice(0, 20) })).toHaveCount(1)
        expect(fold(await column.innerText())).not.toContain(
          fold(text('office.optometrist.line', lang)),
        )
        await expect(column.locator('a[href^="tel:"]')).toBeVisible()
        await page.goto(`${lp(lang)}/`)
        expect(await page.content()).not.toContain(NAMED[lang].slice(0, 20))
      } finally {
        await ctx.close()
      }
    })
  }
})
