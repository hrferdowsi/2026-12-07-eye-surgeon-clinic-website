// cr-4-T15 (BA-32 to BA-34, MK-25, MK-26, DS-39 to DS-41) and cr-4-T14 (DS-42) in Chromium: the
// Dushanbe section in English, Arabic and Tajik, the Tajik home panel, and the photograph in its two states.
// The sample and filled builds come from the global setup (consent mark set, as config/site.yaml
// has it since cr-5: BA-36); a third build here unsets the mark in a test configuration (BA-34).
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { paths, type Lang } from '@clinic/shared'
import { configTree } from '@clinic/shared/fixtures'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { stringify } from 'yaml'
import { buildSite } from '../dist/build/build.js'
import { REAL_CONTENT } from '../test/support/content-fixture.js'
import { baseUrl } from './support/env.js'
import { checkPage } from './support/page-check.js'
import { startServer, type StaticServer } from './support/server.js'

// One worker runs this file in order, so the photograph's build is made once.
test.describe.configure({ mode: 'default' })

/** (cr-11-T85, BA-121) Not Persian: cr-11-abroad-fa.spec.ts holds what its page is without it. */
const LANGS: readonly Lang[] = ['en', 'ar', 'tg']
const productRoot = fileURLToPath(new URL('../../', import.meta.url))

let unset: StaticServer

test.beforeAll(async () => {
  test.setTimeout(240_000)
  const dir = mkdtempSync(join(tmpdir(), 'web-dushanbe-unset-'))
  const tree = configTree('sample') as {
    photos: { dushanbe: { consent_confirmed: { value: boolean } } }
  }
  tree.photos.dushanbe.consent_confirmed.value = false
  const configPath = join(dir, 'site.unset.yaml')
  writeFileSync(configPath, stringify(tree))
  const outDir = join(dir, 'out')
  await buildSite({ productRoot, configPath, outDir, contentDir: REAL_CONTENT, testPages: true })
  unset = await startServer(outDir)
})

test.afterAll(async () => {
  await unset.close()
})

async function open(browser: Browser, url: string, width: number, height = 640): Promise<Page> {
  const context = await browser.newContext({ viewport: { width, height } })
  const page = await context.newPage()
  await page.goto(url, { waitUntil: 'load' })
  return page
}

const top = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((e) => e.getBoundingClientRect().top + window.scrollY)

for (const lang of LANGS)
  test(`DS-39, BA-32 ${lang}: at 360 px the button to the form is above the place's number, nothing scrolls sideways at 320 px, and the button puts focus on the form's heading`, async ({
    browser,
  }) => {
    const page = await open(browser, `${baseUrl('sample')}${paths.abroad(lang)}`, 360)
    const button = await top(page, '#dushanbe ~ .dush__acts .btn')
    const tel = await top(page, '.dush__call a[href="tel:+992446400102"]')
    expect(button).toBeLessThan(tel)
    await expect(page.locator('.dush__call bdi')).toHaveCSS('unicode-bidi', 'isolate')
    await page.locator('#dushanbe ~ .dush__acts .btn').click()
    await expect(page.locator('#h-form')).toBeFocused()
    await page.setViewportSize({ width: 320, height: 640 })
    const sideways = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    )
    expect(sideways).toBe(false)
    await page.context().close()
  })

test('DS-40, BA-33, BA-9: on /tg/ at 360 by 640 the first screen is unchanged and the Dushanbe panel starts below it, before the box for patients abroad', async ({
  browser,
}) => {
  for (const base of [baseUrl('sample'), unset.url]) {
    const page = await open(browser, `${base}${paths.home('tg')}`, 360)
    const panel = await top(page, '.dush--panel')
    expect(panel).toBeGreaterThanOrEqual(640)
    expect(panel).toBeLessThan(await top(page, '#h-abroad'))
    // BA-9: the name, a call and a book control and the office number, without scrolling.
    for (const selector of ['#name', '.hero__actions .btn', '.hero__actions .btn--line bdi']) {
      const box = await page.locator(selector).first().boundingBox()
      expect(box, selector).not.toBeNull()
      expect((box?.y ?? 0) + (box?.height ?? 0), selector).toBeLessThanOrEqual(640)
    }
    await page.context().close()
  }
})

test('BA-34, DS-41: with the consent mark unset in a test configuration no page of the three or /tg/ draws a figure or an empty box', async ({
  browser,
}) => {
  for (const path of [...LANGS.map((l) => paths.abroad(l)), paths.home('tg')]) {
    const page = await open(browser, `${unset.url}${path}`, 360)
    await expect(page.locator('.dush__photo, .dush img')).toHaveCount(0)
    await page.context().close()
  }
})

test('BA-36, MK-26, DS-41: with the delivered configuration (mark set), the photograph is lazy, below the first screen at 360 by 640, whole, and moves nothing when it loads', async ({
  browser,
}) => {
  for (const path of [...LANGS.map((l) => paths.abroad(l)), paths.home('tg')]) {
    const page = await open(browser, `${baseUrl('sample')}${path}`, 360)
    const img = page.locator('.dush__photo img')
    await expect(img).toHaveCount(1)
    await expect(img).toHaveAttribute('loading', 'lazy')
    expect(await top(page, '.dush__photo img')).toBeGreaterThanOrEqual(640)
    // Its box is sized before the file arrives: the 800 by 473 proportion, nothing cropped.
    const before = await img.boundingBox()
    expect(before?.height ?? 0).toBeGreaterThan(0)
    expect((before?.width ?? 0) / (before?.height ?? 1)).toBeCloseTo(800 / 473, 1)
    const below = await top(page, 'footer')
    await img.scrollIntoViewIfNeeded()
    await expect.poll(() => img.evaluate((i) => (i as HTMLImageElement).complete)).toBe(true)
    expect(await top(page, 'footer')).toBe(below)
    await page.context().close()
  }
})

const CHECKED: { path: string; label: string; base: () => string }[] = [
  ...LANGS.map((l) => ({
    path: paths.abroad(l),
    label: 'WhatsApp set',
    base: () => baseUrl('filled'),
  })),
  ...LANGS.map((l) => ({
    path: paths.abroad(l),
    label: 'photograph shown, delivered configuration',
    base: () => baseUrl('sample'),
  })),
  {
    path: paths.home('tg'),
    label: 'photograph shown, delivered configuration',
    base: () => baseUrl('sample'),
  },
  { path: paths.home('tg'), label: 'consent mark unset', base: () => unset.url },
]

for (const c of CHECKED)
  test(`criterion 9: the page checks pass on ${c.path} with the Dushanbe parts (${c.label})`, async ({
    browser,
  }) => {
    expect(await checkPage(browser, `${c.base()}${c.path}`)).toEqual([])
  })
