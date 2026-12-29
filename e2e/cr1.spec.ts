// Change request cr-1: each item of changes/cr-1/request.md, as a patient sees it, in both
// languages. Test names carry the item (cr-1-N) and the requirement numbers of business-plan.md.
import { expect, test, type Page } from '@playwright/test'
import { profileLinks } from './profile-links.js'
import { fillName } from './names.js'

const RETIRED = [
  'ساختمان پزشکان مینا',
  'مترو',
  'metro station',
  'گوگل مپس',
  'پیش از سفر',
  'Before you travel',
  'جراح و متخصص چشم',
]
// An Iranian mobile number (09xx xxx xxxx, +989xx, 00989xx), in Latin or Persian/Arabic digits,
// with spaces or dashes between the digits. The clinic's configured number is a Tehran landline;
// the booking form's example (0912 000 1234, middle group 000) is a placeholder, not a number.
const MOBILE = /(?<!\d)(?:\+98|0098|0)[\s-]*9(?![\s-]*\d{2}[\s-]*000)(?:[\s-]*\d){9}(?!\d)/
const latinDigits = (t: string) =>
  t
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
const PAGES = {
  fa: [
    '/',
    '/about/',
    '/office/',
    '/abroad/',
    '/eyelids/',
    '/orbit/',
    '/cataract-lasik-glaucoma/',
    '/articles/office-visit/',
    '/questions/',
    '/booking/',
    '/privacy/',
  ],
  en: [
    '/en/',
    '/en/about/',
    '/en/office/',
    '/en/abroad/',
    '/en/eyelids/',
    '/en/orbit/',
    '/en/cataract-lasik-glaucoma/',
    '/en/articles/office-visit/',
    '/en/questions/',
    '/en/booking/',
    '/en/privacy/',
  ],
}
const text = async (page: Page, url: string) => {
  const res = await page.goto(url)
  expect(res?.status(), url).toBe(200)
  return (await page.content()) + '\n' + (await page.locator('body').innerText())
}

test('cr-1-3 R1: the title is ophthalmic surgeon and oculoplastic specialist, with the fellowship (fa)', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.getByText('جراح و فوق‌تخصص چشم').first()).toBeVisible()
  await expect(page).toHaveTitle(/فوق‌تخصص چشم/)
  await page.goto('/about/')
  await expect(page.locator('body')).toContainText('فلوشیپ')
})

test('cr-1-3 R1: the title and fellowship in English', async ({ page }) => {
  await page.goto('/en/')
  await expect(
    page.getByText('Ophthalmic surgeon and oculoplastic specialist').first(),
  ).toBeVisible()
  await expect(page).toHaveTitle(/Ophthalmic surgeon and oculoplastic specialist/)
  await page.goto('/en/about/')
  await expect(page.locator('body')).toContainText('Orbit & Plastic Fellowship')
})

test('cr-1-3 cr-1-4 cr-1-5 cr-1-8 cr-1-9 cr-1-11: no retired fact on any public page', async ({
  page,
}) => {
  for (const url of [...PAGES.fa, ...PAGES.en]) {
    const body = await text(page, url)
    for (const fact of RETIRED) {
      // (cr-11-33) The metro came back to the office page, and to no other.
      if (/^(مترو|metro)/i.test(fact) && url.endsWith('/office/')) continue
      expect(body, `${url} still has ${fact}`).not.toContain(fact)
    }
    expect(latinDigits(body), `${url} shows a mobile number`).not.toMatch(MOBILE)
  }
  for (const url of ['/sitemap.xml', '/robots.txt']) {
    const res = await page.request.get(url)
    expect(res.status()).toBe(200)
    expect(await res.text()).not.toContain('REPLACE-ME')
  }
})

test('cr-1-8 R5: one office phone number in the header, footer and structured data', async ({
  page,
}) => {
  await page.goto('/office/')
  await expect(page.locator('a[href^="tel:"]').first()).toBeVisible()
  const tels = new Set(
    await page.locator('a[href^="tel:"]').evaluateAll((a) => a.map((x) => x.getAttribute('href'))),
  )
  expect([...tels]).toEqual(['tel:+982122845812'])
  const ld = await page.locator('script[type="application/ld+json"]').allTextContents()
  const phones = new Set(ld.join('').match(/"telephone":"[^"]*"/g))
  expect([...phones]).toEqual(['"telephone":"+982122845812"'])
})

test('cr-1-4 cr-1-5 R5: the address, the directions and the map link say گوگل (fa)', async ({
  page,
}) => {
  await page.goto('/office/')
  const body = page.locator('body')
  await expect(body).toContainText('خیابان شریعتی')
  await expect(page.getByRole('link', { name: 'گوگل', exact: true }).first()).toBeVisible()
  await expect(body).not.toContainText('گوگل مپس')
})

test('cr-1-5, cr-11-33: the English office page says Google Maps and, by the user’s later word, how to come by metro', async ({
  page,
}) => {
  await page.goto('/en/office/')
  await expect(page.getByRole('link', { name: /Google Maps/ }).first()).toBeVisible()
  await expect(page.locator('body')).toContainText(/metro/i)
})

test('cr-1-10 R20a: office hours 16:00 to 19:30 on Saturday, Monday and Wednesday', async ({
  page,
}) => {
  await page.goto('/en/office/')
  const body = page.locator('body')
  for (const day of ['Saturday', 'Monday', 'Wednesday']) await expect(body).toContainText(day)
  await expect(body).toContainText(/16:00?\D+19:30/)
  await expect(body).not.toContainText(/19:00\b(?!\s*\d)/)
})

test('cr-1-10 R20a: the booking grid has 14 times a day, from 16:00 to 19:15 and none at 19:30', async ({
  page,
}) => {
  await page.goto('/en/booking/')
  const day = page.locator('[data-form-region="booking"] label.slot').first()
  await expect(day).toBeAttached()
  const values = await page
    .locator('[data-form-region="booking"] input[name="slot"]')
    .evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))
  expect(values.length).toBeGreaterThan(0)
  const byDay = new Map<string, string[]>()
  for (const v of values) {
    const [d = '', t = ''] = v.split('T')
    byDay.set(d, [...(byDay.get(d) ?? []), t])
  }
  const full = [...byDay.values()].filter((t) => t.includes('16:00'))
  expect(full.length).toBeGreaterThan(0)
  for (const times of full) {
    expect(times).toHaveLength(14)
    expect(times.at(-1)).toBe('19:15')
  }
  for (const times of byDay.values()) expect(times).not.toContain('19:30')
})

test('cr-1-12 R12a R20a: a visitor books the last time of the day for a cataract, LASIK or glaucoma visit', async ({
  page,
}) => {
  await page.goto('/en/booking/')
  const slots = page.locator('[data-form-region="booking"] label.slot:visible')
  await expect(slots.first()).toBeVisible()
  const last = slots.filter({ hasText: '19:15' }).first()
  await last.click()
  const next = page.locator('[data-continue]')
  if (await next.isVisible()) await next.click()
  const tel = `0912 ${String(Date.now()).slice(-3)} ${String(Math.floor(1000 + Math.random() * 8999))}`
  await fillName(page, 'Regression Tester')
  await page.locator('#b-tel').fill(tel)
  const details = page.locator('#details')
  await details.locator('input[name="child"][value="no"]').check()
  await details.locator('input[name="reason"][value="cataract-lasik-glaucoma"]').check()
  await page.locator('#b-consent').check()
  await page.locator('[data-form-region="booking"] button[type="submit"]').click()
  await expect(page).toHaveURL(/\/booking\/done\//)
  await expect(page.locator('body')).toContainText('19:15')
})

test('cr-1-6 cr-1-7 cr-1-12 R2: five areas in the menu and on the home page, in both languages', async ({
  page,
}) => {
  for (const [url, names] of [
    ['/', ['پلک', 'حدقه', 'آب مروارید']],
    ['/en/', ['eyelid', 'orbit', 'cataract']],
  ] as const) {
    await page.goto(url)
    const links = page.locator(
      'main a[href*="/eyelids/"], main a[href*="/orbit/"], main a[href*="/cataract-lasik-glaucoma/"], main a[href*="/strabismus/"], main a[href*="/tear-ducts/"]',
    )
    const hrefs = new Set(
      await links.evaluateAll((a) =>
        a.map((x) => (x as HTMLAnchorElement).pathname.replace(/^\/en/, '')),
      ),
    )
    expect([...hrefs].sort()).toEqual([
      '/cataract-lasik-glaucoma/',
      '/eyelids/',
      '/orbit/',
      '/strabismus/',
      '/tear-ducts/',
    ])
    const body = (await page.locator('body').innerText()).toLowerCase()
    for (const n of names) expect(body).toContain(n.toLowerCase())
  }
})

test('cr-1-6: the eyelid area covers all eyelid diseases and surgery (fa and en)', async ({
  page,
}) => {
  await page.goto('/eyelids/')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('بیماری')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('جراحی پلک')
  await page.goto('/en/eyelids/')
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/eyelid/i)
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/conditions/i)
})

test('cr-1-7: the orbit area covers orbital diseases, proptosis, tumours and fractures, with its own fracture page', async ({
  page,
}) => {
  await page.goto('/orbit/')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('بیماری')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('حدقه')
  const body = page.locator('body')
  await expect(body).toContainText('تومور')
  await expect(body).toContainText('شکستگی')
  const res = await page.goto('/orbit/orbital-fracture/')
  expect(res?.status()).toBe(200)
  const en = await page.goto('/en/orbit/orbital-fracture/')
  expect(en?.status()).toBe(200)
})

test('cr-1-12: cataract, LASIK/PRK and glaucoma pages exist in both languages', async ({
  page,
}) => {
  for (const base of ['', '/en']) {
    for (const p of [
      '/cataract-lasik-glaucoma/',
      '/cataract-lasik-glaucoma/cataract/',
      // stopgap cr-6 (cr-6-T6 folded into cr-6-T7): LASIK/PRK moved under laser-vision (cr-6-4);
      // the old address answers 308 (backend) and is followed here.
      '/cataract-lasik-glaucoma/lasik-prk/',
      '/laser-vision/lasik-prk/',
      '/cataract-lasik-glaucoma/glaucoma/',
    ]) {
      const res = await page.goto(base + p)
      expect(res?.status(), base + p).toBe(200)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    }
  }
})

test('cr-1-13 R14a: the office lists glasses, contact lenses and Botox (fa and en)', async ({
  page,
}) => {
  await page.goto('/office/')
  for (const s of ['تجویز عینک', 'لنز تماسی', 'بوتاکس'])
    await expect(page.locator('body')).toContainText(s)
  await page.goto('/en/office/')
  for (const s of [/glasses/i, /contact lenses/i, /botox/i])
    await expect(page.locator('body')).toContainText(s)
})

test('cr-1-14: the configured profile links are in the footer and on the about page, sample ones are not', async ({
  page,
}) => {
  for (const url of ['/', '/about/', '/en/about/']) {
    await page.goto(url)
    await expect(page.locator('footer')).toBeVisible()
    await expect(page.locator('a[href*="REPLACE-ME"]')).toHaveCount(0)
    for (const { kind, host, href } of profileLinks()) {
      if (href === null) {
        await expect(page.locator(`a[href*="${host}"]`), kind).toHaveCount(0)
        continue
      }
      await expect(page.locator(`footer a[href="${href}"]`).first(), kind).toBeAttached()
      if (url.endsWith('/about/'))
        await expect(page.locator(`main a[href="${href}"]`).first(), kind).toBeAttached()
    }
  }
})

test('cr-1-14 SEO: the placeholder LinkedIn address never reaches the structured data', async ({
  page,
}) => {
  for (const url of ['/', '/en/', '/about/']) {
    await page.goto(url)
    const ld = (await page.locator('script[type="application/ld+json"]').allTextContents()).join('')
    expect(ld).not.toContain('REPLACE-ME')
    for (const { host, href, inSameAs } of profileLinks()) {
      if (inSameAs) expect(ld).toContain(href)
      else expect(ld).not.toContain(host)
    }
  }
})

test('cr-1-11 R15: the abroad page has no travel-preparation section, and still offers the request form', async ({
  page,
}) => {
  for (const [url, gone] of [
    ['/abroad/', 'پیش از سفر'],
    ['/en/abroad/', 'Before you travel'],
  ] as const) {
    await page.goto(url)
    await expect(page.getByRole('heading', { name: gone })).toHaveCount(0)
    await expect(page.locator('[data-form-region="abroad"]')).toBeAttached()
  }
})

test('cr-1-2: the home and about pages say his surgery serves both how the eyes work and how they look', async ({
  page,
}) => {
  await page.goto('/en/about/')
  await expect(page.locator('body')).toContainText(/appear|look/i)
  await expect(page.locator('body')).toContainText(/function|work|sight|vision/i)
  await page.goto('/about/')
  await expect(page.locator('body')).toContainText(/ظاهر|زیبایی|ریخت/)
})

for (const size of [
  { width: 360, height: 740 },
  { width: 1280, height: 800 },
]) {
  test(`cr-1-3 cr-1-12 layout at ${String(size.width)} px: no sideways scroll on home, office and booking in both languages`, async ({
    page,
  }) => {
    await page.setViewportSize(size)
    for (const url of ['/', '/en/', '/office/', '/en/office/', '/booking/', '/en/booking/']) {
      await page.goto(url)
      const over = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      expect(over, `${url} at ${String(size.width)}`).toBeLessThanOrEqual(0)
    }
  })
}
