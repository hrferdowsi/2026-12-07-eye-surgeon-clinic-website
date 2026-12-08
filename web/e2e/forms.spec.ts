// W6: forms.js on the gallery pages, with Playwright route handlers standing in for the server
// (openapi.yaml rules 11 and 12; R25; architecture section 3.4).
import { expect, test, type Page, type Route } from '@playwright/test'
import { BODIES } from '@clinic/shared/fixtures'
import { baseUrl } from './support/env.js'

const base = () => baseUrl('sample')

interface FormCase {
  name: string
  url: string
  /** The POST path the form sends to. */
  action: RegExp
  region: string
  fill: (page: Page) => Promise<void>
}

async function fillBooking(page: Page): Promise<void> {
  await page.locator('label.slot').nth(1).click()
  await page.locator('[data-continue]').click()
  await page.locator('#b-name').fill(BODIES.booking.name)
  await page.locator('#b-tel').fill(BODIES.booking.tel)
  await page.locator('#details input[name="child"][value="no"]').check()
  await page.locator('#details input[name="reason"]').first().check()
  await page.locator('#b-consent').check()
}

async function fillRequest(page: Page): Promise<void> {
  await page.locator('#r-name').fill(BODIES.request.name)
  await page.locator('#r-tel').fill(BODIES.request.tel)
  await page.locator('[data-form-region="request"] input[name="reason"]').first().check()
  await page.locator('#r-consent').check()
}

async function fillAbroad(page: Page): Promise<void> {
  await page.locator('#a-name').fill(BODIES.abroad.name)
  await page.locator('#a-country').selectOption(BODIES.abroad.country)
  await page.locator('[data-form-region="abroad"] input[name="reason"]').first().check()
  await page.locator('#a-tel').fill(BODIES.abroad.tel)
  await page.locator('#a-consent').check()
}

const CASES: FormCase[] = [
  {
    name: 'booking',
    url: '/_gallery/booking/',
    action: /\/booking\/$/,
    region: 'booking',
    fill: fillBooking,
  },
  {
    name: 'request',
    url: '/_gallery/booking/',
    action: /\/request\/$/,
    region: 'request',
    fill: fillRequest,
  },
  {
    name: 'abroad',
    url: '/en/abroad/',
    action: /\/abroad\/request\/$/,
    region: 'abroad',
    fill: fillAbroad,
  },
]

const submit = (page: Page, region: string) =>
  page.locator(`[data-form-region="${region}"] button[type="submit"][data-sending]`).click()

/** Records each POST body to the action and answers with `answer` (or never). */
async function intercept(
  page: Page,
  action: RegExp,
  answer: (route: Route, n: number) => Promise<void> | void,
): Promise<string[]> {
  const bodies: string[] = []
  await page.route(
    (url) => action.test(url.pathname),
    async (route) => {
      if (route.request().method() !== 'POST') return route.continue()
      bodies.push(route.request().postData() ?? '')
      return answer(route, bodies.length)
    },
  )
  return bodies
}

for (const c of CASES) {
  test(`R25: no answer in 15 s shows state 05 with the entries kept, and a second send carries the same form_token (${c.name})`, async ({
    page,
  }) => {
    await page.clock.install()
    const bodies = await intercept(page, c.action, () => new Promise(() => undefined))
    await page.goto(`${base()}${c.url}`)
    await c.fill(page)
    await submit(page, c.region)
    await expect.poll(() => bodies.length).toBe(1)
    await page.clock.fastForward(15_000)
    const notice = page.locator(`[data-form-region="${c.region}"] [data-js-notice]`)
    await expect(notice).toBeVisible()
    await expect(notice).toBeFocused()
    await expect(
      page.locator(`[data-form-region="${c.region}"] input[name="name"]`),
    ).not.toHaveValue('')
    await submit(page, c.region)
    await expect.poll(() => bodies.length).toBe(2)
    const token = (b: string | undefined) => new URLSearchParams(b ?? '').get('form_token')
    expect(token(bodies[1])).toBe(token(bodies[0]))
    expect(token(bodies[0])?.length ?? 0).toBeGreaterThanOrEqual(16)
  })

  test(`R25: offline shows state 08 at once and sends nothing (${c.name})`, async ({
    page,
    context,
  }) => {
    const bodies = await intercept(page, c.action, (route) => route.abort())
    await page.goto(`${base()}${c.url}`)
    await c.fill(page)
    await context.setOffline(true)
    await submit(page, c.region)
    const notice = page.locator(`[data-form-region="${c.region}"] [data-js-notice][role="status"]`)
    await expect(notice).toBeVisible()
    expect(bodies).toHaveLength(0)
    await context.setOffline(false)
  })

  test(`R25: pressing send twice makes one request (${c.name})`, async ({ page }) => {
    const bodies = await intercept(page, c.action, () => new Promise(() => undefined))
    await page.goto(`${base()}${c.url}`)
    await c.fill(page)
    const button = page.locator(
      `[data-form-region="${c.region}"] button[type="submit"][data-sending]`,
    )
    await button.click()
    await button.click({ force: true })
    await page.waitForTimeout(300)
    expect(bodies).toHaveLength(1)
    await expect(button).toHaveAttribute('aria-disabled', 'true')
  })
}

test('rule 11: a 422 replaces only the region, focuses the summary, inserts no style or script, and carries the fresh token', async ({
  page,
}) => {
  const invalid = await (await page.request.get(`${base()}/_gallery/invalid/`)).text()
  const answer = invalid
    .replace(/value="fixture-token-0000000001"/, 'value="fresh-token-0000000099"')
    .replace(
      '<section class="step" id="time"',
      '<style>.x{}</style><script>window.__ran=1</script><section class="step" id="time"',
    )
  await intercept(page, /\/booking\/$/, (route) =>
    route.fulfill({ status: 422, contentType: 'text/html; charset=utf-8', body: answer }),
  )
  await page.goto(`${base()}/_gallery/booking/`)
  const before = await page.locator('style, script').count()
  const outside = await page.locator('.or').evaluate((el) => el.outerHTML)
  await fillBooking(page)
  await submit(page, 'booking')
  await expect(page.locator('.errsum')).toBeFocused()
  expect(await page.locator('style, script').count()).toBe(before)
  expect(await page.evaluate(() => Reflect.has(window, '__ran'))).toBe(false)
  await expect(
    page.locator('form[data-form-region="booking"] input[name="form_token"]'),
  ).toHaveValue('fresh-token-0000000099')
  expect(await page.locator('.or').evaluate((el) => el.outerHTML)).toBe(outside)
  await expect(page.locator('#details')).toBeVisible()
})

test('rule 11: a 409 answer puts focus on the taken message', async ({ page }) => {
  const taken = await (await page.request.get(`${base()}/_gallery/taken/`)).text()
  await intercept(page, /\/booking\/$/, (route) =>
    route.fulfill({ status: 409, contentType: 'text/html; charset=utf-8', body: taken }),
  )
  await page.goto(`${base()}/_gallery/booking/`)
  await fillBooking(page)
  await submit(page, 'booking')
  await expect(page.locator('[data-focus="taken"]')).toBeFocused()
})

test('rule 11: a 303 ends on the ticket address', async ({ page }) => {
  await intercept(page, /\/booking\/$/, (route) =>
    route.fulfill({ status: 303, headers: { Location: '/_gallery/ticket/' } }),
  )
  await page.goto(`${base()}/_gallery/booking/`)
  await fillBooking(page)
  await submit(page, 'booking')
  await page.waitForURL(/\/_gallery\/ticket\/$/)
})

test('rule 11: an answer with no matching region changes nothing and shows the notice from the template', async ({
  page,
}) => {
  const notFound = await (await page.request.get(`${base()}/404.html`)).text()
  await intercept(page, /\/booking\/$/, (route) =>
    route.fulfill({ status: 404, contentType: 'text/html; charset=utf-8', body: notFound }),
  )
  await page.goto(`${base()}/_gallery/booking/`)
  await fillBooking(page)
  await submit(page, 'booking')
  const notice = page.locator('form[data-form-region="booking"] [data-js-notice]')
  await expect(notice).toBeFocused()
  const template = await page.locator('template[data-notice="failed"]').evaluate((t) => t.innerHTML)
  expect(template).toContain((await notice.locator('p').innerHTML()).slice(0, 20))
  await expect(page.locator('#b-name')).toHaveValue(BODIES.booking.name)
})

/** Sums layout shift into window.__cls from the first paint on. */
async function observeShift(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Reflect.set(window, '__cls', 0)
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        const value: unknown = Reflect.get(e, 'value')
        if (typeof value === 'number' && Reflect.get(e, 'hadRecentInput') !== true)
          Reflect.set(window, '__cls', Number(Reflect.get(window, '__cls')) + value)
      }
    }).observe({ type: 'layout-shift', buffered: true })
  })
}

for (const width of [360, 1280]) {
  test(`architecture 3.4, late script: a time chosen and a name typed before forms.js arrives survive, focus stays, shift is 0.1 or less (${String(width)} px)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width === 360 ? 640 : 800 })
    await observeShift(page)
    let release = (): void => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route(/\/assets\/forms\.[0-9a-f]+\.js$/, async (route) => {
      await gate
      await route.continue()
    })
    // A deferred script holds DOMContentLoaded back, so the page is used as soon as it shows.
    await page.goto(`${base()}/_gallery/booking/`, { waitUntil: 'commit' })
    const slot = page.locator('label.slot').nth(5)
    await slot.waitFor()
    await slot.click()
    const value = await slot.locator('input').getAttribute('value')
    await page.locator('#b-name').fill(BODIES.booking.name)
    await page.locator('#b-name').focus()
    await page.waitForTimeout(3000)
    release()
    // The script has run once it has bound the form.
    await page.waitForFunction(
      () =>
        document.querySelector<HTMLElement>('form[data-form-region="booking"]')?.dataset.bound ===
        '1',
    )
    await page.waitForTimeout(300)
    await expect(page.locator('#b-name')).toHaveValue(BODIES.booking.name)
    await expect(page.locator('#b-name')).toBeFocused()
    await expect(page.locator(`input[name="slot"][value="${value ?? ''}"]`)).toBeChecked()
    const cls = await page.evaluate(() => Number(Reflect.get(window, '__cls')))
    expect(cls).toBeLessThanOrEqual(0.1)
  })
}

test('criterion 9: with the script blocked every form still posts; with it, hidden weeks and the hidden step leave the tab order', async ({
  browser,
}) => {
  const blocked = await browser.newContext()
  const page = await blocked.newPage()
  await page.route(/\/assets\/forms\.[0-9a-f]+\.js$/, (route) => route.abort())
  let posted = ''
  await page.route(/\/request\/$/, async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    posted = route.request().postData() ?? ''
    return route.fulfill({ status: 303, headers: { Location: '/_gallery/request-done/' } })
  })
  await page.goto(`${base()}/_gallery/booking/`)
  await expect(page.locator('#details')).toBeVisible()
  await fillRequest(page)
  await submit(page, 'request')
  await page.waitForURL(/request-done/)
  expect(new URLSearchParams(posted).get('name')).toBe(BODIES.request.name)
  await blocked.close()

  const live = await browser.newContext()
  const p2 = await live.newPage()
  await p2.goto(`${base()}/_gallery/booking/`)
  await expect(p2.locator('#details')).toBeHidden()
  await expect(p2.locator('[data-week="1"]')).toBeHidden()
  await expect(p2.locator('[data-week="0"]')).toBeVisible()
  await p2.locator('[data-week="0"] input[name="slot"]').first().focus()
  for (let i = 0; i < 40; i++) {
    await p2.keyboard.press('Tab')
    const inHidden = await p2.evaluate(() => document.activeElement?.closest('[hidden]') !== null)
    expect(inHidden).toBe(false)
  }
  await live.close()
})

test('R29: the reason is chosen from the address fragment', async ({ page }) => {
  await page.goto(`${base()}/_gallery/booking/#eyelids`)
  await expect(page.locator('#details input[name="reason"][value="eyelids"]')).toBeChecked()
  await expect(
    page.locator('[data-form-region="request"] input[name="reason"][value="eyelids"]'),
  ).toBeChecked()
})

test('the age field shows only for a child, and the note counter counts', async ({ page }) => {
  await page.goto(`${base()}/_gallery/booking/`)
  await page.locator('label.slot').first().click()
  await page.locator('[data-continue]').click()
  await expect(page.locator('[data-age]')).toBeHidden()
  await page.locator('#details input[name="child"][value="yes"]').check()
  await expect(page.locator('#b-age')).toBeVisible()
  await page.locator('#details input[name="child"][value="no"]').check()
  await expect(page.locator('#b-age')).toBeHidden()
  await page.locator('#b-note').fill('abc')
  await expect(page.locator('#b-note-c')).toHaveText('۳ از ۳۰۰ حرف')
})
