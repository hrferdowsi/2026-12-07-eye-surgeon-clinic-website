// (cr-8 cycle 7) The web bugs of SIT rounds 2 and 3 in a browser, from the gallery, each a check
// that fails on the old code: focus after a search, a refused search and a refused sign-in; the
// similar step at 320 px and at 200% text; 16 px under the tabs; the Back link's size; the
// sign-in column centred at 1280 px.
import { expect, test, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'

const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const gallery = (lang: L, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`
const active = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement
    return el === null ? '' : `${el.tagName}${el.className ? `.${el.className}` : ''}`
  })

test('bug cr-8-sit3-accessibility-1: after a search focus is on the h1; a refused search on its error summary', async ({
  page,
}) => {
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'portal-staff-patients'))
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
    await page.goto(gallery(lang, 'portal-staff-patients-short'))
    await expect(page.locator('.errsum')).toBeFocused()
    await expect(page.locator('#f-q')).toHaveAttribute('aria-invalid', 'true')
    // Before any search nothing moves (openapi 1.11.0, `searched: false`).
    await page.goto(gallery(lang, 'portal-staff-patients-start'))
    expect(await active(page)).toBe('BODY.staff portal')
  }
})

test('bug cr-8-sit2-accessibility-2: a refused sign-in puts focus on its message', async ({
  page,
}) => {
  for (const lang of LANGS)
    for (const id of ['portal-signin-wrong', 'portal-signin-locked', 'portal-signin-expired']) {
      await page.goto(gallery(lang, id))
      await expect(page.locator('.notice--danger')).toBeFocused()
    }
})

async function sideways(page: Page, width: number, text200: boolean, url: string) {
  await page.setViewportSize({ width, height: 640 })
  await page.goto(url)
  await page.evaluate((big) => {
    if (big) document.documentElement.style.fontSize = '200%'
    return document.fonts.ready
  }, text200)
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
}

test('bug cr-8-sit3-mobile-1: the similar step with a long name and email: no sideways scroll at 320 px, nor at 360 px with 200% text', async ({
  page,
}) => {
  for (const lang of LANGS) {
    const url = gallery(lang, 'record-similar-long')
    expect(await sideways(page, 320, false, url)).toBe(0)
    expect(await sideways(page, 360, true, url)).toBe(0)
  }
})

test('bug cr-8-sit3-mobile-2: 16 px between the tabs and the first line; the focused heading’s ring is not under the tabs', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 })
  for (const lang of LANGS) {
    for (const id of ['record-new', 'portal-staff-patients']) {
      await page.goto(gallery(lang, id))
      const gap = await page.evaluate(() => {
        const tabs = document.querySelector('nav.tabs')?.getBoundingClientRect()
        const main = document.querySelector('main')
        const first = main?.querySelector('h1, p, div')?.getBoundingClientRect()
        return tabs && first ? Math.round(first.top - tabs.bottom) : -1
      })
      expect(gap).toBeGreaterThanOrEqual(16)
    }
    await page.goto(gallery(lang, 'record-similar'))
    const h1 = page.getByRole('heading', { level: 1 })
    await expect(h1).toBeFocused()
    const clear = await page.evaluate(() => {
      const tabs = document.querySelector('nav.tabs')?.getBoundingClientRect()
      const h = document.querySelector('h1')
      if (!tabs || !h) return -1
      const s = getComputedStyle(h)
      const ring = parseFloat(s.outlineWidth) + parseFloat(s.outlineOffset)
      return h.getBoundingClientRect().top - ring - tabs.bottom
    })
    expect(clear).toBeGreaterThanOrEqual(0)
  }
})

test('bug cr-8-sit3-accessibility-4 (DS-54): the Back link on the new-record page is at least 24 by 24 px', async ({
  page,
}) => {
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    for (const lang of LANGS) {
      await page.goto(gallery(lang, 'record-new'))
      const box = await page.locator('a.backlink').boundingBox()
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(24)
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(24)
    }
  }
})

test('bug cr-8-sit2-mobile-1: the sign-in column is centred at 1280 px, as account.fa.html', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'portal-signin'))
    const off = await page.evaluate(() => {
      const r = document.querySelector('.signin')?.getBoundingClientRect()
      return r ? Math.abs(r.left + r.width / 2 - document.documentElement.clientWidth / 2) : 999
    })
    expect(off).toBeLessThanOrEqual(2)
  }
})
