// (cr-8-T14b) The patient search in a browser, from the gallery (R62, DS-61): with script on and
// off, the search under the sections and the search page's own form send the term by POST, and
// neither the request's address nor the page's address afterwards holds it (criterion 2); the
// search is reached by Tab after the sections, its label visible and its focus ring shown; the
// number is one run, left to right in the page's digits (criterion 1).
import { expect, test, type Browser } from '@playwright/test'
import { baseUrl } from './support/env.js'

const gallery = (lang: 'fa' | 'en', id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`
const TERM = 'نمونه ۰۹۱۲'

async function searchFrom(
  browser: Browser,
  javaScriptEnabled: boolean,
  url: string,
  field: string,
): Promise<{ method: string; requestUrl: string; body: string; after: string }> {
  const context = await browser.newContext({ javaScriptEnabled, serviceWorkers: 'block' })
  const page = await context.newPage()
  const seen: { method: string; requestUrl: string; body: string }[] = []
  await page.route('**/staff/find/', async (route) => {
    const r = route.request()
    seen.push({ method: r.method(), requestUrl: r.url(), body: r.postData() ?? '' })
    await route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>found</title>' })
  })
  await page.goto(url)
  await page.locator(field).fill(TERM)
  await Promise.all([page.waitForURL('**/staff/find/'), page.locator(field).press('Enter')])
  const after = page.url()
  await context.close()
  const first = seen[0]
  if (first === undefined) throw new Error('no search request')
  return { ...first, after }
}

const hasTerm = (s: string) => {
  const decoded = decodeURIComponent(s.replace(/\+/g, ' '))
  return decoded.includes('نمونه') || decoded.includes('۰۹۱۲')
}

for (const js of [true, false])
  for (const [where, id, field] of [
    ['the search under the sections', 'portal-staff-day', '#ps-q'],
    ['the search page', 'portal-staff-patients', '#f-q'],
  ] as const)
    test(`cr-8-T14b criterion 2: ${where} never puts the term in the address (script ${js ? 'on' : 'off'})`, async ({
      browser,
    }) => {
      for (const lang of ['fa', 'en'] as const) {
        const r = await searchFrom(browser, js, gallery(lang, id), field)
        expect(r.method).toBe('POST')
        expect(new URL(r.requestUrl).pathname).toBe(
          lang === 'fa' ? '/staff/find/' : '/en/staff/find/',
        )
        expect(hasTerm(r.requestUrl)).toBe(false)
        expect(hasTerm(r.after)).toBe(false)
        // The term travels in the body.
        expect(hasTerm(r.body)).toBe(true)
      }
    })

test('cr-8-T14b, DS-61: the search follows the sections by Tab, with a visible label and focus ring', async ({
  page,
}) => {
  await page.goto(gallery('en', 'portal-staff-day'))
  const search = page.getByRole('search', { name: 'Search by name, phone or patient number' })
  await expect(search).toBeVisible()
  await expect(search.getByText('Search by name, phone or patient number')).toBeVisible()
  const sections = page.getByRole('navigation', { name: 'Staff page sections' }).getByRole('link')
  await sections.last().focus()
  await page.keyboard.press('Tab')
  const box = search.getByRole('searchbox')
  await expect(box).toBeFocused()
  const ring = await box.evaluate((el) => {
    const s = getComputedStyle(el)
    return s.outlineStyle !== 'none' || s.boxShadow !== 'none'
  })
  expect(ring).toBe(true)
})

test('cr-8-T14b criterion 1: the patient number is one run, left to right in the page digits', async ({
  page,
}) => {
  for (const [lang, shown] of [
    ['fa', '۲۰۰۰۰۱۱'],
    ['en', '2000011'],
  ] as const) {
    await page.goto(gallery(lang, 'portal-staff-patients'))
    const n = page.locator('.rows bdi[dir="ltr"]', { hasText: shown }).first()
    await expect(n).toBeVisible()
    expect(await n.evaluate((el) => getComputedStyle(el).direction)).toBe('ltr')
  }
})
