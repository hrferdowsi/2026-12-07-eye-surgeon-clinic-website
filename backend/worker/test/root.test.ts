// cr-11-T104: the Worker chooses the language of `/` (openapi.yaml Q18; R1a, BA-136, MK-95, D56),
// from the four homes the build names; without them `/` is answered as before.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { BuildManifest, Lang } from '@clinic/shared/core'
import { afterAll, describe, expect, it } from 'vitest'
import { assetPathOf } from '../src/http/root.js'
import {
  fixtureAssets,
  fixtureManifest,
  testWorker,
  useLocalD1,
  type TestWorker,
} from './helpers/worker.js'

const d1 = useLocalD1()
const LANGS: readonly Lang[] = ['fa', 'en', 'ar', 'tg']

const site = mkdtempSync(join(tmpdir(), 'clinic-homes-'))
for (const path of ['', 'about', ...LANGS, 'en/strabismus', 'ar/about', 'tg/about']) {
  mkdirSync(join(site, path), { recursive: true })
  writeFileSync(join(site, path, 'index.html'), `<!doctype html><p>page ${path || 'root'}</p>`)
}
afterAll(() => {
  rmSync(site, { recursive: true, force: true })
})

const HOMES = Object.fromEntries(LANGS.map((l) => [l, `public/${l}/index.html`])) as Record<
  Lang,
  string
>
const withHomes = (): BuildManifest => ({ ...fixtureManifest(), homes: HOMES })

const chooser = (manifest = withHomes()) =>
  testWorker(d1(), {
    manifest,
    env: { ASSETS: fixtureAssets(site), DEV_COUNTRY_HEADER: 'x-test-country' },
  })

function from(
  t: TestWorker,
  country: string | null,
  accept: string | null,
  more: Record<string, string> = {},
  method = 'GET',
) {
  return t.app.inject({
    method,
    url: '/',
    headers: {
      ...(country === null ? {} : { 'x-test-country': country }),
      ...(accept === null ? {} : { 'accept-language': accept }),
      ...more,
    },
  })
}

const shows = (lang: Lang) => `<!doctype html><p>page ${lang}</p>`

describe('cr-11-T104: the language of / (BA-136, MK-95)', () => {
  const CASES: readonly (readonly [string | null, string | null, Lang])[] = [
    ['IR', 'en-US', 'fa'],
    ['AF', 'en-US', 'fa'],
    ['IR', null, 'fa'],
    ['TJ', 'ru-RU', 'tg'],
    ['IQ', 'en-US', 'ar'],
    ['MA', 'fr-FR', 'ar'],
    ['DE', 'de-DE', 'en'],
    ['DE', 'fa-IR', 'fa'],
    ['DE', 'en-US,en;q=0.9,fa;q=0.8', 'fa'],
    ['DE', 'en,tg;q=0.5', 'tg'],
    ['DE', 'en,ar;q=0.8,fa;q=0.5', 'fa'],
    ['DE', 'en,ar;q=0.8,tg;q=0.5', 'ar'],
    ['DE', 'fa;q=0', 'en'],
    ['US', null, 'en'],
    ['XX', null, 'en'],
    ['T1', 'ar-IQ', 'ar'],
    [null, 'ar-IQ', 'ar'],
    [null, 'ru-RU', 'en'],
    [null, null, 'en'],
  ]

  it('BA-136: every country and list answers 200 with that home, never a redirect, HEAD too', async () => {
    const t = await chooser()
    for (const [country, accept, lang] of CASES) {
      const label = `${String(country)} ${String(accept)}`
      const res = await from(t, country, accept)
      expect(res.statusCode, label).toBe(200)
      expect(res.body, label).toBe(shows(lang))
      expect(res.headers.location).toBeUndefined()
      const head = await from(t, country, accept, {}, 'HEAD')
      expect(head.statusCode).toBe(200)
      expect(head.body).toBe('')
      expect(head.headers.etag).toBe(res.headers.etag)
    }
  })

  it('Q18: private, no-cache, varying by cookie and language, with the home’s own ETag', async () => {
    const t = await chooser()
    const fa = await from(t, 'IR', null)
    expect(fa.headers['cache-control']).toBe('private, no-cache')
    expect(fa.headers.vary).toBe('Cookie, Accept-Language')
    expect(fa.headers['x-robots-tag']).toBeUndefined()
    expect(fa.headers['set-cookie']).toBeUndefined()
    const etag = fa.headers.etag ?? ''
    expect((await from(t, 'IR', null, { 'if-none-match': etag })).statusCode).toBe(304)
    const other = await from(t, 'IQ', null, { 'if-none-match': etag })
    expect(other.statusCode).toBe(200)
    expect(other.body).toBe(shows('ar'))
    expect(other.headers.etag).not.toBe(etag)
  })

  it('a chosen language wins over the country and the list, and its cookie is renewed', async () => {
    const t = await chooser()
    const res = await from(t, 'IR', 'fa', { cookie: 'prefs=1.en.IQ' })
    expect(res.body).toBe(shows('en'))
    expect(res.headers['set-cookie']).toBe(
      'prefs=1.en.IQ; Max-Age=15552000; Path=/; HttpOnly; SameSite=Lax',
    )
    // A country alone chooses nothing.
    expect((await from(t, 'IR', null, { cookie: 'prefs=1.-.IQ' })).body).toBe(shows('fa'))
  })

  it('the homes by their own addresses and inner pages never look; /fa/about/ is 404', async () => {
    const t = await chooser()
    const headers = { 'x-test-country': 'IQ', cookie: 'prefs=1.tg' }
    for (const lang of LANGS) {
      const res = await t.app.inject({ url: `/${lang}/`, headers })
      expect(res.statusCode).toBe(200)
      expect(res.body).toBe(shows(lang))
    }
    const inner = await t.app.inject({ url: '/en/strabismus/', headers })
    expect(inner.body).toBe('<!doctype html><p>page en/strabismus</p>')
    expect((await t.app.inject({ url: '/fa/about/', headers })).statusCode).toBe(404)
    expect((await t.app.inject({ url: '/fa', headers })).statusCode).toBe(308)
    expect((await t.app.inject({ method: 'POST', url: '/' })).statusCode).toBe(405)
  })

  // cr-11-T118: until the build names the homes.
  it('without homes in the manifest / is the built file, whatever the country', async () => {
    const t = await chooser(fixtureManifest())
    const res = await from(t, 'IQ', 'ar', { cookie: 'prefs=1.en' })
    expect(res.statusCode).toBe(200)
    expect(res.body).toBe('<!doctype html><p>page root</p>')
    expect(res.headers['cache-control']).toBe('no-cache')
    expect(res.headers['set-cookie']).toBeUndefined()
  })

  it('a home may be named as a file of the output or of the public folder, or as its address', () => {
    for (const named of ['public/en/index.html', 'en/index.html', '/en/', '/en/index.html']) {
      expect(assetPathOf(named, 'public')).toBe('/en/')
    }
    expect(assetPathOf('public/index.html', 'public')).toBe('/')
  })

  it('refuses to start in production with DEV_COUNTRY_HEADER set', async () => {
    const t = await testWorker(d1(), {
      production: true,
      env: { DEV_COUNTRY_HEADER: 'x-test-country' },
    })
    expect((await t.app.inject({ url: '/booking/' })).statusCode).toBe(500)
    expect(t.logs.join('\n')).toContain('DEV_COUNTRY_HEADER: refused in production')
  })
})
