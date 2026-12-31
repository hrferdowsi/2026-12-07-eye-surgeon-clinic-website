// cr-11-T136: the language by country, and what is remembered (BA-26 to BA-29, BA-136, BA-137,
// BA-151 with the script, MK-95), on the portal's Worker. It runs in Chromium and in WebKit (the
// two projects of playwright.config.ts). The country is the header the test Worker reads in place
// of Cloudflare's. The languages of `/`'s canonical, hreflang and sitemap, and the DS-33 note, are
// cr4-first-language.spec.ts's; the service worker offline is cr4-service-worker.spec.ts's; BA-151
// without the script is cr11-signin.spec.ts's. The privacy lines of BA-137 and MK-95 wait for
// cr-11-T62.
import { createServer, request as httpRequest, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { rootLanguage } from '../shared/dist/first-language.js'
import {
  BASE,
  SEEDED,
  SEED_PASSWORD,
  assistant,
  clientAddress,
  freeSlot,
  handBackWebPlaces,
  patientWithLogin,
  uiSignIn,
  word,
} from './cr8-support.js'
import { SWITCH_NAME_AR } from './ar.js'
import { fixtureMobile, handBackRequestPlace } from './cr11-support.js'
import { shippedConfig } from './cr4-scratch.js'
import { must } from './cr2-support.js'

test.use({ baseURL: BASE })
test.afterEach(() => {
  handBackWebPlaces()
})

type Lang = 'fa' | 'en' | 'ar' | 'tg'
/** The header that stands for Cloudflare's country (playwright.config.ts). */
const COUNTRY = 'x-test-country'
const HALF_YEAR = 180 * 24 * 60 * 60
const nowSeconds = () => Math.floor(Date.now() / 1000)

interface Opts {
  country?: string | null
  /** The browser's Accept-Language at `/`; '' is a browser with no list. */
  accept?: string
  script?: boolean
  storage?: Awaited<ReturnType<BrowserContext['storageState']>>
  viewport?: { width: number; height: number }
}

/** A browser of its own, from a country, with its own client address. */
async function device(browser: Browser, o: Opts = {}) {
  const context = await browser.newContext({
    baseURL: BASE,
    locale: 'en-US',
    javaScriptEnabled: o.script ?? true,
    // The service worker has tests of its own (below and cr4-service-worker.spec.ts). With it, the
    // page's requests no longer carry the test's country header in WebKit.
    serviceWorkers: 'block',
    ...(o.storage === undefined ? {} : { storageState: o.storage }),
    ...(o.viewport === undefined ? {} : { viewport: o.viewport }),
    extraHTTPHeaders: {
      'X-Forwarded-For': clientAddress(),
      ...(o.country ? { [COUNTRY]: o.country } : {}),
    },
  })
  const { accept } = o
  if (accept !== undefined)
    await context.route(`${BASE}/`, (route) =>
      route.continue({ headers: { ...route.request().headers(), 'accept-language': accept } }),
    )
  return { context, page: await context.newPage() }
}

const langOf = (page: Page) => page.locator('html').getAttribute('lang')

/** Opens `/`; it answers 200 with no redirect. Returns the language of the page shown. */
async function root(page: Page) {
  const res = must(await page.goto('/'), 'an answer for /')
  expect(res.status()).toBe(200)
  expect(res.request().redirectedFrom()).toBeNull()
  expect(new URL(page.url()).pathname).toBe('/')
  return langOf(page)
}

const prefs = async (context: BrowserContext) =>
  (await context.cookies()).find((c) => c.name === 'prefs')

/** Chooses a language in the header's list and waits until the browser holds the choice. WebKit,
 *  as Playwright reports it, gives no response event for the request the page sends as it leaves,
 *  so the cookie is what is waited for. */
async function choose(page: Page, name: string) {
  await page.locator('details.lang > summary').click()
  const link = page.locator('details.lang a[hreflang]').filter({ hasText: name })
  const code = must(await link.getAttribute('hreflang'), 'the language of the link')
  await link.click()
  await expect(page.locator('html')).toHaveAttribute('lang', code)
  await expect.poll(async () => (await prefs(page.context()))?.value.split('.')[1], name).toBe(code)
}

/** Everything a device keeps for the site. */
const kept = async (context: BrowserContext, page: Page) => ({
  cookies: (await context.cookies()).map(({ name, value }) => ({ name, value })),
  local: await page.evaluate(() =>
    Object.keys(localStorage).map((key) => [key, localStorage.getItem(key)]),
  ),
})

// ---------- BA-136, MK-95: every line ----------

const ROOT_ROWS: [country: string | null, accept: string, shows: Lang][] = [
  ['IR', 'en-US', 'fa'],
  ['AF', 'en-US', 'fa'],
  ['IR', '', 'fa'],
  ['TJ', 'ru-RU', 'tg'],
  ['IQ', 'en-US', 'ar'],
  ['MA', 'fr-FR', 'ar'],
  ['DE', 'de-DE', 'en'],
  ['DE', 'fa-IR', 'fa'],
  ['DE', 'en-US,en;q=0.9,fa;q=0.8', 'fa'],
  ['DE', 'en,tg;q=0.5', 'tg'],
  ['DE', 'en,ar;q=0.8,fa;q=0.5', 'fa'],
  ['DE', 'en,ar;q=0.8,tg;q=0.5', 'ar'],
  ['US', '', 'en'],
  [null, '', 'en'],
  [null, 'ar-IQ', 'ar'],
  [null, 'ru-RU', 'en'],
]

for (const [country, accept, shows] of ROOT_ROWS)
  test(`BA-136: from ${country ?? 'an unknown country'} with [${accept}], / shows ${shows}, and the device holds no language`, async ({
    browser,
  }) => {
    const { context, page } = await device(browser, { country, accept })
    expect(await root(page)).toBe(shows)
    expect(await prefs(context)).toBeUndefined()
    await context.close()
  })

test('BA-136: visitors from two countries, one straight after the other, each get their own result', async ({
  browser,
}) => {
  const iraq = await device(browser, { country: 'IQ' })
  const iran = await device(browser, { country: 'IR' })
  expect(await root(iraq.page)).toBe('ar')
  expect(await root(iran.page)).toBe('fa')
  expect(await root(iraq.page)).toBe('ar')
  await iraq.context.close()
  await iran.context.close()
})

test('BA-136, BA-27: /fa/, /en/, /ar/, /tg/ and an English topic page answer in their own language from Iran, Iraq and Germany, also with another language remembered', async ({
  browser,
}) => {
  const paths: [string, Lang][] = [
    ['/fa/', 'fa'],
    ['/en/', 'en'],
    ['/ar/', 'ar'],
    ['/tg/', 'tg'],
    ['/en/strabismus/children/', 'en'],
    ['/office/', 'fa'],
    ['/ar/office/', 'ar'],
  ]
  for (const country of ['IR', 'IQ', 'DE']) {
    const { context, page } = await device(browser, { country })
    await context.addCookies([{ name: 'prefs', value: '1.tg', url: BASE }])
    for (const [path, lang] of paths) {
      const res = must(await page.goto(path), path)
      const at = `${path} from ${country}`
      expect(res.status(), at).toBe(200)
      expect(res.request().redirectedFrom(), at).toBeNull()
      expect(await langOf(page), at).toBe(lang)
    }
    await context.close()
  }
})

test('MK-95: every member of the Arab League gets Arabic whatever the browser lists, and the browser’s name changes nothing', async ({
  request,
}) => {
  const league = 'DZ BH KM DJ EG IQ JO KW LB LY MR MA OM PS QA SA SO SD SY TN AE YE'.split(' ')
  const agents = ['Mozilla/5.0 (compatible; Googlebot/2.1)', 'Mozilla/5.0 Chrome/140.0 Safari/537']
  for (const country of league) {
    for (const agent of agents) {
      const res = await request.get('/', {
        maxRedirects: 0,
        headers: { [COUNTRY]: country, 'accept-language': 'fa-IR', 'user-agent': agent },
      })
      expect(res.status(), country).toBe(200)
      expect(await res.text(), `${country} ${agent}`).toMatch(/<html[^>]*lang="ar"/)
    }
  }
})

test('BA-136: with the browser step switched off in the configuration, Germany with fa-IR gives English', () => {
  // The rule the Worker applies, on an edited configuration; the shipped Worker is built from the
  // shipped one, so this line is not read over HTTP.
  const first = shippedConfig().first_language as {
    countries: { value: Record<'fa' | 'tg' | 'ar', string[]> }
    elsewhere: { value: 'browser' | 'english' }
  }
  const asked = { remembered: null, country: 'DE', acceptLanguage: 'fa-IR' }
  const config = (elsewhere: 'browser' | 'english') => ({
    first_language: { countries: first.countries.value, elsewhere },
  })
  expect(rootLanguage(config(first.elsewhere.value))(asked)).toBe('fa')
  expect(rootLanguage(config('english'))(asked)).toBe('en')
})

test('BA-136: the pages of staff show no country taken from the connection', async ({
  browser,
}) => {
  const { context, page } = await device(browser, { country: 'IQ' })
  await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, '/en')
  await expect(page).toHaveURL(/\/en\/staff\/$/)
  await page.goto('/en/staff/patients/new/')
  // The record's phone starts with Iran's code, whatever country the connection comes from.
  await expect(page.locator('input[name="tel"]')).toHaveValue('')
  await expect(page.locator('input[name="tel_cc"]')).toHaveValue('98')
  await context.close()
})

// ---------- "home" from each language (BA-136, BA-151's task line "the logo and home") ----------

for (const [lang, inner] of [
  ['fa', '/office/'],
  ['en', '/en/office/'],
  ['ar', '/ar/office/'],
  ['tg', '/tg/office/'],
] as const)
  test(`BA-136 (${lang}): the name in the header leads to /${lang}/, from a country of another language, and no link leads to /`, async ({
    browser,
  }) => {
    for (const viewport of [
      { width: 360, height: 640 },
      { width: 1280, height: 800 },
    ]) {
      const { context, page } = await device(browser, {
        country: lang === 'ar' ? 'IR' : 'IQ',
        viewport,
      })
      await page.goto(inner)
      await expect(page.locator('a[href="/"]')).toHaveCount(0)
      await page.getByRole('banner').getByRole('link').filter({ visible: true }).first().click()
      await expect(page).toHaveURL(`${BASE}/${lang}/`)
      expect(await langOf(page)).toBe(lang)
      await context.close()
    }
  })

// ---------- BA-28 as amended: a choice wins over the country ----------

test('BA-28, BA-137: a language chosen in the list is shown at / after the browser is reopened, from any country; without the stored data the country chooses again', async ({
  browser,
}) => {
  for (const [name, lang, country] of [
    ['فارسی', 'fa', 'DE'],
    [SWITCH_NAME_AR, 'ar', 'IR'],
    ['English', 'en', 'IR'],
  ] as const) {
    const first = await device(browser, { country })
    await first.page.goto(lang === 'en' ? '/fa/' : '/en/')
    await choose(first.page, name)
    const storage = await first.context.storageState()
    await first.context.close()

    const again = await device(browser, { country, storage })
    expect(await root(again.page), `${lang} from ${country}`).toBe(lang)
    await again.context.clearCookies()
    expect(await root(again.page), 'cleared').toBe(country === 'IR' ? 'fa' : 'en')
    await again.context.close()
  }
})

// ---------- BA-137: the preference cookie ----------

test('BA-137: a first visit that opens / and five public pages leaves no preference cookie', async ({
  browser,
}) => {
  const { context, page } = await device(browser, { country: 'TJ' })
  expect(await root(page)).toBe('tg')
  for (const path of ['/tg/office/', '/tg/about/', '/tg/booking/', '/en/abroad/', '/privacy/'])
    await page.goto(path)
  expect((await context.cookies()).map((c) => c.name)).toEqual([])
  await context.close()
})

/** Chooses a free time on the booking page and goes on to the details. */
async function toDetails(page: Page): Promise<string> {
  handBackWebPlaces()
  await page.goto('/en/booking/')
  const slot = freeSlot(await page.content())
  const label = page.locator(`label.slot:has(input[value="${slot}"])`)
  while (!(await label.isVisible())) await page.locator('[data-pager="next"]:visible').click()
  await label.click()
  const next = page.locator('[data-continue]')
  if (await next.isVisible()) await next.click()
  return slot
}

const tick = (page: Page) =>
  page.getByRole('checkbox', { name: 'Remember this country and its code on this device' })

/** Books online with this country; the number keeps the country's code. Returns the day booked. */
async function book(page: Page, country: string | null, remember: boolean): Promise<string> {
  let day = ''
  await expect(async () => {
    day = (await toDetails(page)).slice(0, 10)
    await page.locator('#b-first').fill('Sample')
    await page.locator('#b-last').fill(`Lang${word()}`)
    if (country !== null) await page.locator('#b-tel_country').selectOption(country)
    const code = await page.locator('#b-tel_cc').inputValue()
    // A new number at each try: one number holds at most two coming visits.
    const last = (n: number) => String(Math.floor(Math.random() * 10 ** n)).padStart(n, '0')
    const number: Record<string, string> = {
      '98': fixtureMobile(),
      '964': `770 123 ${last(4)}`,
      '1': `416 555 01${last(2)}`,
    }
    await page.locator('#b-tel').fill(must(number[code], `a number for code ${code}`))
    if (await tick(page).isVisible()) await tick(page).setChecked(remember)
    await page.locator('input[name="child"][value="no"]').check()
    await page.locator('input[name="reason"][value="orbit"]').check()
    await page.locator('#b-consent').check()
    await page.locator('[data-form-region="booking"] button[type="submit"]').click()
    await expect(
      page.locator('.ticket__when').or(page.locator('[data-focus="taken"]')),
    ).toBeVisible()
    expect(page.url(), 'the time was still free').toMatch(/\/booking\/done\//)
  }).toPass({ timeout: 90_000 })
  return day
}

/** The phone fields of the booking page and of "Request a call" as they open. */
async function opensWith(page: Page, country: string, code: string, ticked: boolean) {
  await toDetails(page)
  for (const id of ['b', 'r']) {
    if (id === 'r') await page.goto('/en/request/')
    await expect(page.locator(`#${id}-tel_country`), id).toHaveValue(country)
    await expect(page.locator(`#${id}-tel_cc`), id).toHaveValue(code)
    if (ticked) await expect(page.locator(`#${id}-remember_country`), id).toBeChecked()
    else await expect(page.locator(`#${id}-remember_country`), id).not.toBeChecked()
  }
}

test('BA-137: the country is kept only with the tick: Iraq sent without it is forgotten, with it is opened next time, and unticked is forgotten again', async ({
  browser,
}) => {
  test.setTimeout(240_000)
  const { context, page } = await device(browser, { country: 'IR' })
  await toDetails(page)
  await expect(tick(page), 'no tick with Iran').toBeHidden()
  await page.locator('#b-tel_country').selectOption('IQ')
  await expect(tick(page)).toBeVisible()
  await expect(tick(page)).not.toBeChecked()

  await book(page, 'IQ', false)
  expect(await prefs(context)).toBeUndefined()
  await opensWith(page, 'IR', '98', false)

  const day = await book(page, 'IQ', true)
  const cookie = must(await prefs(context), 'the preference cookie')
  expect(cookie.value).toBe('1.-.IQ')
  await opensWith(page, 'IQ', '964', true)

  // No cookie or stored value holds the day of the visit.
  const all = await kept(context, page)
  expect(all.cookies.map((c) => c.name).filter((n) => !['prefs', 'visit'].includes(n))).toEqual([])
  expect(JSON.stringify(all)).not.toContain(day)

  await book(page, null, false)
  expect(await prefs(context)).toBeUndefined()
  await opensWith(page, 'IR', '98', false)
  await context.close()
})

test('BA-137: Canada comes back as Canada, and two fresh browsers with the same choices hold the same content', async ({
  browser,
}) => {
  test.setTimeout(240_000)
  const values: string[] = []
  for (let i = 0; i < 2; i += 1) {
    const { context, page } = await device(browser, { country: 'IR' })
    await page.goto('/fa/')
    await choose(page, 'English')
    await book(page, 'CA', true)
    values.push(must(await prefs(context), 'the preference cookie').value)
    await opensWith(page, 'CA', '1', true)
    await context.close()
  }
  expect(values).toEqual(['1.en.CA', '1.en.CA'])
})

test('BA-137: "Request a call" sent with the tick keeps the country too', async ({ browser }) => {
  const { context, page } = await device(browser)
  await page.goto('/en/request/')
  await page.locator('#r-first').fill('Sample')
  await page.locator('#r-last').fill(`Lang${word()}`)
  await page.locator('#r-tel_country').selectOption('IQ')
  await page.locator('#r-tel').fill('770 123 4567')
  await tick(page).check()
  await page.locator('input[name="reason"][value="orbit"]').check()
  await page.locator('#r-consent').check()
  await page.locator('[data-form-region="request"] button[type="submit"]').click()
  await page.waitForURL(/\/request\/done\//)
  handBackRequestPlace(page.url())
  expect((await prefs(context))?.value).toBe('1.-.IQ')
  await context.close()
})

test('BA-137: the cookie lasts 180 days, counts again from every visit to /, and once it has run out it is not there', async ({
  browser,
}) => {
  const { context, page } = await device(browser, { country: 'IR' })
  await page.goto('/fa/')
  await choose(page, 'English')
  const lasts = async () => must(await prefs(context), 'the cookie').expires - nowSeconds()
  expect(Math.abs((await lasts()) - HALF_YEAR)).toBeLessThan(300)

  // 100 days later: 80 are left. The server keeps nothing, so the clock is the cookie's end.
  const set = (expires: number) =>
    context.addCookies([
      {
        name: 'prefs',
        value: '1.en',
        domain: '127.0.0.1',
        path: '/',
        httpOnly: true,
        sameSite: 'Lax',
        expires,
      },
    ])
  await set(nowSeconds() + 80 * 86_400)
  expect(await root(page)).toBe('en')
  expect(Math.abs((await lasts()) - HALF_YEAR)).toBeLessThan(300)

  // 181 days without a visit: the cookie's end passes with no page opened (a visit would renew
  // it), the browser no longer sends it, and the country chooses. (WebKit still lists an expired
  // cookie to the test, so what the server answers is read instead.)
  const end = nowSeconds() + 2
  await set(end)
  await expect.poll(() => nowSeconds() > end + 1, { timeout: 20_000 }).toBe(true)
  expect(await root(page)).toBe('fa')
  await context.close()
})

test('BA-137: a cookie changed by hand to an unknown language or country is ignored and the pages open as usual', async ({
  browser,
}) => {
  const { context, page } = await device(browser, { country: 'IQ' })
  for (const value of ['1.zz', '1.-.ZZ', '2.en', 'not-a-value', '1.de.IL']) {
    await context.addCookies([{ name: 'prefs', value, url: BASE }])
    expect(await root(page), value).toBe('ar')
    const res = must(await page.goto('/en/request/'), value)
    expect(res.status(), value).toBe(200)
    await expect(page.locator('#r-tel_country'), value).toHaveValue('IR')
  }
  await context.close()
})

test('BA-137: with no cookie coming back, the booking, request, abroad and check forms can be sent', async ({
  browser,
}) => {
  // Playwright cannot switch cookies off, so they are thrown away before each send.
  const { context, page } = await device(browser)
  await expect(async () => {
    await toDetails(page)
    await page.locator('#b-first').fill('Sample')
    await page.locator('#b-last').fill(`Lang${word()}`)
    await page.locator('#b-tel').fill(fixtureMobile())
    await page.locator('input[name="child"][value="no"]').check()
    await page.locator('input[name="reason"][value="orbit"]').check()
    await page.locator('#b-consent').check()
    await context.clearCookies()
    await page.locator('[data-form-region="booking"] button[type="submit"]').click()
    await expect(
      page.locator('.ticket__when').or(page.locator('[data-focus="taken"]')),
    ).toBeVisible()
    expect(page.url()).toMatch(/\/booking\/done\//)
  }).toPass({ timeout: 90_000 })

  for (const form of ['request', 'abroad'] as const) {
    const id = form === 'request' ? 'r' : 'a'
    await page.goto(`/en/${form}/`)
    await page.locator(`#${id}-first`).fill('Sample')
    await page.locator(`#${id}-last`).fill(`Lang${word()}`)
    if (form === 'abroad') await page.locator('#a-country').selectOption('DE')
    if (form === 'abroad') await page.locator('#a-tel_country').selectOption('OM')
    await page.locator(`#${id}-tel`).fill(form === 'abroad' ? '9000 0031' : fixtureMobile())
    await page.locator('input[name="reason"][value="orbit"]').check()
    await page.locator(`#${id}-consent`).check()
    await context.clearCookies()
    await page.locator(`[data-form-region="${form}"] button[type="submit"]`).click()
    await page.waitForURL(/\/request\/done\//)
    handBackRequestPlace(page.url())
  }

  await page.goto('/en/check/')
  await page.locator('#c-ref').fill('00000000')
  await page.locator('#c-tel').fill(fixtureMobile())
  await context.clearCookies()
  const answer = page.waitForResponse((r) => r.request().method() === 'POST')
  await page.locator('[data-form-region="check"] button[type="submit"]').click()
  expect((await answer).status()).toBeLessThan(500)
  await expect(page.getByRole('alert')).toBeVisible()
  await context.close()
})

// ---------- BA-151, with the script ----------

test('BA-151: taking the tick off empties the remembered number and says so; after a reload the sign-in and booking fields are empty, and the preference cookie is untouched', async ({
  browser,
}) => {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  const { context, page } = await device(browser)
  await context.addCookies([{ name: 'prefs', value: '1.en', url: BASE }])
  await uiSignIn(page, p.number, p.password, '/en')
  await expect(page).toHaveURL(/\/en\/portal\/$/)
  await context.clearCookies({ name: 'session' })
  await context.clearCookies({ name: 'number' })
  // Signed in again with the tick, then out, so that the number is what the device remembers.
  await page.goto('/en/sign-in/')
  const user = page.getByLabel('Patient number or email', { exact: true })
  const remember = page.getByRole('checkbox', { name: 'Remember my patient number on this device' })
  await user.fill(p.number)
  await page.getByLabel('Password', { exact: true }).fill(p.password)
  await remember.check()
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page).toHaveURL(/\/en\/portal\/$/)
  await context.clearCookies({ name: 'session' })

  await page.goto('/en/sign-in/')
  await expect(user).toHaveValue(p.number)
  await expect(remember).toBeChecked()
  for (const path of ['/en/sign-in/', '/en/booking/'])
    await expect(
      (await page.goto(path), page.getByRole('button', { name: /forget this number/i })),
    ).toHaveCount(0)

  await page.goto('/en/sign-in/')
  await remember.focus()
  await page.keyboard.press('Space')
  await expect(remember).not.toBeChecked()
  await expect(user).toHaveValue('')
  await expect(
    page.getByRole('status').filter({ hasText: 'removed from this device' }),
  ).toBeVisible()
  await expect(remember).toBeFocused()

  await page.reload()
  await expect(user).toHaveValue('')
  await expect(remember).not.toBeChecked()
  await page.goto('/en/booking/')
  await expect(page.locator('input[name="patient_no"]')).toHaveValue('')
  expect((await prefs(context))?.value).toBe('1.en')
  await context.close()
  await Promise.all([desk.close(), p.actor.close()])
})

// ---------- a slow `/` with the service worker (BA-26, D56) ----------

/** Any free port; or, where E2E_PROXY_PORT narrows the range, that port or the one after it (the
 *  two projects run this test at once). */
async function listenOnProxyPort(server: Server) {
  const first = Number(process.env.E2E_PROXY_PORT ?? '0')
  const ports = first === 0 ? [0] : [first, first + 1]
  for (const port of ports) {
    const listening = await new Promise<boolean>((done) => {
      const busy = () => {
        done(false)
      }
      server.once('error', busy)
      server.listen(port, '127.0.0.1', () => {
        server.off('error', busy)
        done(true)
      })
    })
    if (listening) return
  }
  throw new Error(`no free proxy port from ${String(first)}`)
}

/** Passes every request on to the Worker as from `from.country`; `/` waits `from.ms` first. The
 *  proxy sets the header, so the requests the service worker sends carry it too. */
async function slowProxy(from: {
  country: string
  ms: number
}): Promise<{ url: string; server: Server }> {
  const target = new URL(BASE)
  const server = createServer((req, res) => {
    const pass = () => {
      const onward = httpRequest(
        {
          host: target.hostname,
          port: target.port,
          path: req.url,
          method: req.method,
          headers: { ...req.headers, [COUNTRY]: from.country },
        },
        (answer) => {
          res.writeHead(answer.statusCode ?? 502, answer.headers)
          answer.pipe(res)
        },
      )
      onward.on('error', () => res.destroy())
      req.pipe(onward)
    }
    if (req.url === '/' && from.ms > 0) setTimeout(pass, from.ms).unref()
    else pass()
  })
  await listenOnProxyPort(server)
  return { url: `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`, server }
}

test('BA-26 (D56): when `/` does not answer in 4 s, the page this device had last is shown; answered in time, the new country’s page is', async ({
  browser,
}) => {
  const from = { country: 'IR', ms: 0 }
  const { url, server } = await slowProxy(from)
  const context = await browser.newContext({ baseURL: url, locale: 'en-US' })
  try {
    const page = await context.newPage()
    await page.goto('/')
    expect(await langOf(page)).toBe('fa')
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready
    })
    await expect
      .poll(() => page.evaluate(async () => (await caches.match('/')) !== undefined))
      .toBe(true)
    from.country = 'IQ'
    // Longer than the worker's 4 s, and short enough to have ended before the next visit.
    from.ms = 9_000
    const asked = Date.now()
    await page.goto('/')
    const took = Date.now() - asked
    expect(took).toBeGreaterThanOrEqual(3_500)
    expect(took).toBeLessThan(8_500)
    expect(await langOf(page)).toBe('fa')
    // The late answer is kept for next time: wait for it, then ask with no delay.
    await expect
      .poll(
        () =>
          page.evaluate(async () =>
            /<html[^>]*lang="ar"/.test((await (await caches.match('/'))?.text()) ?? ''),
          ),
        { timeout: 15_000 },
      )
      .toBe(true)
    from.ms = 0
    await page.goto('/')
    expect(await langOf(page)).toBe('ar')
  } finally {
    await context.close()
    server.closeAllConnections()
    server.close()
  }
})
