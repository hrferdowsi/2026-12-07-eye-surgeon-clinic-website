// cr-4-9 regression (cr-4-T8, second round): the service worker for repeat visits. Architecture 3.8 "Repeat visits",
// BA-26 (cache warm), MK-24 (what the browser keeps), contracts/content-and-config.md "What the browser keeps",
// standards 13c. Chromium. Every test is its own browser profile, so no cache is shared between tests.
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { bookVisit } from './cr2-support.js'
import { allSitemapPaths } from './cr3-support.js'
import { must } from './cr4-support.js'

interface Entry {
  cache: string
  path: string
  url: string
  status: number
  cacheControl: string
}

/** Everything the page's origin keeps in the Cache API. */
async function cached(page: Page): Promise<Entry[]> {
  return page.evaluate(async () => {
    const out: {
      cache: string
      path: string
      url: string
      status: number
      cacheControl: string
    }[] = []
    for (const name of await caches.keys()) {
      const c = await caches.open(name)
      for (const req of await c.keys()) {
        const res = await c.match(req)
        out.push({
          cache: name,
          path: new URL(req.url).pathname,
          url: req.url,
          status: res?.status ?? 0,
          cacheControl: res?.headers.get('Cache-Control') ?? '',
        })
      }
    }
    return out
  })
}

/** Waits for the worker to control the page. */
async function controlled(page: Page) {
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
}

/** Waits until the cache holds `path`. */
async function holds(page: Page, path: string) {
  await expect
    .poll(async () => (await cached(page)).some((e) => e.path === path), {
      message: `the cache holds ${path}`,
      timeout: 30_000,
    })
    .toBe(true)
}

/** A visitor's first visit to `path`: the worker is registered after load, takes control, and keeps that page. */
async function firstVisit(page: Page, path: string) {
  await page.goto(path)
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
  await controlled(page)
  await holds(page, path.split('#')[0] ?? path)
}

async function track(ctx: BrowserContext) {
  const violations: string[] = []
  await ctx.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      ;(window as unknown as { __csp?: string[] }).__csp = [
        ...((window as unknown as { __csp?: string[] }).__csp ?? []),
        `${e.violatedDirective} ${e.blockedURI}`,
      ]
    })
  })
  return violations
}

test('cr-4-9 (T8): the worker is registered after the page has loaded, never before, and the first visit asks for nothing else new', async ({
  page,
  context,
  baseURL,
}) => {
  const origin = new URL(must(baseURL, 'baseURL')).origin
  const log: string[] = []
  context.on('request', (r) => log.push(r.url().replace(origin, '')))
  page.on('load', () => log.push('LOAD'))
  await page.goto('/en/')
  await controlled(page)
  const loadAt = log.indexOf('LOAD')
  expect(loadAt).toBeGreaterThan(0)
  const swAt = log.indexOf('/sw.js')
  expect(swAt, 'the worker file is fetched').toBeGreaterThan(-1)
  expect(swAt, '/sw.js after the load event').toBeGreaterThan(loadAt)
  const foreign = log.filter((u) => u !== 'LOAD' && !u.startsWith('/') && !u.startsWith('data:'))
  expect(foreign).toEqual([])
})

test('cr-4-9 (T8): a second visit to the home page and to a topic page, with the network off, is served by the worker', async ({
  page,
  context,
}) => {
  const topic = '/en/strabismus/children/'
  await firstVisit(page, '/en/')
  await page.goto(topic)
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
  await holds(page, topic)
  await page.goto('/en/')
  await context.setOffline(true)
  try {
    await page.goto('/en/')
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
    // The office's phone is on the offline page (the reason for the worker).
    await expect(page.locator('a[href^="tel:"]').first()).toBeVisible()
    await page.goto(topic)
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
    // A page never opened is not in the cache: nothing is fetched ahead.
    await expect(page.goto('/en/about/')).rejects.toThrow()
  } finally {
    await context.setOffline(false)
  }
})

test('cr-4-9 (T8): the stylesheet and script files come from the cache offline too, so the offline page is not bare', async ({
  page,
  context,
}) => {
  await firstVisit(page, '/en/')
  await page.reload()
  await controlled(page)
  // The pictures are lazy, and neither the load event nor the first stored file says they have
  // arrived: look at each, then wait until everything the page asked for is stored. Offline, only
  // what the visitor opened can be shown.
  const pictures = () =>
    page.evaluate(async () => {
      const shown = [...document.images].filter((i) => i.getClientRects().length > 0)
      for (const picture of shown) {
        picture.scrollIntoView({ block: 'center', behavior: 'instant' })
        await picture.decode()
      }
      return shown.map((i) => new URL(i.currentSrc).pathname)
    })
  const seen = await pictures()
  expect(seen.length, 'the home page has pictures').toBeGreaterThan(1)
  await expect
    .poll(async () => {
      const kept = new Set((await cached(page)).map((e) => e.path))
      const asked = await page.evaluate(() =>
        performance
          .getEntriesByType('resource')
          .map((r) => new URL(r.name).pathname)
          .filter((p) => p.startsWith('/assets/')),
      )
      return [...seen, ...asked].filter((p) => !kept.has(p))
    })
    .toEqual([])
  await context.setOffline(true)
  try {
    const failed: string[] = []
    page.on('requestfailed', (r) => failed.push(r.url()))
    await page.goto('/en/')
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
    const styled = await page.evaluate(() =>
      [...document.styleSheets].reduce((n, s) => {
        try {
          return n + s.cssRules.length
        } catch {
          return n
        }
      }, 0),
    )
    expect(styled).toBeGreaterThan(10)
    await pictures()
    expect(failed.filter((u) => u.includes('/assets/'))).toEqual([])
  } finally {
    await context.setOffline(false)
  }
})

test('cr-4-9 (T8): after the booking page, a ticket, the check page, the request page and a staff page, no cache holds any of them', async ({
  page,
}) => {
  await firstVisit(page, '/en/')
  const visited = ['/booking/', '/en/booking/', '/check/', '/en/check/', '/en/abroad/', '/staff/']
  for (const path of visited) {
    await page.goto(path)
    await controlled(page)
    await expect(page.locator('body')).not.toBeEmpty()
  }
  const { reference } = await bookVisit(page, 'en', {
    time: '19:15',
    phone: `0912 ${String(Date.now()).slice(-3)} ${String(Math.floor(1000 + Math.random() * 8999))}`,
  })
  expect(reference).toMatch(/^\d{8}$/)
  const ticket = new URL(page.url()).pathname
  expect(ticket).toMatch(/\/booking\/done\//)
  await page.goto('/en/check/')
  await page.goto('/en/')
  // Let any pending worker work finish: the home page copy is refreshed in the background.
  await holds(page, '/en/')
  const keep = await cached(page)
  const bad = keep.filter((e) =>
    /^\/(?:(?:en|ar|tg)\/)?(?:booking|request|check|staff|preview)(?:\/|$)|visit\.ics$|\/done\//.test(
      e.path,
    ),
  )
  expect(bad.map((e) => e.path)).toEqual([])
  expect(keep.map((e) => e.path)).not.toContain(ticket)
  expect(keep.filter((e) => e.url.includes('?'))).toEqual([])
  expect(keep.filter((e) => e.status !== 200)).toEqual([])
  expect(keep.filter((e) => /no-store/i.test(e.cacheControl))).toEqual([])
})

test('cr-4-9 (T8): with the network off, the booking and check pages do not open from the cache', async ({
  page,
  context,
}) => {
  await firstVisit(page, '/en/')
  await page.goto('/en/booking/')
  await page.goto('/en/check/')
  await context.setOffline(true)
  try {
    await expect(page.goto('/en/booking/')).rejects.toThrow()
    await expect(page.goto('/en/check/')).rejects.toThrow()
  } finally {
    await context.setOffline(false)
  }
})

test('cr-4-9 (T8): only same-origin public pages and fingerprinted files are stored, in caches named for the build', async ({
  page,
  baseURL,
}) => {
  const origin = new URL(must(baseURL, 'baseURL')).origin
  await firstVisit(page, '/en/')
  await page.goto('/')
  await page.goto('/ar/')
  await page.goto('/en/privacy/')
  await controlled(page)
  await holds(page, '/ar/')
  const keep = await cached(page)
  expect(keep.length).toBeGreaterThan(2)
  for (const e of keep) {
    expect(e.url.startsWith(origin), e.url).toBe(true)
    expect(e.cache, e.url).toMatch(/^(pages|assets)-./)
    if (e.cache.startsWith('assets-')) expect(e.path, e.url).toMatch(/^\/assets\//)
  }
  const names = new Set(keep.map((e) => e.cache.replace(/^(pages|assets)-/, '')))
  expect(names.size, 'both caches carry the one build id').toBe(1)
})

test('cr-4-9 (T8): the pages cache keeps at most 60 entries', async ({ page, request }) => {
  const pages = (await allSitemapPaths(request)).filter((p) => !p.endsWith('.xml'))
  expect(pages.length).toBeGreaterThan(65)
  await firstVisit(page, pages[0] ?? '/')
  for (const path of pages.slice(0, 70)) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
  }
  await expect
    .poll(async () => (await cached(page)).filter((e) => e.cache.startsWith('pages-')).length, {
      timeout: 30_000,
    })
    .toBeLessThanOrEqual(60)
  expect((await cached(page)).filter((e) => e.cache.startsWith('pages-')).length).toBeGreaterThan(
    40,
  )
})

test('cr-4-9 (T8): a new worker takes over and deletes every older cache (the new build id)', async ({
  page,
}) => {
  await firstVisit(page, '/en/')
  await page.evaluate(async () => {
    for (const name of ['pages-old-build', 'assets-old-build', 'something-else']) {
      const c = await caches.open(name)
      await c.put('/old-entry', new Response('old'))
    }
    // A release changes sw.js: unregistering and registering again installs and activates a worker afresh.
    const reg = await navigator.serviceWorker.getRegistration('/')
    await reg?.unregister()
  })
  await page.goto('/en/about/')
  await expect
    .poll(async () => page.evaluate(() => caches.keys()), { timeout: 30_000 })
    .not.toContain('pages-old-build')
  const names = await page.evaluate(() => caches.keys())
  expect(names).not.toContain('assets-old-build')
  expect(names).not.toContain('something-else')
  expect(names.every((n) => /^(pages|assets)-./.test(n))).toBe(true)
})

test('cr-4-9 (T8): a site rebuilt with SW_KILL=1 (a real build) removes the worker and its caches on the next visit', async ({
  page,
}) => {
  test.setTimeout(240_000)
  const root = fileURLToPath(new URL('../', import.meta.url))
  const scratch = mkdtempSync(join(tmpdir(), 'clinic-e2e-kill-'))
  const run = (cmd: string, args: string[], env: Record<string, string>) =>
    execFileSync(cmd, args, { cwd: root, env: { ...process.env, ...env }, stdio: 'pipe' })
  const outA = join(scratch, 'out-a')
  const outKill = join(scratch, 'out-kill')
  run('node', ['web/dist/build/cli.js'], { OUT_DIR: outA })
  run('node', ['web/dist/build/cli.js'], { OUT_DIR: outKill, SW_KILL: '1' })
  const port = String(Number(process.env.E2E_PORT ?? '4120') + 1)
  const env = (out: string) => ({
    ...process.env,
    NODE_ENV: 'development',
    HOST: '127.0.0.1',
    PORT: port,
    OUT_DIR: out,
    DATABASE_PATH: join(scratch, 'clinic.db'),
    BACKUP_DIR: join(scratch, 'backups'),
    FAKE_NOW: '2026-12-12T08:00:00+03:30',
    LOG_LEVEL: 'warn',
  })
  const base = `http://127.0.0.1:${port}`
  const start = async (out: string) => {
    const child = spawn('node', ['backend/dist/main.js'], {
      cwd: root,
      stdio: 'ignore',
      env: env(out),
    })
    servers.push(child)
    await expect
      .poll(
        async () =>
          fetch(`${base}/healthz`)
            .then((r) => r.status)
            .catch(() => 0),
        { timeout: 60_000 },
      )
      .toBe(200)
    return child
  }
  const servers: ChildProcess[] = []
  try {
    const first = await start(outA)
    await page.goto(`${base}/en/`)
    await controlled(page)
    await holds(page, '/en/')
    expect((await cached(page)).length).toBeGreaterThan(0)
    // The next release is built with SW_KILL=1 and deployed: the site restarts on that build.
    expect(readFileSync(join(outKill, 'public', 'sw.js'), 'utf8')).toContain('"kill":true')
    expect(readFileSync(join(outA, 'public', 'sw.js'), 'utf8')).toContain('"kill":false')
    first.kill('SIGTERM')
    await new Promise((r) => first.once('exit', r))
    await start(outKill)
    expect(await (await fetch(`${base}/sw.js`)).text()).toContain('"kill":true')
    await page.goto(`${base}/en/about/`)
    await expect
      .poll(
        async () =>
          page.evaluate(async () => ({
            regs: (await navigator.serviceWorker.getRegistrations()).length,
            caches: (await caches.keys()).length,
          })),
        { timeout: 30_000, message: 'the worker unregisters and its caches are gone' },
      )
      .toEqual({ regs: 0, caches: 0 })
    // And the site still works, from the network.
    await page.goto(`${base}/en/`)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  } finally {
    for (const child of servers) child.kill('SIGTERM')
    rmSync(scratch, { recursive: true, force: true })
  }
})

test('BA-26, cr-4-9 (T8): with the cache warm, `/` gives every visitor their own language, online and offline, and the stored copy is the Persian page', async ({
  page,
  context,
}) => {
  await context.addInitScript(() => {
    const m = /langs=([^&]*)/.exec(location.hash)
    if (m !== null) {
      const list = decodeURIComponent(m[1] ?? '').split(',')
      Object.defineProperty(Navigator.prototype, 'languages', {
        get: () => list,
        configurable: true,
      })
    }
  })
  await firstVisit(page, '/#langs=fa')
  expect(new URL(page.url()).pathname).toBe('/')
  await holds(page, '/')
  for (const path of ['/en/', '/ar/', '/tg/']) {
    await page.goto(path)
    await holds(page, path)
  }
  const root = await page.evaluate(async () => {
    const res = await caches.match('/', { ignoreSearch: true })
    return res === undefined ? '' : await res.text()
  })
  expect(root).toMatch(/<html[^>]*lang="fa"/)
  const rows = [
    ['fa-IR,fa', '/'],
    ['ar-IQ,ar', '/ar/'],
    ['tg-TJ', '/tg/'],
    ['en-GB,en', '/en/'],
    ['ru-RU,ru', '/en/'],
    ['de-DE,fa', '/'],
  ] as const
  for (const offline of [false, true]) {
    await context.setOffline(offline)
    try {
      for (const [list, ends] of rows) {
        await page.goto('/about/')
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
        await page.goto(`/#langs=${encodeURIComponent(list)}`)
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
        expect(new URL(page.url()).pathname, `${list} ${offline ? 'offline' : 'online'}`).toBe(ends)
      }
    } finally {
      await context.setOffline(false)
    }
  }
})

test('cr-4-9 (T8): the security policy reports no violation while the worker registers, caches and serves', async ({
  page,
  context,
}) => {
  await track(context)
  const consoleErrors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text())
  })
  page.on('pageerror', (e) => consoleErrors.push(e.message))
  await firstVisit(page, '/en/')
  await page.goto('/en/strabismus/children/')
  await holds(page, '/en/strabismus/children/')
  await context.setOffline(true)
  try {
    await page.goto('/en/')
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
  } finally {
    await context.setOffline(false)
  }
  const violations = await page.evaluate(
    () => (window as unknown as { __csp?: string[] }).__csp ?? [],
  )
  expect(violations).toEqual([])
  expect(consoleErrors.filter((m) => /Content Security Policy|worker|sw\.js/i.test(m))).toEqual([])
})

test('MK-24 (T8): with the worker running, public pages still set no cookie and storage holds only `lang` and the two tab flags', async ({
  page,
  context,
}) => {
  await firstVisit(page, '/en/')
  await page.goto('/en/office/')
  await holds(page, '/en/office/')
  expect(await context.cookies()).toEqual([])
  const kept = await page.evaluate(() => ({
    local: Object.keys(localStorage),
    session: Object.keys(sessionStorage),
    cookie: document.cookie,
  }))
  expect(kept.local.filter((k) => k !== 'lang')).toEqual([])
  expect(kept.session.filter((k) => k !== 'seen' && k !== 'autoLang')).toEqual([])
  expect(kept.cookie).toBe('')
  // The databases of the browser: no IndexedDB for the site.
  const dbs = await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name))
  expect(dbs).toEqual([])
})

test('cr-4-9 (T8), storage refused: with local and session storage throwing, `/` still moves by the browser language, the pages work and no error is thrown', async ({
  browser,
  baseURL,
}) => {
  const ctx = await browser.newContext({ baseURL: must(baseURL, 'baseURL'), locale: 'ar-IQ' })
  try {
    await ctx.addInitScript(() => {
      const refuse = () => {
        throw new DOMException('refused', 'SecurityError')
      }
      for (const m of ['getItem', 'setItem', 'removeItem']) {
        Object.defineProperty(Storage.prototype, m, { value: refuse, configurable: true })
      }
    })
    const page = await ctx.newPage()
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto('/')
    await expect(page).toHaveURL(/\/ar\/$/)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.locator('#langnote')).toBeHidden()
    await page.locator('details.lang > summary').click()
    await page.locator('.lang__panel a[hreflang="en"]').click()
    await expect(page).toHaveURL(/\/en\/$/)
    expect(errors).toEqual([])
  } finally {
    await ctx.close()
  }
})
