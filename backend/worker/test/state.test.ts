// cr-11-T110: the built pages in the state of their language's online services, and /_state/ closed
// from outside (openapi.yaml Q20; BA-148, BA-159, BA-160; D58). Test data only.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { fixtureAssets, testWorker, useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()

const site = mkdtempSync(join(tmpdir(), 'clinic-states-'))
function built(file: string, text: string): void {
  mkdirSync(dirname(join(site, file)), { recursive: true })
  writeFileSync(join(site, file), text)
}
built('_state/b/en/index.html', 'state b')
built('en/index.html', 'normal')
afterAll(() => {
  rmSync(site, { recursive: true, force: true })
})

describe('cr-11-T110: /_state/ from outside', () => {
  const PATHS = [
    '/_state',
    '/_state/',
    '/_state/b',
    '/_state/b/en/',
    '/_state/b/en',
    '/_state/bca/fa/about/',
    '/_state/ba/ar/about/index.html',
    '/%5Fstate/b/en/',
    '/_STATE/b/en/',
    '//_state/b/en/',
    '/en/..%2F_state/b/en/',
    '/_state%2Fb/en/',
    '/_state%5Cb/en/',
    '/_state/%zz',
  ]

  it('answers 404 for every path, code and method, and never a file', async () => {
    const t = await testWorker(d1(), { env: { ASSETS: fixtureAssets(site) } })
    for (const url of PATHS) {
      for (const method of ['GET', 'HEAD', 'POST', 'PUT', 'DELETE', 'OPTIONS']) {
        const res = await t.app.inject({ method, url })
        expect(res.statusCode, `${method} ${url}`).toBe(404)
        expect(res.body, `${method} ${url}`).not.toContain('state b')
        expect(res.headers.location, `${method} ${url}`).toBeUndefined()
      }
    }
  })
})
