// W1: the document shell, the policy, the fonts and the page-check helper, on the plain test page.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { minifyScript, readScript, seenScript } from '../dist/build/scripts.js'
import { classesIn, pruneStylesheet } from '../dist/styles/prune.js'
import { buildStylesheet } from '../dist/styles/stylesheet.js'
import { baseUrl, outDir, readManifest } from './support/env.js'
import { axe, checkPage, type Problems } from './support/page-check.js'

const PAGES = [
  { lang: 'fa', path: '/_test/', font: 'vazirmatn-nl' },
  { lang: 'en', path: '/en/_test/', font: 'atkinson-hyperlegible-next' },
] as const

test('D1: the bytes of <style> are the built stylesheet and the policy hash is theirs', () => {
  const dir = outDir('sample')
  const manifest = readManifest(dir)
  const whole = buildStylesheet('public', (name) => {
    const served = manifest.assets[name]
    if (served === undefined) throw new Error(`no asset ${name}`)
    return served
  })
  for (const { path } of PAGES) {
    const html = readFileSync(join(dir, manifest.publicDir, path, 'index.html'), 'utf8')
    const inlined = html.slice(html.indexOf('<style>') + 7, html.indexOf('</style>'))
    // (cr-11) the group's part of it: nothing that the whole does not hold, in the same order
    const used = classesIn([html], [seenScript(), minifyScript(readScript('site.js'))])
    const has = (name: string) => used.has(name)
    expect(pruneStylesheet(inlined, has)).toBe(pruneStylesheet(whole, has))
    const hash = createHash('sha256').update(inlined).digest('base64')
    expect(manifest.styleHashes).toContain(hash)
  }
})

for (const { lang, path, font } of PAGES) {
  test(`criterion 9: the page checks pass on the ${lang} test page`, async ({ browser }) => {
    expect(await checkPage(browser, `${baseUrl('sample')}${path}`)).toEqual([])
  })

  test(`criterion 4: the ${lang} test page requests one font file, preloaded from its own origin`, async ({
    page,
  }) => {
    const fonts: string[] = []
    page.on('request', (r) => {
      if (r.resourceType() === 'font' || r.url().endsWith('.woff2')) fonts.push(r.url())
    })
    await page.goto(`${baseUrl('sample')}${path}`)
    await page.evaluate(() => document.fonts.ready)
    expect(fonts).toHaveLength(1)
    expect(new URL(fonts[0] ?? '').origin).toBe(baseUrl('sample'))
    expect(fonts[0]).toContain(`/assets/${font}.`)
    const preload = page.locator('link[rel=preload][as=font]')
    await expect(preload).toHaveCount(1)
    expect(await preload.getAttribute('href')).toBe(new URL(fonts[0] ?? '').pathname)
  })
}

/** Response headers for a body we rewrote: no encoding, no length. */
function plain(headers: Record<string, string>): Record<string, string> {
  const out = { ...headers }
  delete out['content-encoding']
  delete out['content-length']
  return out
}

/** Serves the page with one inline style attribute added, headers unchanged. */
async function seedStyleAttribute(page: Page): Promise<void> {
  await page.route('**/_test/', async (route) => {
    const response = await route.fetch()
    const body = (await response.text()).replace('<main ', '<main style="color:red" ')
    await route.fulfill({ status: 200, headers: plain(response.headers()), body })
  })
}

test('architecture section 7, policy-can-fail: an inline style attribute is a violation', async ({
  browser,
}) => {
  const problems = await checkPage(browser, `${baseUrl('sample')}/_test/`, {
    prepare: seedStyleAttribute,
  })
  expect(problems.some((p) => p.startsWith('policy:'))).toBe(true)
})

test('criterion 9: the page check fails on a seeded axe violation', async ({ browser }) => {
  const problems = await checkPage(browser, `${baseUrl('sample')}/_test/`, {
    afterLoad: (page) =>
      page.evaluate(() => {
        document.querySelector('main')?.append(document.createElement('input'))
      }),
  })
  expect(problems.some((p) => p.startsWith('axe'))).toBe(true)
})

test('criterion 9: the page check fails on seeded sideways scrolling', async ({ browser }) => {
  const problems = await checkPage(browser, `${baseUrl('sample')}/_test/`, {
    afterLoad: (page) =>
      page.evaluate(() => {
        const wide = document.createElement('p')
        wide.textContent = 'wide'
        wide.style.width = '2400px'
        document.querySelector('main')?.append(wide)
      }),
  })
  expect(problems.some((p) => p.startsWith('scroll'))).toBe(true)
})

test('criterion 4: the page check fails on a seeded request to another origin', async ({
  browser,
}) => {
  const other = baseUrl('sample').replace('127.0.0.1', 'localhost')
  const problems = await checkPage(browser, `${baseUrl('sample')}/_test/`, {
    prepare: (page) =>
      page.route('**/_test/', async (route) => {
        const response = await route.fetch()
        const headers = plain(response.headers())
        delete headers['content-security-policy']
        const body = (await response.text()).replace(
          '</main>',
          `<img src="${other}/x.png" alt="" width="1" height="1"></main>`,
        )
        await route.fulfill({ status: 200, body, headers })
      }),
  })
  expect(problems.some((p) => p.startsWith('origin:'))).toBe(true)
})

test('page checks: a link too small to tap is still reported with the call bar hidden (companion to the target-size rule)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto(`${baseUrl('sample')}/en/_test/`)
  await page.evaluate(() => {
    const main = document.querySelector('main') ?? document.body
    for (const name of ['a', 'b']) {
      const a = document.createElement('a')
      a.href = `#${name}`
      a.textContent = name
      a.style.fontSize = '6px'
      a.style.lineHeight = '6px'
      main.prepend(a)
    }
  })
  const problems: Problems = []
  await axe(page, 'companion', problems)
  expect(problems.some((p) => p.includes('target-size'))).toBe(true)
})

test('seo-8: /favicon.ico and /apple-touch-icon.png answer 200 with their content types', async ({
  request,
}) => {
  for (const [path, type] of [
    ['/favicon.ico', 'image/vnd.microsoft.icon'],
    ['/apple-touch-icon.png', 'image/png'],
    ['/favicon.svg', 'image/svg+xml'],
  ] as const) {
    const res = await request.get(`${baseUrl('sample')}${path}`)
    expect(res.status(), path).toBe(200)
    expect(res.headers()['content-type'], path).toBe(type)
  }
})
