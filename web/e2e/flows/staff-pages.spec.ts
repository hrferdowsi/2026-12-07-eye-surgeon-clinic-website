// W11: the page checks of standards section 8 on every page type as the real server answers it
// (criteria 4 and 9), public pages in both languages and staff pages, with the contract's headers
// (openapi.yaml rules 8 and 9; architecture section 7); and criterion 3's slow-3G check on a
// topic page and the booking page. The `staff` seed scenario, the sample build of the real content.
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { paths, type Lang } from '@clinic/shared'
import type { APIResponse, Browser, BrowserContext, Cookie, Page } from '@playwright/test'
import { REAL_CONTENT } from '../../test/support/content-fixture.js'
import { checkPage } from '../support/page-check.js'
import { expect, test, type Product } from './product.js'
import { signIn } from './staff-steps.js'
import {
  PEOPLE,
  bookingUrl,
  chooseTime,
  fillBooking,
  fillRequest,
  sendBooking,
  sendRequest,
} from './steps.js'

test.use({ scenario: 'staff' })

const LANGS = ['fa', 'en'] as const satisfies readonly Lang[]
const ARTICLE = (
  readdirSync(join(REAL_CONTENT, 'en', 'articles'))
    .filter((f) => f.endsWith('.md'))
    .sort()[0] ?? ''
).replace(/\.md$/, '')
const DATE = '2026-12-14'

type Kind = 'built' | 'dynamic' | 'outcome' | 'staff'

/** The headers every answer carries, and the caching and indexing rules of its kind. */
function expectHeaders(res: APIResponse, kind: Kind, label: string): void {
  const h = res.headers()
  const csp = h['content-security-policy'] ?? ''
  for (const part of [
    "default-src 'none'",
    "img-src 'self'",
    "font-src 'self'",
    "form-action 'self'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ])
    expect(csp, label).toContain(part)
  expect(csp, label).not.toContain("'unsafe-inline'")
  expect(h['referrer-policy'], label).toBe('same-origin')
  expect(h['x-content-type-options'], label).toBe('nosniff')
  const cache = h['cache-control'] ?? ''
  if (kind === 'built') {
    expect(cache, label).toContain('no-cache')
    expect(h.etag, label).toBeTruthy()
  } else expect(cache, label).toContain('no-store')
  if (kind === 'outcome' || kind === 'staff') expect(h['x-robots-tag'], label).toBe('noindex')
}

async function check(
  browser: Browser,
  page: Page,
  product: Product,
  path: string,
  kind: Kind,
  cookies: Cookie[] = [],
): Promise<void> {
  const url = `${product.url}${path}`
  const res = await page.request.get(url, { maxRedirects: 0 })
  expect(res.status(), path).toBe(path.includes('no-such-page') ? 404 : 200)
  expectHeaders(res, kind, path)
  const problems = await checkPage(browser, url, {
    prepare: (p) => p.context().addCookies(cookies),
    // The chosen-time bar waits for a choice by design (design F4, Motion 17), as in the gallery.
    ...(path.endsWith('/booking/') ? { hiddenByDesign: '.sticky-next' } : {}),
  })
  // Chromium logs a document answered 404 as a console error: once per opening of the page
  // (three), and only for the not-found page. Any other 404 still fails.
  const notFound =
    'console: Failed to load resource: the server responded with a status of 404 (Not Found)'
  const own = problems.filter((x) => x === notFound).length
  const expected404 = path.includes('no-such-page') ? 3 : 0
  expect(own, path).toBe(expected404)
  expect(
    problems.filter((x) => x !== notFound),
    path,
  ).toEqual([])
}

const PUBLIC_BUILT = [
  '',
  'about/',
  'office/',
  'strabismus/',
  'strabismus/children/',
  `articles/${ARTICLE}/`,
  'articles/',
  'questions/',
  'privacy/',
  'abroad/',
]

for (const lang of LANGS)
  test(`criteria 4 and 9: every built public page type passes the page checks on the real server, headers included (${lang})`, async ({
    page,
    browser,
    product,
  }) => {
    test.setTimeout(600_000)
    for (const path of PUBLIC_BUILT)
      await check(browser, page, product, paths.site(lang, `/${path}`), 'built')
  })

for (const lang of LANGS)
  test(`criteria 4 and 9: the dynamic and outcome pages pass the page checks on the real server, headers included (${lang})`, async ({
    page,
    browser,
    product,
  }) => {
    test.setTimeout(600_000)
    // GET /request/ answers 303 to the booking page's request form (openapi.yaml); the request
    // form as its own page is the 422 answer, checked in the gallery and in W10's flows.
    for (const path of [paths.booking(lang), paths.check(lang)])
      await check(browser, page, product, path, 'dynamic')
    await check(browser, page, product, paths.site(lang, '/no-such-page/'), 'dynamic')

    const patient = await browser.newContext()
    const p = await patient.newPage()
    await p.goto(bookingUrl(product.url, lang))
    await chooseTime(p, 3)
    await fillBooking(p, PEOPLE[lang])
    await sendBooking(p)
    await p.waitForURL(/\/booking\/done\/[A-Za-z0-9_-]+\/$/)
    const ticket = new URL(p.url()).pathname
    await p.goto(`${product.url}${paths.request(lang)}`)
    await fillRequest(p, lang === 'fa' ? PEOPLE.other : { ...PEOPLE.en, tel: '0912 000 0023' })
    await sendRequest(p)
    await p.waitForURL(/\/request\/done\/[A-Za-z0-9_-]+\/$/)
    const done = new URL(p.url()).pathname
    await patient.close()
    await check(browser, page, product, ticket, 'outcome')
    await check(browser, page, product, done, 'outcome')
  })

/** Signs in in a context of its own and returns the session's cookies. */
async function staffCookies(context: BrowserContext, product: Product): Promise<Cookie[]> {
  const page = await context.newPage()
  await signIn(page, product)
  await expect(page).toHaveURL(/\/staff\/day\/$/)
  const cookies = await context.cookies()
  await page.close()
  return cookies
}

test('criteria 4 and 9: every staff page type passes the page checks on the real server, headers included', async ({
  page,
  browser,
  product,
}) => {
  test.setTimeout(600_000)
  await check(browser, page, product, paths.staff.signIn(), 'staff')
  const own = await browser.newContext()
  const cookies = await staffCookies(own, product)
  await page.context().addCookies(cookies)
  for (const path of [
    paths.staff.today(),
    paths.staff.day(DATE),
    paths.staff.requests(),
    paths.staff.closures(),
    paths.staff.week(),
    paths.staff.newBooking(DATE, '16:15'),
    paths.staff.bookRequest(1),
    paths.staff.cancelBooking(1),
    paths.staff.edit('bookings', 1),
    paths.staff.edit('requests', 1),
    paths.staff.remove('bookings', 1),
    paths.staff.remove('requests', 1),
  ])
    await check(browser, page, product, path, 'staff', cookies)
  await own.close()
})

for (const [label, path, lang] of [
  ['a topic page (fa)', '/strabismus/children/', 'fa'],
  ['a topic page (en)', '/strabismus/children/', 'en'],
  ['the booking page (fa)', '/booking/', 'fa'],
  ['the booking page (en)', '/booking/', 'en'],
] as const)
  test(`criterion 3: on Slow 3G the main text of ${label} is visible within 5 s on the real server`, async ({
    browser,
    product,
  }) => {
    const context = await browser.newContext({ viewport: { width: 360, height: 640 } })
    const page = await context.newPage()
    const cdp = await context.newCDPSession(page)
    await cdp.send('Network.enable')
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 2000,
      downloadThroughput: 50_000,
      uploadThroughput: 50_000,
    })
    const start = Date.now()
    await page.goto(`${product.url}${paths.site(lang, path)}`, { waitUntil: 'commit' })
    await page.waitForFunction(
      () =>
        [document.querySelector('main h1'), document.querySelector('main p')].every((el) => {
          if (el === null) return false
          const r = el.getBoundingClientRect()
          const settled = el.getAnimations().every((a) => a.playState !== 'running')
          return (
            r.width > 0 && r.top < innerHeight && settled && getComputedStyle(el).opacity === '1'
          )
        }),
      undefined,
      { timeout: 5_000, polling: 50 },
    )
    expect(Date.now() - start).toBeLessThan(5_000)
    await context.close()
  })
