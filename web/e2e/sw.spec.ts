// (cr-4-T8, architecture 3.8 "Repeat visits" and "Tests", D25, standards 13c) The service worker in
// Chromium. One site per test: the `sample` build's public files (linked, not copied), its sw.js
// written here by the build's own generator (so a test can change the build id or turn on the
// kill switch between two visits on the same origin), and stand-ins at the patient and staff
// addresses the backend would answer, served 200 without `no-store`, so that only the allow-list
// keeps them out of the caches.
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { paths } from '@clinic/shared'
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { serviceWorker } from '../dist/build/scripts.js'
import { outDir } from './support/env.js'
import { startServer, type Place, type StaticServer } from './support/server.js'

test.use({ serviceWorkers: 'allow', locale: 'fa' })

const SAMPLE = outDir('sample')
const TOPIC = paths.topic('fa', 'strabismus', 'children')
/** Addresses the worker must never store (standards 13c), as the backend would serve them. */
const PRIVATE = [
  '/booking/',
  '/booking/done/k3y5ampl3k3y5ampl3k3y/',
  '/booking/done/k3y5ampl3k3y5ampl3k3y/visit.ics',
  '/request/done/k3y5ampl3k3y5ampl3k3y/',
  '/check/',
  '/staff/',
  '/staff/day/',
]

interface Settings {
  id: string
  kill: boolean
  assets: string
  pages: string[]
  fresh: string[]
}

const built: Settings = JSON.parse(
  /\/\*settings\*\/ (\{.*\})/.exec(readFileSync(join(SAMPLE, 'public', 'sw.js'), 'utf8'))?.[1] ??
    'null',
) as Settings

interface Site {
  url: string
  /** Where the visitor is and how slow `/` is. */
  place: Place
  /** Writes sw.js as a build with this id (and the kill switch) would. */
  release: (id: string, kill?: boolean) => void
  /** Puts another page at an address of the backend's. */
  serve: (path: string, html: string) => void
  close: () => Promise<void>
}

async function site(): Promise<Site> {
  const root = mkdtempSync(join(tmpdir(), 'web-sw-'))
  const pub = join(root, 'public')
  mkdirSync(pub)
  for (const f of ['manifest.json', 'site.config.json'])
    copyFileSync(join(SAMPLE, f), join(root, f))
  for (const name of readdirSync(join(SAMPLE, 'public')))
    if (!name.startsWith('sw.js')) symlinkSync(join(SAMPLE, 'public', name), join(pub, name))
  const stand = readFileSync(join(SAMPLE, 'public', 'fa', 'index.html'), 'utf8').replace(
    '<main id="main">',
    '<main id="main"><p data-private="1">stand-in</p>',
  )
  for (const p of PRIVATE) {
    const file = p.endsWith('/') ? join(pub, p, 'index.html') : join(pub, p)
    mkdirSync(join(file, '..'), { recursive: true })
    writeFileSync(file, p.endsWith('.ics') ? 'BEGIN:VCALENDAR\nEND:VCALENDAR\n' : stand)
  }
  const release = (id: string, kill = false) => {
    writeFileSync(join(pub, 'sw.js'), serviceWorker({ ...built, buildId: id, kill }))
  }
  release('one')
  const place: Place = { country: null, delay: 0 }
  const server: StaticServer = await startServer(root, 0, place)
  const serve = (path: string, html: string) => {
    writeFileSync(join(pub, path, 'index.html'), html)
  }
  return { url: server.url, place, release, serve, close: server.close }
}

/** Records policy violations, console errors and failed requests of every page in the context. */
function watch(context: BrowserContext): string[] {
  const problems: string[] = []
  void context.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      console.error(`Content Security Policy violation: ${e.violatedDirective}`)
    })
  })
  context.on('page', (page) => {
    page.on('console', (m) => {
      if (m.type() === 'error') problems.push(m.text())
    })
    page.on('pageerror', (e) => problems.push(e.message))
  })
  return problems
}

/** Every URL path held in any cache, by cache name. */
const held = (page: Page) =>
  page.evaluate(async () => {
    const out: Record<string, string[]> = {}
    for (const name of await caches.keys()) {
      const keys = await (await caches.open(name)).keys()
      out[name] = keys.map((r) => new URL(r.url).pathname).sort()
    }
    return out
  })

const allHeld = async (page: Page) => Object.values(await held(page)).flat()

const registrations = (page: Page) =>
  page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)

/** Waits until the worker is active and controls the page. */
async function controlled(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
    .toBe(true)
}

async function context(browser: Browser, locale = 'fa'): Promise<BrowserContext> {
  return browser.newContext({ serviceWorkers: 'allow', locale })
}

test('a second visit to the home page and a topic page with the network off is served by the worker, with the office phone on it', async ({
  browser,
}) => {
  const s = await site()
  const ctx = await context(browser)
  const problems = watch(ctx)
  const page = await ctx.newPage()
  await page.goto(`${s.url}/`)
  await controlled(page)
  // The first page was loaded before the worker: site.js names it and its files once.
  await expect.poll(async () => (await held(page))['pages-one'] ?? []).toContain('/')
  await page.goto(`${s.url}${TOPIC}`)
  await expect.poll(async () => (await held(page))['pages-one'] ?? []).toContain(TOPIC)
  const phone = await page.locator('a[href^="tel:"]').first().getAttribute('href')

  // Offline, a lazy picture the online visit never fetched is not in the cache, so the browser
  // reports it as failed. That is lazy-loading, not the worker: such a failure is allowed for a
  // fingerprinted picture only, and any other failed request is still a problem.
  const failed: string[] = []
  // The worker's own network attempts fail offline by design (it then answers from its cache);
  // only the pages' requests count here.
  ctx.on('requestfailed', (r) => {
    if (r.serviceWorker() === null) failed.push(new URL(r.url()).pathname)
  })
  await ctx.setOffline(true)
  for (const path of ['/', TOPIC]) {
    const res = await page.goto(`${s.url}${path}`)
    expect(res?.fromServiceWorker(), path).toBe(true)
    expect(res?.status(), path).toBe(200)
    await expect(page.locator('h1').first(), path).toBeVisible()
    await expect(page.locator(`a[href="${phone ?? ''}"]`).first(), path).toBeAttached()
    // The fingerprinted files came from the cache too: the stylesheet is inline, the font loaded.
    const font = await page.evaluate(async () => {
      await document.fonts.ready
      return [...document.fonts].some((f) => f.status === 'loaded')
    })
    expect(font, path).toBe(true)
  }
  await ctx.setOffline(false)
  for (const p of failed) expect(p, p).toMatch(/^\/assets\/[^/]+\.(?:avif|webp|jpg)$/)
  const loadErrors = problems.filter((m) => m.startsWith('Failed to load resource:'))
  expect(loadErrors.length).toBeLessThanOrEqual(failed.length)
  expect(problems.filter((m) => !loadErrors.includes(m))).toEqual([])
  await ctx.close()
  await s.close()
})

test('cr-11-T25, D53: after a booking the office page opens without a connection, and the ticket is in no cache', async ({
  browser,
}) => {
  const s = await site()
  const done = '/booking/done/k3y5ampl3k3y5ampl3k3y/'
  // The confirmation itself, at its address, in place of the stand-in.
  s.serve(done, readFileSync(join(SAMPLE, 'public', '_gallery', 'ticket', 'index.html'), 'utf8'))
  for (const before of [[], ['/']]) {
    const ctx = await context(browser)
    const page = await ctx.newPage()
    for (const p of before) {
      await page.goto(`${s.url}${p}`)
      await controlled(page)
    }
    await page.goto(`${s.url}${done}`)
    await expect.poll(() => allHeld(page)).toContain(paths.office('fa'))
    expect(await allHeld(page)).not.toContain(done)
    await ctx.setOffline(true)
    const res = await page.goto(`${s.url}${paths.office('fa')}`)
    expect(res?.fromServiceWorker()).toBe(true)
    await expect(page.locator('h1').first()).toBeVisible()
    await ctx.setOffline(false)
    await ctx.close()
  }
  await s.close()
})

test('the first visit makes no new request before load; after load only /sw.js and the opened page and files once more', async ({
  browser,
}) => {
  const s = await site()
  const requestsOf = async (allow: boolean) => {
    const ctx = await browser.newContext({
      serviceWorkers: allow ? 'allow' : 'block',
      locale: 'fa',
    })
    const page = await ctx.newPage()
    const before: string[] = []
    const after: string[] = []
    let loaded = false
    page.on('load', () => (loaded = true))
    ctx.on('request', (r) => (loaded ? after : before).push(new URL(r.url()).pathname))
    await page.goto(`${s.url}/`, { waitUntil: 'load' })
    if (allow) await expect.poll(async () => (await held(page))['pages-one'] ?? []).toContain('/')
    // Both runs wait until the network is quiet, so a lazy picture the page asks for after load
    // is asked for in both (the worker run used to wait longer, for its cache, and the cold run
    // closed first: the after-load comparison then failed by timing).
    await page.waitForLoadState('networkidle')
    await ctx.close()
    return { before, after }
  }
  const cold = await requestsOf(false)
  const withWorker = await requestsOf(true)
  // Registration waits for load: nothing new before it. The comparison covers pages, scripts and
  // /sw.js. A fingerprinted /assets/ file (a lazy picture) starts before or after load, or not at
  // all, by the browser's lazy-loading, not the worker, so one the cold run never requested is
  // ignored here (sw-first-visit-test-flaky, sit run 49240867874).
  const coldAll = new Set([...cold.before, ...cold.after])
  expect(withWorker.before).not.toContain('/sw.js')
  for (const p of withWorker.before) {
    if (p.startsWith('/assets/') && !coldAll.has(p)) continue
    expect(coldAll.has(p), p).toBe(true)
  }
  // After load: the worker itself, and the opened page and files fetched once more.
  for (const p of withWorker.after) expect(p === '/sw.js' || coldAll.has(p), p).toBe(true)
  expect(withWorker.after).toContain('/sw.js')
  await s.close()
})

test('after visiting the booking page, a ticket, its calendar file, a request outcome, the check page and staff pages, no cache holds any of them', async ({
  browser,
}) => {
  const s = await site()
  const ctx = await context(browser)
  const page = await ctx.newPage()
  await page.goto(`${s.url}/`)
  await controlled(page)
  for (const p of PRIVATE) {
    const res = await page.request.get(`${s.url}${p}`)
    expect(res.status(), p).toBe(200)
    if (!p.endsWith('.ics')) {
      const nav = await page.goto(`${s.url}${p}`)
      expect(nav?.fromServiceWorker(), p).toBe(false)
      await page.goto(`${s.url}${p}`)
    }
  }
  await page.goto(`${s.url}${TOPIC}`)
  await expect.poll(async () => (await held(page))['pages-one'] ?? []).toContain(TOPIC)
  const all = await allHeld(page)
  for (const p of PRIVATE) expect(all, p).not.toContain(p)
  for (const p of all)
    expect(p, p).not.toMatch(/^\/(?:(?:en|ar|tg)\/)?(?:booking|request|check|staff|preview)\b/)
  // Offline, a private page is not there to show.
  await ctx.setOffline(true)
  await expect(page.goto(`${s.url}/check/`)).rejects.toThrow()
  await ctx.setOffline(false)
  await ctx.close()
  await s.close()
})

test('cr-11-T118, D56: / is the network’s page: a changed country shows the new language at once; without a connection, or slower than 4 s, the copy this device had last opens', async ({
  browser,
}) => {
  test.setTimeout(60_000)
  const s = await site()
  const ctx = await context(browser)
  const page = await ctx.newPage()
  const visit = async () => {
    const from = Date.now()
    const res = await page.goto(`${s.url}/`, { waitUntil: 'commit' })
    const took = Date.now() - from
    await page.waitForLoadState('load')
    return {
      lang: await page.locator('html').getAttribute('lang'),
      worker: res?.fromServiceWorker() ?? false,
      took,
    }
  }
  s.place.country = 'IR'
  expect(await visit()).toMatchObject({ lang: 'fa', worker: false })
  await controlled(page)
  await expect.poll(async () => (await held(page))['pages-one'] ?? []).toContain('/')
  s.place.country = 'TJ'
  expect(await visit()).toMatchObject({ lang: 'tg', worker: true })
  await ctx.setOffline(true)
  expect(await visit()).toMatchObject({ lang: 'tg', worker: true })
  await expect(page.locator('a[href^="tel:"]').first()).toBeAttached()
  await ctx.setOffline(false)

  s.place.country = 'IQ'
  s.place.delay = 9000
  const slow = await visit()
  expect(slow).toMatchObject({ lang: 'tg', worker: true })
  expect(slow.took).toBeGreaterThanOrEqual(3900)
  expect(slow.took).toBeLessThan(8000)
  // The late answer is kept, and a slow line that answers within 4 s is waited for.
  await expect
    .poll(
      () => page.evaluate(async () => (await (await caches.match('/'))?.text())?.slice(0, 80)),
      { timeout: 20_000 },
    )
    .toContain('lang="ar"')
  s.place.country = 'TJ'
  s.place.delay = 1000
  expect(await visit()).toMatchObject({ lang: 'tg', worker: true })
  await ctx.close()
  await s.close()
})

test('a new build id empties the old caches; the pages cache keeps at most 60 pages', async ({
  browser,
}) => {
  const s = await site()
  const ctx = await context(browser)
  const problems = watch(ctx)
  const page = await ctx.newPage()
  await page.goto(`${s.url}/`)
  await controlled(page)
  const pages = built.pages.filter((p) => p !== '/').slice(0, 64)
  expect(pages.length).toBeGreaterThan(60)
  for (const p of pages) await page.goto(`${s.url}${p}`)
  await expect.poll(async () => ((await held(page))['pages-one'] ?? []).length).toBe(60)
  const kept = (await held(page))['pages-one'] ?? []
  // The oldest go first: the last page visited is kept, the first (the root) is not.
  expect(kept).toContain(pages[pages.length - 1])
  expect(kept).not.toContain('/')

  s.release('two')
  await page.goto(`${s.url}/`)
  await expect
    .poll(async () => Object.keys(await held(page)).filter((k) => k.endsWith('-one')), {
      timeout: 20_000,
    })
    .toEqual([])
  // The new worker stores what is opened next under the new id.
  await page.goto(`${s.url}${TOPIC}`)
  await expect.poll(async () => (await held(page))['pages-two'] ?? []).toContain(TOPIC)
  expect(problems).toEqual([])
  await ctx.close()
  await s.close()
})

test('SW_KILL: the kill build unregisters the worker and deletes its caches on the next visit; the policy reports no violation', async ({
  browser,
}) => {
  const s = await site()
  const ctx = await context(browser)
  const problems = watch(ctx)
  const page = await ctx.newPage()
  await page.goto(`${s.url}/`)
  await controlled(page)
  await expect.poll(async () => (await allHeld(page)).length).toBeGreaterThan(0)
  expect(await registrations(page)).toBe(1)

  s.release('one', true)
  await page.goto(`${s.url}${TOPIC}`)
  await expect
    .poll(async () => ({ registrations: await registrations(page), caches: await held(page) }), {
      timeout: 20_000,
    })
    .toEqual({ registrations: 0, caches: {} })
  // A later visit leaves nothing behind either.
  await page.goto(`${s.url}/`)
  await expect
    .poll(async () => ({ registrations: await registrations(page), caches: await held(page) }), {
      timeout: 20_000,
    })
    .toEqual({ registrations: 0, caches: {} })
  expect(problems).toEqual([])
  await ctx.close()
  await s.close()
})
