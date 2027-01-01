// The static preview (tools/preview; `npm run build:preview` comes first, as `npm test` does):
// served as plain files, each main flow is walked in a browser and every request is recorded.
// Nothing may leave the browser but GETs for the preview's own files; a companion test provokes
// a POST, another origin and a script request to show the check can fail.
import { existsSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { paths, type Lang } from '@clinic/shared'
import { PHONES } from '@clinic/shared/fixtures'
import { expect, test, type Page } from '@playwright/test'
import { VIEW_KEY } from '../dist/fixtures/states.js'
import { PERSON } from '../dist/fixtures/states.js'
import { PEOPLE, chooseTime } from './flows/steps.js'
import { fillAbroad, fillBooking, fillRequest, send } from './support/fill.js'
import { checkPage } from './support/page-check.js'
import { startPlainServer } from './support/plain-server.js'
import type { StaticServer } from './support/server.js'

const productRoot = fileURLToPath(new URL('../../', import.meta.url))
const fromEnv = process.env.PREVIEW_DIR
const previewDir =
  fromEnv === undefined || fromEnv === ''
    ? join(productRoot, 'out', 'preview')
    : isAbsolute(fromEnv)
      ? fromEnv
      : join(productRoot, fromEnv)

let server: StaticServer
let base = ''

test.beforeAll(async () => {
  if (!existsSync(join(previewDir, 'preview', 'index.html')))
    throw new Error(`no preview in ${previewDir}: run \`npm run build:preview\` first`)
  server = await startPlainServer(previewDir)
  base = server.url
})
test.afterAll(async () => {
  await server.close()
})

interface Watch {
  requests: { method: string; url: string; type: string }[]
  errors: string[]
}

/** Records every request of the page's browser context, and every console or page error. */
function watch(page: Page): Watch {
  const seen: Watch = { requests: [], errors: [] }
  page.context().on('request', (r) => {
    seen.requests.push({ method: r.method(), url: r.url(), type: r.resourceType() })
  })
  page.on('console', (m) => {
    if (m.type() === 'error') seen.errors.push(m.text())
  })
  page.on('pageerror', (e) => seen.errors.push(e.message))
  return seen
}

/** Every recorded request that is not a GET, by the browser itself, for a file of the preview. */
function leaving(seen: Watch, origin: string): string[] {
  return seen.requests
    .filter((r) => !/^(data|blob):/.test(r.url))
    .filter(
      (r) =>
        r.method !== 'GET' ||
        new URL(r.url).origin !== origin ||
        r.type === 'fetch' ||
        r.type === 'xhr',
    )
    .map((r) => `${r.method} ${r.url} (${r.type})`)
}

function expectNothingLeft(seen: Watch): void {
  expect(seen.requests.length).toBeGreaterThan(0)
  expect(leaving(seen, base)).toEqual([])
  expect(seen.errors).toEqual([])
}

const REQUEST_DONE = 'BBBBBBBBBBBBBBBBBBBBBB'
const ABROAD_DONE = 'CCCCCCCCCCCCCCCCCCCCCC'
const state = (lang: Lang, id: string) => `${lang === 'en' ? '/en' : ''}/preview/${id}/`

for (const lang of ['fa', 'en'] as const) {
  test(`preview: booking a time leads to the confirmation, and nothing is sent (${lang})`, async ({
    page,
  }) => {
    const seen = watch(page)
    await page.goto(`${base}${paths.home(lang)}`)
    await expect(page.locator('.preview-note')).toBeVisible()
    await page
      .locator(`main a[href="${paths.booking(lang)}"]:visible`)
      .first()
      .click()
    await expect(page).toHaveURL(`${base}${paths.booking(lang)}`)
    await chooseTime(page)
    await fillBooking(page, { ...PERSON[lang], tel: PEOPLE[lang].tel })
    await send(page, 'booking')
    await expect(page).toHaveURL(`${base}${paths.bookingDone(lang, VIEW_KEY)}`)
    await expect(page.locator('.ref').first()).toBeVisible()
    await expect(page.locator('.preview-note')).toBeVisible()
    const ics = await page.request.get(`${base}${paths.visitIcs(lang, VIEW_KEY)}`)
    expect(ics.status()).toBe(200)
    expect(await ics.text()).toContain('BEGIN:VCALENDAR')
    expectNothingLeft(seen)
  })

  test(`preview: a request and a request from abroad lead to their done pages, and nothing is sent (${lang})`, async ({
    page,
  }) => {
    const seen = watch(page)
    await page.goto(`${base}${paths.home(lang)}`)
    await page
      .locator(`main a[href="${paths.request(lang)}"]:visible`)
      .first()
      .click()
    await expect(page).toHaveURL(`${base}${paths.request(lang)}`)
    await fillRequest(page, { ...PERSON[lang], tel: PEOPLE[lang].tel })
    await send(page, 'request')
    await expect(page).toHaveURL(`${base}${paths.requestDone(lang, REQUEST_DONE)}`)
    await expect(page.locator('.ref').first()).toBeVisible()

    await page.goto(`${base}${paths.abroad(lang)}`)
    await fillAbroad(page, { ...PERSON[lang], tel: PHONES.foreign })
    await send(page, 'abroad')
    await expect(page).toHaveURL(`${base}${paths.requestDone(lang, ABROAD_DONE)}`)
    await expect(page.locator('.ref').first()).toBeVisible()
    expectNothingLeft(seen)
  })

  test(`preview: checking a booking leads to the booking, then to the cancel question and the cancelled booking (${lang})`, async ({
    page,
  }) => {
    const seen = watch(page)
    await page.goto(`${base}${paths.check(lang)}`)
    await page.locator('#c-ref').fill('48291735')
    await page.locator('#c-tel').fill(PEOPLE[lang].tel)
    await page.locator('main form button[type="submit"]').click()
    await expect(page).toHaveURL(`${base}${state(lang, 'check-result')}`)
    await expect(page.locator('.ref').first()).toBeVisible()
    await page.locator('form[action$="/check/cancel/"] button[type="submit"]').click()
    await expect(page).toHaveURL(`${base}${state(lang, 'check-confirm')}`)
    await page.locator('form[action$="/check/cancel/"] button[type="submit"]').click()
    await expect(page).toHaveURL(`${base}${state(lang, 'check-cancelled')}`)
    expectNothingLeft(seen)
  })

  test(`preview: with JavaScript off a form sends nothing and stays where it is (${lang})`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false })
    const page = await context.newPage()
    const seen = watch(page)
    await page.goto(`${base}${paths.check(lang)}`)
    await page.locator('#c-ref').fill('48291735')
    await page.locator('#c-tel').fill(PEOPLE[lang].tel)
    const before = seen.requests.length
    await page.locator('main form button[type="submit"]').click()
    await page.waitForTimeout(300)
    await expect(page).toHaveURL(`${base}${paths.check(lang)}`)
    expect(seen.requests.length).toBe(before)
    expectNothingLeft(seen)
    await context.close()
  })
}

test('preview: staff sign-in leads to the day, and each staff action to its next page; nothing is sent', async ({
  page,
}) => {
  const seen = watch(page)
  const s = paths.staff
  const at = (path: string) => expect(page).toHaveURL(`${base}${path}`)
  const act = (action: string) =>
    page.locator(`form[action*="${action}"] button[type="submit"]`).first().click()

  await page.goto(`${base}${s.home()}`)
  await page.locator('#s-user').fill('office')
  await page.locator('#s-pass').fill('a-sample-pass-phrase')
  await page.locator('main form button[type="submit"]').click()
  await at(s.today())
  await expect(page.locator('.preview-note')).toBeVisible()

  await act('/confirm/')
  await at(s.today())
  // The cancel question: with no fetch in the preview it opens as its own page.
  await page.locator('a[href$="/cancel/"]').first().click()
  await expect(page).toHaveURL(/\/staff\/bookings\/\d+\/cancel\/$/)
  await act('/cancel/')
  await at(s.today())

  await page.locator('a[href^="/staff/bookings/new/"]').first().click()
  await expect(page).toHaveURL(/\/staff\/bookings\/new\//)
  // (cr-11-T50, Q1) the name in its two fields
  const [first = '', ...last] = PEOPLE.fa.name.split(' ')
  await page.locator('#n-first').fill(first)
  await page.locator('#n-last').fill(last.join(' '))
  await page.locator('#n-tel').fill(PEOPLE.fa.tel)
  await page.locator('input[name="child"][value="no"]').check()
  await page.locator('#n-reason').selectOption({ index: 1 })
  await act('/staff/bookings/')
  await at(s.today())

  await page.locator('#q').fill('48291735')
  await act('/staff/find/')
  await at('/preview/staff-find/')

  await page.locator(`nav a[href="${s.requests()}"]`).click()
  await at(s.requests())
  await act('/called/')
  await at(s.requests())
  await page.locator('a[href$="/book/"]').first().click()
  await expect(page).toHaveURL(/\/staff\/requests\/\d+\/book\/$/)
  await page.locator('.daypick summary').first().click()
  await page.locator('.daypick input[name="slot"]').first().check({ force: true })
  await page.locator('input[name="child"][value="no"]').check()
  // The month buttons submit the same form: the last one books.
  await page.locator('form[action="/staff/bookings/"] button[type="submit"]').last().click()
  await at(s.today())

  await page.locator(`nav a[href="${s.closures()}"]`).click()
  await at(s.closures())
  await page.locator('#k-date').selectOption({ index: 1 })
  await page.locator('form.staff-form button[type="submit"]').click()
  await at(s.closures())
  await act('/reopen/')
  await at(s.closures())

  await page.locator(`nav a[href="${s.week()}"]`).click()
  await at(s.week())
  await act(s.signOut())
  await at(s.signIn())
  expectNothingLeft(seen)
})

test('preview: the request check fails on a POST, on another origin and on a request made by script', async ({
  page,
}) => {
  const seen = watch(page)
  await page.goto(`${base}/preview/`)
  expect(leaving(seen, base)).toEqual([])
  await page.evaluate(() => {
    const request = new XMLHttpRequest()
    request.open('GET', '/robots.txt')
    request.send()
    new Image().src = 'http://127.0.0.1:9/elsewhere.png'
  })
  await Promise.all([
    page.waitForRequest((r) => r.method() === 'POST'),
    page.evaluate(() => {
      const form = document.createElement('form')
      form.method = 'post'
      form.action = '/booking/'
      document.body.append(form)
      form.submit()
    }),
  ])
  const found = leaving(seen, base).join('\n')
  expect(found).toMatch(/^POST .*\/booking\/ \(document\)$/m)
  expect(found).toContain('GET http://127.0.0.1:9/elsewhere.png')
  expect(found).toMatch(/^GET .*\/robots\.txt \(xhr\)$/m)
})

test.describe('preview page checks', () => {
  for (const path of [
    paths.home('fa'),
    paths.home('en'),
    paths.booking('fa'),
    paths.booking('en'),
    paths.bookingDone('en', VIEW_KEY),
    paths.staff.today(),
    '/preview/',
  ])
    test(`criterion 9: the page checks pass with the preview note on ${path}`, async ({
      browser,
    }) => {
      // Before a time is chosen the chosen-time bar is absent by design (F4, Motion 17).
      const options = path.endsWith('/booking/') ? { hiddenByDesign: '.sticky-next' } : {}
      expect(await checkPage(browser, `${base}${path}`, options)).toEqual([])
    })
})
