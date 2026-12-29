// Bug cr-11-sit1-seo-1: rule 4 (openapi.yaml). The static assets drop the slash that rule 2 adds
// (`/404` <-> `/404/`), so those addresses redirected for ever instead of answering 404.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { fixtureAssets, testWorker, useLocalD1, type TestWorker } from './helpers/worker.js'

const d1 = useLocalD1()

// The shape of the built site: a page is `x/index.html`, the error pages are `404.html`, `500.html`.
const site = mkdtempSync(join(tmpdir(), 'clinic-assets-'))
for (const dir of ['about', 'en', 'ar/about']) mkdirSync(join(site, dir), { recursive: true })
for (const file of ['index.html', 'about/index.html', 'en/index.html', 'ar/about/index.html']) {
  writeFileSync(join(site, file), `<!doctype html><p>${file}</p>`)
}
for (const file of ['404.html', '500.html', 'en/404.html', 'ar/404.html']) {
  writeFileSync(join(site, file), `<!doctype html><p>${file}</p>`)
}
afterAll(() => {
  rmSync(site, { recursive: true, force: true })
})

const worker = () => testWorker(d1(), { env: { ASSETS: fixtureAssets(site) } })

/** The answer at the end of the redirects, as a browser follows them. */
async function follow(t: TestWorker, path: string, method = 'GET') {
  let url = path
  for (let hops = 0; hops < 8; hops++) {
    const res = await t.app.inject({ method, url })
    const to = res.headers['location']
    if (res.statusCode < 300 || res.statusCode >= 400 || to === undefined) return res
    url = to
  }
  throw new Error(`${path}: redirects for ever`)
}

describe('bug cr-11-sit1-seo-1: an unknown address ends in 404 (rule 4)', () => {
  it.each([
    '/404',
    '/404.html',
    '/404/',
    '/en/404',
    '/ar/404',
    '/500',
    '/about/index',
    '/ar/about/index',
    '/en/404.html',
    '/%34%30%34',
  ])('%s', async (path) => {
    const t = await worker()
    for (const method of ['GET', 'HEAD', 'POST']) {
      const res = await follow(t, path, method)
      expect(res.statusCode, method).toBe(404)
    }
  })

  it('a page written another way still redirects to the page', async () => {
    for (const path of ['/about', '/about.html', '/about/index.html']) {
      const res = await follow(await worker(), path)
      expect(res.statusCode, path).toBe(200)
      expect(res.body, path).toContain('about/index.html')
    }
  })
})
