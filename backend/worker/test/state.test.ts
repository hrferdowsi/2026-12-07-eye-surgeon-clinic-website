// cr-11-T110: the built pages in the state of their language's online services, and /_state/ closed
// from outside (openapi.yaml Q20; BA-148, BA-159, BA-160; D58). Test data only.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import {
  statesOf,
  SWITCH_ROWS,
  type BuildManifest,
  type Lang,
  type StateCode,
  type SwitchRowKey,
} from '@clinic/shared/core'
import { FIXED_NOW, testConfig } from '@clinic/shared/fixtures'
import { afterAll, describe, expect, it } from 'vitest'
import type { D1Database, D1PreparedStatement, Env } from '../src/bindings.js'
import { createWorker } from '../src/app.js'
import { lastVm } from './helpers/forms.js'
import { insertAccount } from './helpers/staff.js'
import {
  fixtureAssets,
  fixtureManifest,
  testWorker,
  useLocalD1,
  type TestWorker,
  type TestWorkerOptions,
} from './helpers/worker.js'

const d1 = useLocalD1()

const site = mkdtempSync(join(tmpdir(), 'clinic-states-'))
function built(file: string, text: string): void {
  mkdirSync(dirname(join(site, file)), { recursive: true })
  writeFileSync(join(site, file), text)
}
const LANGS: readonly Lang[] = ['fa', 'en', 'ar', 'tg']
/** Each language's home and one inner page, at their public addresses. */
const PAGES: Record<Lang, readonly string[]> = {
  fa: ['/fa/', '/about/'],
  en: ['/en/', '/en/about/'],
  ar: ['/ar/', '/ar/about/'],
  tg: ['/tg/', '/tg/about/'],
}
const body = (path: string, code: StateCode | null) => `page ${path} state ${code ?? 'none'}`
for (const lang of LANGS) {
  for (const path of PAGES[lang]) {
    built(`${path.slice(1)}index.html`, body(path, null))
    for (const code of statesOf(lang)) built(`_state/${code}${path}index.html`, body(path, code))
  }
}
// A page the build writes no state of.
built('en/plain/index.html', 'plain')

const HOMES = Object.fromEntries(LANGS.map((l) => [l, `public/${l}/index.html`])) as Record<
  Lang,
  string
>
const manifest = (): BuildManifest => ({ ...fixtureManifest(), homes: HOMES })

const worker = (options: TestWorkerOptions = {}) =>
  testWorker(d1(), {
    manifest: manifest(),
    ...options,
    env: { ASSETS: fixtureAssets(site), ...options.env },
  })

const NOW = Date.parse(FIXED_NOW)

const LETTER_ROWS: Record<string, SwitchRowKey> = {
  b: 'booking.public',
  c: 'call.public',
  a: 'abroad.public',
}

/** The table as a save would leave it: exactly `code` off in `lang`. */
async function setState(db: D1Database, lang: Lang, code: StateCode | null) {
  await db.prepare('DELETE FROM site_switch').run()
  if (code === null) return
  const by =
    (await db.prepare('SELECT id FROM login LIMIT 1').first<{ id: number }>())?.id ??
    (await insertAccount(db, 'switcher@example.com'))
  for (const letter of code) {
    const row = SWITCH_ROWS.find((r) => r.key === LETTER_ROWS[letter])
    await db
      .prepare('INSERT INTO site_switch VALUES (?1, ?2, ?3, 0, 0, ?4, NULL)')
      .bind(row?.feature ?? '', row?.place ?? '', lang, by)
      .run()
  }
}

/** D1 that counts the reads of the list, and holds or breaks them as told. */
function watched(db: D1Database) {
  const state = { reads: 0, holdMs: 0, broken: false }
  const wrap = (s: D1PreparedStatement): D1PreparedStatement =>
    new Proxy(s, {
      get(target, name) {
        if (name === 'bind') return (...v: never[]) => wrap(target.bind(...v))
        if (name === 'all') {
          return async () => {
            state.reads += 1
            if (state.broken) throw new Error('D1 is down')
            await new Promise((resolve) => setTimeout(resolve, state.holdMs))
            return target.all()
          }
        }
        const value = Reflect.get(target, name) as unknown
        return typeof value === 'function' ? (value.bind(target) as unknown) : value
      },
    })
  const proxy = new Proxy(db, {
    get(target, name) {
      if (name === 'prepare') {
        return (sql: string) =>
          sql.includes('FROM site_switch') ? wrap(target.prepare(sql)) : target.prepare(sql)
      }
      const value = Reflect.get(target, name) as unknown
      return typeof value === 'function' ? (value.bind(target) as unknown) : value
    },
  })
  return { db: proxy, state }
}

const get = (t: TestWorker, url: string, headers: Record<string, string> = {}) =>
  t.app.inject({ url, headers })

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
    const t = await worker()
    for (const url of PATHS) {
      for (const method of ['GET', 'HEAD', 'POST', 'PUT', 'DELETE', 'OPTIONS']) {
        const res = await t.app.inject({ method, url })
        expect(res.statusCode, `${method} ${url}`).toBe(404)
        expect(res.body, `${method} ${url}`).not.toContain(' state ')
        expect(res.headers.location, `${method} ${url}`).toBeUndefined()
      }
    }
  })
})

describe('cr-11-T110: a built page in the state of its language (BA-148, BA-160)', () => {
  it('serves every state of every language at the same address with another ETag, the other languages byte for byte as before', async () => {
    const t = await worker()
    const normal = new Map<string, { body: string; etag: string | undefined }>()
    for (const path of LANGS.flatMap((l) => PAGES[l])) {
      const res = await get(t, path)
      expect(res.body, path).toBe(body(path, null))
      normal.set(path, { body: res.body, etag: res.headers.etag })
    }
    let now = NOW
    for (const lang of LANGS) {
      for (const code of statesOf(lang)) {
        await setState(t.db, lang, code)
        now += 30_000
        t.setNow(now)
        for (const path of PAGES[lang]) {
          const before = normal.get(path)?.etag ?? ''
          const res = await get(t, path, { 'if-none-match': before })
          expect(res.statusCode, `${path} ${code}`).toBe(200)
          expect(res.body).toBe(body(path, code))
          expect(res.headers.etag).not.toBe(before)
          expect(res.headers['cache-control']).toBe('no-cache')
          const same = await get(t, path, { 'if-none-match': res.headers.etag ?? '' })
          expect(same.statusCode).toBe(304)
          const head = await t.app.inject({ method: 'HEAD', url: path })
          expect([head.headers.etag, head.body]).toEqual([res.headers.etag, ''])
        }
        for (const path of LANGS.filter((l) => l !== lang).flatMap((l) => PAGES[l])) {
          const res = await get(t, path)
          expect({ body: res.body, etag: res.headers.etag }, path).toEqual(normal.get(path))
        }
      }
    }
  })

  it('/ is the chosen language’s home in that language’s state (Q18)', async () => {
    const t = await worker()
    await setState(t.db, 'ar', 'ba')
    const res = await get(t, '/', { 'accept-language': 'ar' })
    expect([res.statusCode, res.body]).toEqual([200, body('/ar/', 'ba')])
    expect(res.headers['cache-control']).toBe('private, no-cache')
    expect((await get(t, '/', { 'accept-language': 'en' })).body).toBe(body('/en/', null))
  })

  it('the portal’s row changes no built page, and a page with no state file is served as built', async () => {
    const t = await worker()
    const by = await insertAccount(t.db, 'switcher@example.com')
    await t.db
      .prepare("INSERT INTO site_switch VALUES ('booking', 'portal', 'en', 0, 0, ?1, NULL)")
      .bind(by)
      .run()
    expect((await get(t, '/en/')).body).toBe(body('/en/', null))
    await setState(t.db, 'en', 'b')
    t.setNow(NOW + 30_000)
    expect((await get(t, '/en/plain/')).body).toBe('plain')
    expect((await get(t, '/en/no-such-page/')).statusCode).toBe(404)
  })

  it('reads the list once in 30 seconds however many pages are opened, the drawn ones included', async () => {
    const w = watched(d1().db)
    const t = await worker({ env: { DB: w.db } })
    for (const url of ['/', '/en/', '/about/', '/check/', '/sign-in/', '/en/nothing/', '/en/']) {
      await get(t, url)
    }
    expect(w.state.reads).toBe(1)
    await setState(t.db, 'en', 'b')
    t.setNow(NOW + 29_999)
    expect((await get(t, '/en/')).body).toBe(body('/en/', null))
    expect(w.state.reads).toBe(1)
    t.setNow(NOW + 30_000)
    expect((await get(t, '/en/')).body).toBe(body('/en/', 'b'))
    expect((await get(t, '/en/about/')).body).toBe(body('/en/about/', 'b'))
    expect(w.state.reads).toBe(2)
    // Files and /healthz do not ask.
    t.setNow(NOW + 120_000)
    for (const url of ['/assets/a.css', '/robots.txt', '/sw.js', '/healthz']) await get(t, url)
    expect(w.state.reads).toBe(2)
  })

  it('with D1 slow the page comes within 300 ms more in the last known state, else the normal one; a slow read still arrives', async () => {
    const w = watched(d1().db)
    const t = await worker({ env: { DB: w.db } })
    await setState(t.db, 'en', 'b')
    const timed = async (url: string) => {
      const from = performance.now()
      const res = await get(t, url)
      return { res, ms: performance.now() - from }
    }
    // Nothing known yet: the normal page.
    w.state.holdMs = 1500
    const first = await timed('/en/')
    expect(first.res.body).toBe(body('/en/', null))
    expect(first.ms).toBeGreaterThanOrEqual(295)
    expect(first.ms).toBeLessThan(1200)
    // The held read ends and is used without another one.
    await new Promise((resolve) => setTimeout(resolve, 1400))
    expect((await get(t, '/en/')).body).toBe(body('/en/', 'b'))
    // Slow again: the last known state.
    await setState(t.db, 'en', 'c')
    t.setNow(NOW + 30_000)
    const second = await timed('/en/')
    expect(second.res.body).toBe(body('/en/', 'b'))
    expect(second.ms).toBeLessThan(1200)
    await new Promise((resolve) => setTimeout(resolve, 1400))
  })

  it('with D1 down the page comes in the last known state, else the normal one, and the fault is logged', async () => {
    const w = watched(d1().db)
    const t = await worker({ env: { DB: w.db } })
    await setState(t.db, 'en', 'b')
    w.state.broken = true
    expect((await get(t, '/en/')).body).toBe(body('/en/', null))
    expect(t.logs.join('\n')).toContain('switches.unreadable')
    w.state.broken = false
    t.setNow(NOW + 30_000)
    expect((await get(t, '/en/')).body).toBe(body('/en/', 'b'))
    w.state.broken = true
    t.setNow(NOW + 60_000)
    expect((await get(t, '/en/')).body).toBe(body('/en/', 'b'))
  })

  it('gives a slow read to the runtime, so that it is not cut off with the answer', async () => {
    const t = await worker()
    const kept: Promise<unknown>[] = []
    const direct = createWorker({
      renderer: { error: () => '' } as never,
      config: testConfig('sample'),
      manifest: manifest(),
    })
    const env: Env = { ...t.env }
    await direct.fetch(new Request('http://localhost/en/'), env, {
      waitUntil: (p) => kept.push(p),
    })
    expect(kept).toHaveLength(1)
    await Promise.all(kept)
  })
})

describe('cr-11-T110: the pages the Worker draws that point to a form (Q20)', () => {
  it('the check, sign-in and error pages carry the state of their language’s public rows', async () => {
    const t = await worker()
    await setState(t.db, 'en', 'bc')
    await get(t, '/en/check/')
    expect(lastVm(t.calls, 'check').switches).toEqual({ booking: 'off', call: 'off', abroad: 'on' })
    // Nothing is off in Persian: the model says nothing, which reads as on.
    await get(t, '/check/')
    expect(lastVm(t.calls, 'check')).not.toHaveProperty('switches')
    await get(t, '/en/nothing/')
    expect(lastVm(t.calls, 'error').switches).toEqual({ booking: 'off', call: 'off', abroad: 'on' })
    // An unknown Arabic address answers the English error page, so it has English's state.
    await get(t, '/ar/nothing/')
    expect(lastVm(t.calls, 'error').switches).toEqual({ booking: 'off', call: 'off', abroad: 'on' })
    await get(t, '/en/sign-in/')
    expect(t.calls.filter((c) => c.name === 'account.signIn').at(-1)?.vm).toMatchObject({
      switches: { booking: 'off', call: 'off', abroad: 'on' },
    })
    await get(t, '/en/sign-up/')
    expect(t.calls.filter((c) => c.name === 'account.signUp').at(-1)?.vm).toMatchObject({
      switches: { booking: 'off' },
    })
  })
})
