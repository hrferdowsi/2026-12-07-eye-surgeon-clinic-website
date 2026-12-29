// (cr-11-T50; DS-145, BA-125, BA-126, Q16) The phone booking's look-up and the menu of a call
// request in a browser, from the gallery, with the server's answers drawn by the real renderer.
import { expect, test, type Page } from '@playwright/test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Suggestions } from '../dist/components/combo.js'
import { suggestStates } from '../dist/fixtures/combo.js'
import { baseUrl } from './support/env.js'

type L = 'fa' | 'en'
const LANGS: L[] = ['fa', 'en']
const gallery = (lang: L, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/portal-staff-${id}/`
async function suggest(page: Page, lang: L) {
  const vm = suggestStates(lang).results
  if (vm === undefined) throw new Error('no results')
  await page.route('**/staff/suggest/**', (route) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: renderToStaticMarkup(createElement(Suggestions, { vm })),
    }),
  )
}
async function posted(page: Page): Promise<URLSearchParams[]> {
  const sent: URLSearchParams[] = []
  await page.route('**/staff/bookings/', async (route) => {
    sent.push(new URLSearchParams(route.request().postData() ?? ''))
    await route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>x</title>' })
  })
  return sent
}

for (const lang of LANGS) {
  test(`DS-145 (${lang}): a patient chosen in the list takes the place of the name and the phone, and "change" gives them back`, async ({
    page,
  }) => {
    await suggest(page, lang)
    const sent = await posted(page)
    await page.goto(gallery(lang, 'booking-new'))
    const q = page.locator('[name="patient_q"]')
    await q.fill('nemou')
    await expect(page.getByRole('option').first()).toBeVisible()
    await q.press('ArrowDown')
    await q.press('Enter')
    const change = page.locator('[data-picked] button')
    await expect(change).toBeFocused()
    // The visit takes the record's own name and phone: no empty field asks for them.
    await expect(page.locator('#n-first')).toBeHidden()
    await expect(page.locator('#n-tel')).toBeHidden()
    await change.press('Enter')
    await expect(q).toBeFocused()
    await expect(page.locator('#n-first')).toBeVisible()
    await q.fill('nemou')
    await expect(page.getByRole('option').first()).toBeVisible()
    await q.press('ArrowDown')
    await q.press('Enter')
    await page.locator('#n-reason').selectOption('eyelids')
    await Promise.all([
      page.waitForURL('**/staff/bookings/'),
      page.locator('.btn-row button').click(),
    ])
    expect(sent[0]?.get('patient')).toMatch(/^\d+$/)
    expect(sent[0]?.get('reason')).toBe('eyelids')
  })

  test(`DS-145 (${lang}): with a person chosen by the server the fields are filled; another choice puts them away`, async ({
    page,
  }) => {
    await suggest(page, lang)
    await page.goto(gallery(lang, 'booking-chosen'))
    await expect(page.locator('#n-first')).toHaveValue('مریم')
    await expect(page.locator('#n-first')).toBeVisible()
    await page.locator('[data-picked] button').click()
    const q = page.locator('[name="patient_q"]')
    await q.fill('nemou')
    await expect(page.getByRole('option').first()).toBeVisible()
    await page.getByRole('option').first().click()
    await expect(page.locator('#n-first')).toBeHidden()
  })

  test(`Q16 (${lang}, script off): Enter in the name saves the booking; Search asks for the list`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
    const page = await context.newPage()
    const sent = await posted(page)
    await page.goto(gallery(lang, 'booking-new'))
    await page.locator('#n-first').fill('Sample')
    await Promise.all([
      page.waitForURL('**/staff/bookings/'),
      page.locator('#n-first').press('Enter'),
    ])
    expect(sent[0]?.has('find')).toBe(false)
    expect(sent[0]?.get('first')).toBe('Sample')
    expect(sent[0]?.get('reason')).toBe('')
    await page.goto(gallery(lang, 'booking-new'))
    await page.locator('[name="patient_q"]').fill('nemou')
    await Promise.all([page.waitForURL('**/staff/bookings/'), page.locator('[data-find]').click()])
    expect(sent[1]?.get('find')).toBe('patient')
    await context.close()
  })

  test(`cr-11-T50 (${lang}): a request's menu opens by keyboard, stays on the page at 320 px and closes with Escape`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await page.goto(gallery(lang, 'requests'))
    for (const i of [0, 4]) {
      const menu = page.locator('.row--call .vmenu').nth(i)
      const button = menu.locator('summary')
      await button.focus()
      await page.keyboard.press('Enter')
      const panel = menu.locator('.me__panel')
      await expect(panel).toBeVisible()
      const box = await panel.boundingBox()
      expect(box?.x ?? -1).toBeGreaterThanOrEqual(0)
      expect((box?.x ?? 0) + (box?.width ?? 999)).toBeLessThanOrEqual(320)
      await page.keyboard.press('Tab')
      await expect(panel.locator('a').first()).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(panel).toBeHidden()
      await expect(button).toBeFocused()
    }
  })
}
