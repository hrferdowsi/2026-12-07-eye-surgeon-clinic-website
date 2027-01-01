// cr-3-T5 (BA-19, R29): on every area and topic page, in each language it exists in, the
// header's and the action bar's book links lead to the language's booking page with that page's
// area id as fragment; every other built page keeps the plain booking address. The area and topic
// pages are read from content/ (areas/<id>.md, topics/<area>/<slug>.md), so a new page is covered
// without changing this test. The walk is every HTML page of the sample build (the real content,
// the test pages and the gallery's renderings of the server's pages), opened without script on
// the test server, so it reads what a reader gets before any script runs.
import { readdirSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { paths, type Lang } from '@clinic/shared'
import { expect, test } from '@playwright/test'
import { baseUrl, outDir, readManifest } from './support/env.js'

const CONTENT = fileURLToPath(new URL('../../content/', import.meta.url))

const dirs = (dir: string): string[] =>
  readdirSync(dir).filter((n) => statSync(join(dir, n)).isDirectory())
const ids = (dir: string): string[] =>
  readdirSync(dir)
    .filter((n) => n.endsWith('.md'))
    .map((n) => n.slice(0, -3))

/** Each area and topic page's address, with its area id, from the content files. */
function areaPages(): Map<string, string> {
  const pages = new Map<string, string>()
  for (const lang of dirs(CONTENT).filter((d) => d !== 'photos') as Lang[]) {
    const areas = join(CONTENT, lang, 'areas')
    for (const area of ids(areas)) pages.set(paths.area(lang, area), area)
    const topics = join(CONTENT, lang, 'topics')
    if (!dirs(join(CONTENT, lang)).includes('topics')) continue
    for (const area of dirs(topics))
      for (const slug of ids(join(topics, area))) pages.set(paths.topic(lang, area, slug), area)
  }
  return pages
}

/** Every built HTML page's address. */
function builtPages(): string[] {
  const root = join(outDir('sample'), readManifest(outDir('sample')).publicDir)
  const found: string[] = []
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name)
      if (statSync(full).isDirectory()) walk(full)
      else if (name.endsWith('.html')) {
        const rel = `/${relative(root, full).split(sep).join('/')}`
        found.push(rel.endsWith('/index.html') ? rel.slice(0, -'index.html'.length) : rel)
      }
    }
  }
  walk(root)
  return found.sort()
}

test('BA-19, R29: area and topic pages book with their area; every other page books plainly', async ({
  browser,
}) => {
  // Some 800 pages since cr-11-T122 built each one in every state of its services.
  test.setTimeout(360_000)
  const expected = areaPages()
  const built = builtPages()
  expect(expected.size, 'area and topic pages in content/').toBeGreaterThan(20)
  for (const path of expected.keys()) expect(built, `${path} is built`).toContain(path)

  const context = await browser.newContext({ javaScriptEnabled: false })
  await context.route('**/*', (route) =>
    route.request().resourceType() === 'document' ? route.continue() : route.abort(),
  )
  const page = await context.newPage()
  const problems: string[] = []
  let withLinks = 0
  for (const path of built) {
    const res = await page.goto(`${baseUrl('sample')}${path}`, { waitUntil: 'domcontentloaded' })
    expect([200, 404, 500], path).toContain(res?.status())
    // One question a page: over a thousand pages, each trip to the browser counts on a slow machine.
    const { lang, header, bar } = await page.evaluate(() => {
      const hrefs = (selector: string) =>
        [...document.querySelectorAll(selector)].map((a) => a.getAttribute('href'))
      return {
        lang: document.documentElement.lang as Lang,
        header: hrefs('a.top__book'),
        bar: hrefs('.bar a.btn:not(.bar__call)'),
      }
    })
    // (cr-11-T122) a page of a switched-off state books as the page of the same path
    const area = expected.get(path.replace(/^\/_state\/[abc]+/, ''))
    const want = area === undefined ? paths.booking(lang) : `${paths.booking(lang)}#${area}`
    if (area !== undefined && (header.length !== 1 || bar.length !== 1))
      problems.push(
        `${path}: header ${String(header.length)}, bar ${String(bar.length)} book links`,
      )
    for (const href of [...header, ...bar])
      if (href !== want) problems.push(`${path}: ${String(href)}, not ${want}`)
    if (header.length + bar.length > 0) withLinks++
  }
  await context.close()
  expect(problems).toEqual([])
  // The walk read real pages: more pages carry book links than the area and topic pages alone.
  expect(withLinks).toBeGreaterThan(expected.size)
})
