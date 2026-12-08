// W10: the request form (R23) and the abroad form (R15) on the real server: accepted with valid
// input, refused with messages beside the fields, and R25 b and e against their real routes.
import { paths, type Lang } from '@clinic/shared'
import type { Page } from '@playwright/test'
import { expect, expectNoTypedValue, test } from './product.js'
import {
  PEOPLE,
  bookingUrl,
  fillAbroad,
  fillRequest,
  referenceOn,
  sendAbroad,
  sendRequest,
} from './steps.js'

const DONE = /\/request\/done\/[A-Za-z0-9_-]+\/$/
const ABROAD = { name: 'Sample Adult', tel: '+968 9000 0031' }

interface FormCase {
  name: 'request' | 'abroad'
  lang: Lang
  url: (base: string) => string
  action: (lang: Lang) => string
  fill: (page: Page) => Promise<void>
  send: (page: Page) => Promise<void>
  typed: string[]
}

const CASES: FormCase[] = [
  {
    name: 'request',
    lang: 'fa',
    url: (base) => bookingUrl(base, 'fa'),
    action: paths.request,
    fill: (page) => fillRequest(page, PEOPLE.other),
    send: sendRequest,
    typed: [PEOPLE.other.name, PEOPLE.other.tel],
  },
  {
    name: 'abroad',
    lang: 'en',
    url: (base) => `${base}${paths.abroad('en')}`,
    action: paths.abroadRequest,
    fill: (page) => fillAbroad(page, ABROAD.name, ABROAD.tel),
    send: sendAbroad,
    typed: [ABROAD.name, ABROAD.tel],
  },
]

for (const c of CASES) {
  test(`${c.name === 'request' ? 'R23' : 'R15'}: the ${c.name} form is accepted with valid input and shows a reference`, async ({
    page,
    product,
    visited,
  }) => {
    await page.goto(c.url(product.url))
    await c.fill(page)
    await c.send(page)
    await page.waitForURL(DONE)
    expect(await referenceOn(page)).toMatch(/^[1-9]\d{7}$/)
    expectNoTypedValue(visited, c.typed)
  })

  test(`${c.name === 'request' ? 'R23' : 'R15'}: the ${c.name} form is refused with a message beside each wrong field`, async ({
    page,
    product,
  }) => {
    const prefix = c.name === 'request' ? 'r' : 'a'
    await page.goto(c.url(product.url))
    await c.fill(page)
    await page.locator(`#${prefix}-name`).fill('')
    await page.locator(`#${prefix}-tel`).fill('12')
    await c.send(page)
    await expect(page.locator(`[data-form-region="${c.name}"] .errsum`)).toBeFocused()
    await expect(page.locator(`#${prefix}-name-e`)).toBeVisible()
    await expect(page.locator(`#${prefix}-tel-e`)).toBeVisible()
    await expect(page.locator(`#${prefix}-name`)).toHaveAttribute('aria-invalid', 'true')
    await expect(page.locator(`#${prefix}-tel`)).toHaveValue('12')
  })

  test(`R25 b: the ${c.name} form with its answer withheld shows state 05; sending again ends on the same reference`, async ({
    page,
    product,
  }) => {
    await page.clock.install()
    let first = ''
    await page.route(
      (url) => url.pathname === c.action(c.lang),
      async (route) => {
        if (route.request().method() !== 'POST' || first !== '') return route.continue()
        const res = await route.fetch({ maxRedirects: 0 })
        first = res.headers().location ?? '?'
      },
    )
    await page.goto(c.url(product.url))
    await c.fill(page)
    await c.send(page)
    await expect.poll(() => first).not.toBe('')
    await page.clock.runFor(15_000)
    await expect(page.locator('[data-js-notice]')).toBeFocused()
    await c.send(page)
    await page.waitForURL(DONE)
    expect(new URL(page.url()).pathname).toBe(first)
  })

  test(`R25 e: offline when sending the ${c.name} form, it says so at once and keeps the entries; sent again it goes`, async ({
    page,
    context,
    product,
  }) => {
    const prefix = c.name === 'request' ? 'r' : 'a'
    await page.goto(c.url(product.url))
    await c.fill(page)
    const name = await page.locator(`#${prefix}-name`).inputValue()
    await context.setOffline(true)
    await c.send(page)
    await expect(page.locator('[data-js-notice]')).toBeFocused()
    await expect(page.locator(`#${prefix}-name`)).toHaveValue(name)
    await context.setOffline(false)
    await c.send(page)
    await page.waitForURL(DONE)
  })
}
