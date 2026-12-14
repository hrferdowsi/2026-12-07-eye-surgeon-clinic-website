// cr-4-9 and cr-4-1 regression (cr-4-T12): the static preview carries the service worker, and the run guide and the
// README follow cr-4. The preview is built into a scratch folder (`PREVIEW_DIR`) and served by a small static
// server of this test; nothing is deployed. MK-21 (the name in the docs), cr-4-T12 criteria 1 and 2.
import { execFileSync } from 'node:child_process'
import { createServer, type Server } from 'node:http'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join, normalize } from 'node:path'
import { expect, test } from '@playwright/test'
import { ROOT } from './cr4-scratch.js'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.avif': 'image/avif',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
  '.webmanifest': 'application/manifest+json',
}

test('cr-4-T12 criterion 2, MK-21: the README and the run guide say Ferdousi, document the SW_KILL switch, and name the old spelling only in the repository`s own address', () => {
  for (const file of ['README.md', 'deploy/RUNNING.md']) {
    const text = readFileSync(join(ROOT, file), 'utf8')
    const hits = text.split('\n').filter((l) => /ferdowsi/i.test(l))
    // The repository account and domain names stay; no sentence names the doctor in the old spelling.
    for (const line of hits)
      expect(line, `${file}: ${line}`).toMatch(/github\.com|blueanars|\.example|\.com\//i)
  }
  const guide = readFileSync(join(ROOT, 'deploy/RUNNING.md'), 'utf8')
  expect(guide).toContain('SW_KILL')
  expect(guide).toMatch(/\/sw\.js/)
  expect(guide).toMatch(/build id/i)
  expect(readFileSync(join(ROOT, 'README.md'), 'utf8')).toMatch(/Ferdousi/)
})

test.describe('the static preview (cr-4-T12)', () => {
  test.describe.configure({ mode: 'serial' })
  let dir = ''
  let server: Server
  let base = ''

  test.beforeAll(async () => {
    test.setTimeout(300_000)
    dir = mkdtempSync(join(tmpdir(), 'clinic-e2e-preview-'))
    execFileSync('node', ['tools/preview/build.mjs'], {
      cwd: ROOT,
      env: { ...process.env, PREVIEW_DIR: join(dir, 'preview') },
      stdio: 'pipe',
    })
    const root = join(dir, 'preview')
    server = createServer((req, res) => {
      let path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0] ?? '/'))
      if (path.includes('..')) path = '/'
      let file = join(root, path)
      if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html')
      if (!existsSync(file)) {
        res.writeHead(404, { 'content-type': 'text/plain' }).end('not found')
        return
      }
      res
        .writeHead(200, {
          'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
          'cache-control': path === '/sw.js' ? 'no-cache' : 'max-age=60',
        })
        .end(readFileSync(file))
    })
    const port = Number(process.env.E2E_PORT ?? '4120') + 4
    await new Promise<void>((r) => server.listen(port, '127.0.0.1', r))
    base = `http://127.0.0.1:${String(port)}`
  })
  test.afterAll(async () => {
    await new Promise<void>((r) =>
      server.close(() => {
        r()
      }),
    )
    rmSync(dir, { recursive: true, force: true })
  })

  test('cr-4-T12 criterion 1: sw.js is in the preview and its allow-list holds built pages only, none a sample state or a server-only address', () => {
    const text = readFileSync(join(dir, 'preview', 'sw.js'), 'utf8')
    const line = /\/\*settings\*\/ (\{[^\n]*\})/.exec(text)?.[1]
    const settings = JSON.parse(line ?? '{}') as { kill: boolean; pages: string[] }
    expect(settings.kill).toBe(false)
    expect(settings.pages.length).toBeGreaterThan(50)
    for (const p of settings.pages) {
      expect(p, p).not.toMatch(/\/preview\//)
      expect(p, p).not.toMatch(
        /^\/(?:(?:en|ar|tg)\/)?(?:booking|request|check|staff)(?:\/|$)|\/request\/|\/done\/|visit\.ics$/,
      )
      expect(
        existsSync(join(dir, 'preview', p, 'index.html')),
        `${p} is a page of the preview`,
      ).toBe(true)
    }
  })

  test('cr-4-9 on the preview: the worker registers, the second visit works with the network off, and a sample state is never stored', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ baseURL: base, locale: 'fa' })
    try {
      const page = await ctx.newPage()
      await page.goto('/en/')
      await page.evaluate(async () => {
        await navigator.serviceWorker.ready
      })
      await page.reload()
      await expect
        .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
        .toBe(true)
      await page.goto('/en/about/')
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      // Visit the list of sample states and one state, then look at what the worker stored.
      await page.goto('/preview/')
      const sample = await page.locator('a[href^="/preview/"]').first().getAttribute('href')
      expect(sample, 'the preview lists a sample state').not.toBeNull()
      await page.goto(sample ?? '/preview/')
      const stored = await page.evaluate(async () => {
        const out: string[] = []
        for (const name of await caches.keys())
          for (const req of await (await caches.open(name)).keys())
            out.push(new URL(req.url).pathname)
        return out
      })
      expect(stored.length).toBeGreaterThan(0)
      expect(stored.filter((p) => p.includes('/preview/'))).toEqual([])
      await ctx.setOffline(true)
      await page.goto('/en/about/')
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await ctx.setOffline(false)
    } finally {
      await ctx.close()
    }
  })
})
