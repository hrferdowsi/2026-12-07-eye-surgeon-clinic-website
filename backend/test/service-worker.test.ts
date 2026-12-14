// cr-4-T6: /sw.js is served no-cache as JavaScript, and the policy gains worker-src 'self' only.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { onTestFinished, describe, expect, it } from 'vitest'
import { contentSecurityPolicy, readManifest } from '../src/http/manifest.js'
import { testApp } from './helpers/app.js'
import { FIXTURE_OUT } from './helpers/fixture-out.js'
import { staffTest } from './helpers/staff.js'

const SERVICE_WORKER = 'globalThis.fixtureWorker = 1\n'
const FORM = 'application/x-www-form-urlencoded'

describe('cr-4-T6: /sw.js', () => {
  it('GET answers 200, JavaScript, no-cache, an ETag and the file bytes', async () => {
    const { app } = await testApp()
    const res = await app.inject({ url: '/sw.js?v=1', headers: { 'accept-language': 'en' } })
    expect(res.statusCode).toBe(200)
    expect(res.headers['content-type']).toBe('text/javascript; charset=utf-8')
    expect(res.headers['cache-control']).toBe('no-cache')
    expect(res.headers.etag).toBeTruthy()
    expect(res.headers['x-content-type-options']).toBe('nosniff')
    expect(res.headers.location).toBeUndefined()
    expect(res.body).toBe(SERVICE_WORKER)
    expect(readFileSync(join(FIXTURE_OUT, 'public', 'sw.js'), 'utf8')).toBe(SERVICE_WORKER)
    const again = await app.inject({
      url: '/sw.js',
      headers: { 'if-none-match': String(res.headers.etag) },
    })
    expect(again.statusCode).toBe(304)
  })

  it('HEAD answers with the headers of GET and no body', async () => {
    const { app } = await testApp()
    const get = await app.inject({ url: '/sw.js' })
    const head = await app.inject({ method: 'HEAD', url: '/sw.js' })
    expect(head.statusCode).toBe(200)
    expect(head.headers['content-type']).toBe('text/javascript; charset=utf-8')
    expect(head.headers['cache-control']).toBe('no-cache')
    expect(head.headers.etag).toBe(get.headers.etag)
    expect(head.body).toBe('')
  })

  it('every answer keeps the contracted headers in each encoding, on GET, HEAD and 304', async () => {
    const { app } = await testApp()
    const encodings = [
      { name: 'identity', header: undefined },
      { name: 'br', header: 'br' },
      { name: 'gzip', header: 'gzip' },
    ]
    for (const { name, header } of encodings) {
      const headers = header ? { 'accept-encoding': header } : {}
      const get = await app.inject({ url: '/sw.js', headers })
      for (const method of ['GET', 'HEAD'] as const) {
        const res = method === 'GET' ? get : await app.inject({ method, url: '/sw.js', headers })
        const label = `${name} ${method}`
        expect(res.statusCode, label).toBe(200)
        expect(res.headers['content-type'], label).toBe('text/javascript; charset=utf-8')
        expect(res.headers['cache-control'], label).toBe('no-cache')
        expect(res.headers.etag, label).toBeTruthy()
        expect(res.headers['x-content-type-options'], label).toBe('nosniff')
        expect(res.headers['content-security-policy'], label).toBeTruthy()
        expect(res.headers['referrer-policy'], label).toBeTruthy()
        expect(res.headers['content-encoding'], label).toBe(header)
      }
      const notModified = await app.inject({
        url: '/sw.js',
        headers: { ...headers, 'if-none-match': String(get.headers.etag) },
      })
      expect(notModified.statusCode, name).toBe(304)
      expect(notModified.headers['content-type'], name).toBe('text/javascript; charset=utf-8')
      expect(notModified.headers['cache-control'], name).toBe('no-cache')
      expect(notModified.headers.etag, name).toBe(get.headers.etag)
    }
  })

  it('POST and other methods answer 405 with Allow: GET, HEAD, as for any built file', async () => {
    const { app } = await testApp()
    for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS'] as const) {
      const res = await app.inject({
        method,
        url: '/sw.js',
        headers: { 'content-type': FORM },
        payload: 'a=1',
      })
      expect(res.statusCode, method).toBe(405)
      expect(res.headers.allow).toBe('GET, HEAD')
    }
  })

  it('answers 404 with the error page when no sw.js was built', async () => {
    const outDir = mkdtempSync(join(tmpdir(), 'clinic-out-'))
    onTestFinished(() => {
      rmSync(outDir, { recursive: true, force: true })
    })
    const script = fileURLToPath(new URL('./fixtures/make-out.mjs', import.meta.url))
    execFileSync(process.execPath, [script, outDir, '--no-sw'])
    const { app, calls } = await testApp(undefined, { outDir })
    for (const method of ['GET', 'HEAD'] as const) {
      expect((await app.inject({ method, url: '/sw.js' })).statusCode, method).toBe(404)
    }
    expect(calls.at(-1)).toEqual({ name: 'error', vm: { status: 404 }, lang: 'fa' })
    const post = await app.inject({
      method: 'POST',
      url: '/sw.js',
      headers: { 'content-type': FORM },
      payload: 'a=1',
    })
    expect(post.statusCode).toBe(404)
  })
})

describe('cr-4-T6: the policy gains worker-src and nothing else', () => {
  const directives = (policy: unknown) => String(policy).split('; ').sort()
  const m = readManifest(FIXTURE_OUT)
  const before = [
    "default-src 'none'",
    `style-src ${m.styleHashes.map((h) => `'sha256-${h}'`).join(' ')}`,
    `script-src 'self' ${m.scriptHashes.map((h) => `'sha256-${h}'`).join(' ')}`,
    "img-src 'self'",
    "font-src 'self'",
    "connect-src 'self'",
    "form-action 'self'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ]

  it("the built policy is the old directive set plus worker-src 'self'", () => {
    expect(directives(contentSecurityPolicy(m))).toEqual([...before, "worker-src 'self'"].sort())
  })

  it('a page, an error page and a staff page carry that policy', async () => {
    const expected = directives([...before, "worker-src 'self'"].join('; '))
    const { app } = await testApp()
    const staff = await staffTest()
    const answers = [
      await app.inject({ url: '/' }),
      await app.inject({ url: '/no-such-page/' }),
      await staff.get('/staff/day/'),
    ]
    expect(answers.map((r) => r.statusCode)).toEqual([200, 404, 200])
    for (const res of answers)
      expect(directives(res.headers['content-security-policy'])).toEqual(expected)
  })
})
