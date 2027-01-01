// (cr-4-T8, standards 13c) The shipped sw.js text in node:vm, against a stand-in Cache API: what
// it answers and what it stores. The browser tests (e2e/sw.spec.ts) cover the same worker in
// Chromium; these cover the responses a static test server cannot send (no-store, 404, redirects,
// other origins, POST, query strings).
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { serviceWorker } from '../src/build/scripts.js'

const ORIGIN = 'https://site.test'
type Handler = (e: unknown) => void

class Cache {
  readonly map = new Map<string, Response>()
  match(key: string | Request): Promise<Response | undefined> {
    return Promise.resolve(this.map.get(typeof key === 'string' ? key : key.url)?.clone())
  }
  put(key: string | Request, res: Response): Promise<void> {
    const k = typeof key === 'string' ? key : key.url
    this.map.delete(k)
    this.map.set(k, res)
    return Promise.resolve()
  }
  keys(): Promise<Request[]> {
    return Promise.resolve([...this.map.keys()].map((k) => new Request(k)))
  }
  delete(key: string | Request): Promise<boolean> {
    return Promise.resolve(this.map.delete(typeof key === 'string' ? key : key.url))
  }
}

interface Worker {
  on: Map<string, Handler>
  stores: Map<string, Cache>
  fetched: string[]
  unregistered: boolean
  /** The timers it set: their length, and what they do. */
  timers: { ms: number; fire: () => void }[]
  /** Dispatches a fetch; returns the response it answered with, or null if it let it through. */
  get: (url: string, init?: RequestInit) => Promise<Response | null>
}

function worker(
  opts: { id?: string; kill?: boolean; pages?: string[] } = {},
  network: (url: string) => Response | Promise<Response> = () =>
    new Response('page', { status: 200 }),
): Worker {
  const on = new Map<string, Handler>()
  const stores = new Map<string, Cache>()
  const fetched: string[] = []
  const w: Worker = {
    on,
    stores,
    fetched,
    unregistered: false,
    timers: [],
    get: async (url, init) => {
      const box: { answer?: Promise<Response> } = {}
      const waits: Promise<unknown>[] = []
      on.get('fetch')?.({
        request: new Request(url, init),
        respondWith: (p: Promise<Response>) => (box.answer = p),
        waitUntil: (p: Promise<unknown>) => waits.push(p),
      })
      const res = box.answer === undefined ? null : await box.answer
      if (w.timers.length === 0) await Promise.all(waits)
      return res
    },
  }
  const caches = {
    open: (name: string) => {
      let c = stores.get(name)
      if (c === undefined) stores.set(name, (c = new Cache()))
      return Promise.resolve(c)
    },
    keys: () => Promise.resolve([...stores.keys()]),
    delete: (name: string) => Promise.resolve(stores.delete(name)),
  }
  const self = {
    addEventListener: (type: string, fn: Handler) => on.set(type, fn),
    skipWaiting: () => Promise.resolve(),
    clients: { claim: () => Promise.resolve() },
    registration: {
      unregister: () => {
        w.unregistered = true
        return Promise.resolve(true)
      },
    },
  }
  const js = serviceWorker({
    buildId: opts.id ?? 'b1',
    pages: opts.pages ?? ['/', '/en/', '/about/', '/strabismus/children/'],
    fresh: ['/', '/en/'],
    assets: '/assets/',
    kill: opts.kill ?? false,
  })
  runInNewContext(js, {
    self,
    caches,
    location: new URL(`${ORIGIN}/sw.js`),
    fetch: (input: string | Request) => {
      const url = typeof input === 'string' ? input : input.url
      fetched.push(url)
      return Promise.resolve(network(url)).then((r) => (r.type === 'default' ? typed(r) : r))
    },
    setTimeout: (fire: () => void, ms: number) => w.timers.push({ ms, fire }),
    URL,
    Set,
    Promise,
    Math,
    Array,
    String,
  })
  return w
}

/** A response as the browser types it: same-origin fetches are 'basic'. */
function typed(r: Response, type = 'basic', redirected = false): Response {
  const clone = r.clone.bind(r)
  Object.defineProperty(r, 'type', { value: type })
  Object.defineProperty(r, 'redirected', { value: redirected })
  Object.defineProperty(r, 'clone', { value: () => typed(clone(), type, redirected) })
  return r
}

const pathsIn = (c: Cache | undefined) => [...(c?.map.keys() ?? [])].map((k) => new URL(k).pathname)
const activate = async (w: Worker) => {
  let p: Promise<unknown> = Promise.resolve()
  w.on.get('activate')?.({ waitUntil: (x: Promise<unknown>) => (p = x) })
  await p
}

describe('sw.js (node:vm)', () => {
  it('lets through every request that is not a same-origin GET of a listed page or an asset', async () => {
    const w = worker()
    for (const [url, init] of [
      [`${ORIGIN}/booking/`, undefined],
      [`${ORIGIN}/booking/done/abc/`, undefined],
      [`${ORIGIN}/booking/done/abc/visit.ics`, undefined],
      [`${ORIGIN}/check/`, undefined],
      [`${ORIGIN}/staff/`, undefined],
      [`${ORIGIN}/preview/booking/`, undefined],
      [`${ORIGIN}/healthz`, undefined],
      [`${ORIGIN}/sw.js`, undefined],
      [`${ORIGIN}/?lang=en`, undefined],
      [`${ORIGIN}/en`, undefined],
      ['https://other.test/', undefined],
      ['https://other.test/assets/x.js', undefined],
      [`${ORIGIN}/`, { method: 'POST', body: 'a=1' }],
      [`${ORIGIN}/assets/forms.1234567890.js`, { method: 'POST', body: 'a=1' }],
    ] as const)
      expect(await w.get(url, init), url).toBeNull()
    expect(w.fetched).toEqual([])
    expect([...w.stores.keys()]).toEqual([])
  })

  it('pages: from the network the first time and kept; then the kept copy at once, refreshed for next time', async () => {
    let body = 'v1'
    const w = worker({}, () => new Response(body, { status: 200 }))
    expect(await (await w.get(`${ORIGIN}/about/`))?.text()).toBe('v1')
    body = 'v2'
    expect(await (await w.get(`${ORIGIN}/about/`))?.text()).toBe('v1')
    expect(await (await w.get(`${ORIGIN}/about/`))?.text()).toBe('v2')
    expect(pathsIn(w.stores.get('pages-b1'))).toEqual(['/about/'])
  })

  for (const path of ['/', '/en/'])
    it(`cr-11-T118, D56: ${path} is asked for from the network first; the kept copy answers when that fails or has taken 4 s`, async () => {
      let network: () => Response | Promise<Response> = () => new Response('v1', { status: 200 })
      const w = worker({}, () => network())
      const text = async () => (await w.get(`${ORIGIN}${path}`))?.text()
      expect(await text()).toBe('v1')
      // another country, or a new release: the new page at once
      network = () => new Response('v2', { status: 200 })
      expect(await text()).toBe('v2')
      // no connection
      network = () => Promise.reject(new TypeError('offline'))
      expect(await text()).toBe('v2')
      // a slow one: nothing until 4 s, then the kept copy; the late answer is kept for next time
      let arrive: (r: Response) => void = () => undefined
      network = () => new Promise((resolve) => (arrive = resolve))
      w.timers.length = 0
      let shown = ''
      const slow = text().then((t) => (shown = t ?? ''))
      await expect.poll(() => w.timers.length).toBe(1)
      expect(w.timers[0]?.ms).toBe(4000)
      expect(shown).toBe('')
      w.timers[0]?.fire()
      await slow
      expect(shown).toBe('v2')
      arrive(new Response('v3', { status: 200 }))
      const kept = () => w.stores.get('pages-b1')?.match(`${ORIGIN}${path}`)
      await expect.poll(async () => (await kept())?.text()).toBe('v3')
    })

  it('with no kept copy, `/` waits for the network however long it takes', async () => {
    const w = worker()
    await w.get(`${ORIGIN}/`)
    expect(w.timers).toHaveLength(0)
  })

  it('assets: from the cache first, never fetched twice', async () => {
    const w = worker({}, () => new Response('js', { status: 200 }))
    await w.get(`${ORIGIN}/assets/site.abcdef0123.js`)
    await w.get(`${ORIGIN}/assets/site.abcdef0123.js`)
    expect(w.fetched).toHaveLength(1)
    expect(pathsIn(w.stores.get('assets-b1'))).toEqual(['/assets/site.abcdef0123.js'])
  })

  for (const [what, res] of [
    [
      'no-store',
      () => new Response('x', { status: 200, headers: { 'Cache-Control': 'no-store' } }),
    ],
    [
      'private, No-Store',
      () => new Response('x', { status: 200, headers: { 'Cache-Control': 'private, No-Store' } }),
    ],
    ['404', () => new Response('x', { status: 404 })],
    ['500', () => new Response('x', { status: 500 })],
    ['206', () => new Response('x', { status: 206 })],
    ['redirected', () => typed(new Response('x', { status: 200 }), 'basic', true)],
    ['opaque redirect', () => typed(new Response('x', { status: 200 }), 'opaqueredirect')],
  ] as const)
    it(`never stores a ${what} response, and still answers with it`, async () => {
      const w = worker({}, res)
      expect((await w.get(`${ORIGIN}/en/`))?.status).toBe(res().status)
      await w.get(`${ORIGIN}/assets/a.0123456789.css`)
      expect(pathsIn(w.stores.get('pages-b1'))).toEqual([])
      expect(pathsIn(w.stores.get('assets-b1'))).toEqual([])
    })

  it('keeps at most 60 pages, dropping the oldest', async () => {
    const pages = Array.from({ length: 70 }, (_, i) => `/p${String(i)}/`)
    const w = worker({ pages })
    for (const p of pages) await w.get(`${ORIGIN}${p}`)
    const kept = pathsIn(w.stores.get('pages-b1'))
    expect(kept).toHaveLength(60)
    expect(kept[0]).toBe('/p10/')
    expect(kept.at(-1)).toBe('/p69/')
  })

  it('on activate, deletes every cache of another build id and keeps its own', async () => {
    const w = worker({ id: 'b2' })
    for (const name of ['pages-b1', 'assets-b1', 'pages-b2', 'assets-b2', 'other'])
      w.stores.set(name, new Cache())
    await activate(w)
    expect([...w.stores.keys()].sort()).toEqual(['assets-b2', 'pages-b2'])
  })

  it('the message from the first page stores only listed pages and assets of this origin', async () => {
    const w = worker()
    let p: Promise<unknown> = Promise.resolve()
    w.on.get('message')?.({
      data: {
        opened: [
          `${ORIGIN}/`,
          `${ORIGIN}/assets/site.abcdef0123.js`,
          `${ORIGIN}/booking/`,
          `${ORIGIN}/staff/`,
          'https://other.test/assets/x.js',
          `${ORIGIN}/en/?q=1`,
          'not a url ::',
          42,
        ],
      },
      waitUntil: (x: Promise<unknown>) => (p = x),
    })
    await p
    expect(pathsIn(w.stores.get('pages-b1'))).toEqual(['/'])
    expect(pathsIn(w.stores.get('assets-b1'))).toEqual(['/assets/site.abcdef0123.js'])
    expect(w.fetched.map((u) => new URL(u).pathname).sort()).toEqual([
      '/',
      '/assets/site.abcdef0123.js',
    ])
  })

  it('SW_KILL: answers nothing, deletes every cache and unregisters on activate', async () => {
    const w = worker({ kill: true })
    w.stores.set('pages-old', new Cache())
    expect(w.on.has('fetch')).toBe(false)
    await activate(w)
    expect([...w.stores.keys()]).toEqual([])
    expect(w.unregistered).toBe(true)
  })
})
