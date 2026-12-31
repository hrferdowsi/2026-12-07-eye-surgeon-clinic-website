// (cr-11-T89, cr-11-T90) A gallery page with a look-up, its answers, and combo.js. The renderer names
// combo.js on a page's document (renderer-core.ts); where it does not yet, the build's own file is
// added here, so that the page is tested as it will be.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { SuggestVM } from '@clinic/shared'
import type { Page } from '@playwright/test'
import { Suggestions } from '../../dist/components/combo.js'
import { baseUrl, outDir, readManifest } from './env.js'

export type L = 'fa' | 'en'
export const LANGS: L[] = ['fa', 'en']
export const plang = (lang: L) => (lang === 'fa' ? '' : '/en')

export async function openLookUp(page: Page, lang: L, id: string): Promise<void> {
  await page.goto(`${baseUrl('sample')}${plang(lang)}/_gallery/${id}/`)
  if ((await page.locator('script[src*="/combo."]').count()) === 0)
    await page.addScriptTag({ url: readManifest(outDir('sample')).assets['combo.js'] ?? '' })
}

/** Answers every suggestion with `vm`, and keeps what was asked. */
export async function suggests(page: Page, vm: SuggestVM): Promise<URLSearchParams[]> {
  const asked: URLSearchParams[] = []
  await page.route('**/staff/suggest/**', async (route) => {
    asked.push(new URLSearchParams(route.request().postData() ?? ''))
    await route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: renderToStaticMarkup(createElement(Suggestions, { vm })),
    })
  })
  return asked
}

/** Keeps the body of every post to `path` and answers with nothing, so the page stays. */
export async function posts(
  page: Page,
  path: string | ((url: URL) => boolean),
): Promise<URLSearchParams[]> {
  const sent: URLSearchParams[] = []
  await page.route(path, async (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    sent.push(new URLSearchParams(route.request().postData() ?? ''))
    await route.fulfill({ status: 204 })
  })
  return sent
}
