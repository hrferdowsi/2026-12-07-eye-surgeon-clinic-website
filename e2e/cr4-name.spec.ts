// cr-4-1 regression: the name in Latin script is Ferdousi everywhere (MK-21). The built pages, head tags,
// structured data, sitemap and alt text of every language carry no "Ferdowsi"; the English home page's title and
// heading and the Physician data read Ferdousi; the Persian, Arabic and Tajik names are unchanged.
import { expect, test } from '@playwright/test'
import { allSitemapPaths } from './cr3-support.js'

const NAMES = {
  fa: 'دکتر احمدعلی فردوسی',
  ar: 'الدكتور أحمد علي فردوسي',
  tg: 'Духтур Аҳмадалӣ Фирдавсӣ',
} as const
const OLD = /ferdowsi/i

test('MK-21: no page of the sitemap, in any language, nor the sitemap, robots file or the 404 page, spells the name Ferdowsi', async ({
  request,
}) => {
  const paths = await allSitemapPaths(request)
  expect(paths.length).toBeGreaterThan(60)
  const extra = [
    '/booking/',
    '/check/',
    '/en/booking/',
    '/en/check/',
    '/ar/booking/',
    '/tg/check/',
    '/sitemap.xml',
    '/robots.txt',
    '/no-such-page/',
    '/en/no-such-page/',
  ]
  const bad: string[] = []
  for (const p of [...paths, ...extra]) {
    const res = await request.get(p)
    const body = await res.text()
    if (OLD.test(body)) bad.push(`${p}: ${/.{30}ferdowsi.{30}/i.exec(body)?.[0] ?? 'found'}`)
  }
  expect(bad, 'pages that still spell the name Ferdowsi').toEqual([])
})

test('MK-21: the English home page title, heading, sharing tags and image text read Dr Ahmadali Ferdousi', async ({
  page,
}) => {
  await page.goto('/en/')
  await expect(page).toHaveTitle(/^Dr Ahmadali Ferdousi/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dr Ahmadali Ferdousi')
  await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute(
    'content',
    'Dr Ahmadali Ferdousi',
  )
  await expect(page.getByRole('img', { name: /Dr Ahmadali Ferdousi/ }).first()).toBeVisible()
})

test('MK-21: the Physician data names Ahmadali Ferdousi and no alternate name is spelled Ferdowsi', async ({
  page,
}) => {
  await page.goto('/en/')
  const blocks = await page.locator('script[type="application/ld+json"]').allTextContents()
  type Node = { '@type'?: string; name?: string; alternateName?: string[]; '@graph'?: Node[] }
  const nodes = blocks.flatMap((t) => {
    const j = JSON.parse(t) as Node
    return j['@graph'] ?? [j]
  })
  const physician = nodes.find((j) => j['@type'] === 'Physician')
  expect(physician, 'a Physician block').toBeDefined()
  expect(physician?.name).toMatch(/Ahmadali Ferdousi$/)
  expect(physician?.alternateName ?? []).not.toContainEqual(expect.stringMatching(OLD))
  expect(physician?.alternateName).toEqual(expect.arrayContaining([NAMES.fa, NAMES.ar, NAMES.tg]))
})

for (const lang of ['fa', 'ar', 'tg'] as const) {
  test(`MK-21 ${lang}: the name in its own script is unchanged on the home page`, async ({
    page,
  }) => {
    await page.goto(lang === 'fa' ? '/' : `/${lang}/`)
    await expect(page.getByRole('heading', { level: 1 })).toContainText(NAMES[lang])
  })
}

test('MK-21: the English about page and the footer say Ferdousi, and the page also writes the hospital spelling Ferdosi', async ({
  page,
}) => {
  await page.goto('/en/about/')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Ferdousi')
  await expect(page.locator('footer')).toContainText('Dr Ahmadali Ferdousi')
  await expect(page.locator('main')).toContainText(/Also written:\s*Ahmad Ali Ferdosi/)
})
