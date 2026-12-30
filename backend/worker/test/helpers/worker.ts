// The Worker under test (cr-7-T3): createWorker over the backend's fixture build output with a stub
// renderer that records each view model (as backend/test/helpers/app.ts), a movable clock, a local
// D1 per test file, a stand-in for Workers static assets, and an inject() shim with Fastify's shape
// ({ method, url, headers, payload, remoteAddress } to { statusCode, headers, body }), so the
// ported backend tests keep their assertions.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname, join, relative, sep } from 'node:path'
import type { BuildManifest, Lang, RequestDoneVM, SiteConfig } from '@clinic/shared/core'
import { FIXED_NOW, testConfig, type ConfigVariant } from '@clinic/shared/fixtures'
import { afterAll, beforeAll } from 'vitest'
import { createWorker, type Worker } from '../../src/app.js'
import type { D1Database, Env, Fetcher } from '../../src/bindings.js'
import type { Clock } from '../../src/clock.js'
import type { Notify } from '../../src/http/notify.js'
import type { PageRenderer, PortalPagesRenderer, RouteTable } from '../../src/http/routes.js'
import { localD1, type LocalD1 } from './d1.js'

/** Written by backend/test/fixtures/make-out.mjs in the global setup. */
export const FIXTURE_OUT = join(import.meta.dirname, '..', '..', '..', 'test', 'fixtures', 'out')
export const FIXTURE_PUBLIC = join(FIXTURE_OUT, 'public')

export interface Rendered {
  name: string
  vm: unknown
  lang: Lang
}

export function stubRenderer(calls: Rendered[]): PageRenderer {
  const record =
    (name: string) =>
    (vm: unknown, given?: Lang): string => {
      // (cr-8-T18, P1) A cr-7 staff page takes no language argument: its chrome carries it.
      const chrome = (vm as { chrome?: { lang?: Lang } } | null)?.chrome
      const lang = given ?? chrome?.lang ?? 'fa'
      calls.push({ name, vm, lang })
      return `<!doctype html><html lang="${lang}"><body>${name}</body></html>`
    }
  return {
    booking: record('booking'),
    ticket: record('ticket'),
    visitIcs: record('visitIcs'),
    requestForm: record('requestForm'),
    // Like the real renderer: the call request's page exists in Persian and English only (R43).
    requestDone: (vm: RequestDoneVM, lang: Lang): string => {
      if (vm.kind === 'call' && lang !== 'fa' && lang !== 'en') {
        throw new Error(`${lang}: this page exists in Persian and English only`)
      }
      return record('requestDone')(vm, lang)
    },
    check: record('check'),
    error: record('error'),
    staff: {
      signIn: record('staff.signIn'),
      day: record('staff.day'),
      find: record('staff.find'),
      requests: record('staff.requests'),
      bookingForm: record('staff.bookingForm'),
      confirm: record('staff.confirm'),
      edit: record('staff.edit'),
      closures: record('staff.closures'),
      days: record('staff.days'),
      closeDay: record('staff.closeDay'),
      openDay: record('staff.openDay'),
      unlink: record('staff.unlink'),
      move: record('staff.move'),
      hours: record('staff.hours'),
      week: record('staff.week'),
    },
  }
}

/** (cr-8) The portal pages (web's PortalRenderer, cr-8-T6, T7), each recorded as `<group>.<name>`
 *  (`account.signIn`, `admin.home`, ...) with the page language. */
export function stubPortal(calls: Rendered[]): PortalPagesRenderer {
  const record =
    (name: string) =>
    (vm: { lang?: Lang; chrome?: { lang: Lang } | null }): string => {
      const lang = vm.lang ?? vm.chrome?.lang ?? 'fa'
      calls.push({ name, vm, lang })
      return `<!doctype html><html lang="${lang}"><body>${name}</body></html>`
    }
  const group = <K extends string>(prefix: string, names: readonly K[]) =>
    Object.fromEntries(names.map((n) => [n, record(`${prefix}.${n}`)])) as Record<
      K,
      ReturnType<typeof record>
    >
  return {
    account: group('account', ['signIn', 'signUp', 'oneTimePassword', 'password', 'profile']),
    portal: group('portal', [
      'home',
      'visits',
      'cancel',
      'record',
      'details',
      'change',
      'addPerson',
      'book',
      'bookDone',
    ]),
    staffPortal: group('staffPortal', [
      'home',
      'suggest',
      'linkLogin',
      'newMessage',
      'switches',
      'switchConfirm',
      'link',
      'newPatient',
      'similar',
      'oneTimePassword',
      'record',
      'versions',
      'messages',
      'thread',
      'followUps',
      'doctors',
      'adminRequests',
      'changeRequests',
    ]),
    admin: group('admin', [
      'home',
      'users',
      'newUser',
      'act',
      'merge',
      'audit',
      'figures',
      'profile',
      'erase',
      'sealed',
      'sealedRecord',
    ]),
  }
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
  '.xml': 'application/xml',
}

/** A stand-in for Workers static assets over `root` (html_handling "auto-trailing-slash",
 *  not_found_handling "none"): GET and HEAD, an ETag and 304, `/x/` serves `/x/index.html`,
 *  `/x/index.html` and `/x.html` (with `/x/index.html`) redirect to `/x/`. A file `x.html` is served at `/x`; `/x.html`, `/x/` and
 *  `/x/index/` redirect to the address without that ending (as `wrangler dev` 4.176.1 answers).
 *  Anything else 404 with no body. Precompressed copies are
 *  not served: on Cloudflare they are left out of the upload (.assetsignore). */
export function fixtureAssets(root: string = FIXTURE_PUBLIC): Fetcher {
  return {
    fetch: (request: Request) => {
      const path = decodeURIComponent(new URL(request.url).pathname)
      const none = () => Promise.resolve(new Response(null, { status: 404 }))
      const to = (location: string) =>
        Promise.resolve(new Response(null, { status: 307, headers: { location } }))
      const isFile = (file: string) => existsSync(file) && statSync(file).isFile()
      if (path.endsWith('/index.html')) return to(path.slice(0, -10))
      let file = join(root, path.endsWith('/') ? `${path}index.html` : path)
      const inside = relative(root, file)
      if (inside.startsWith(`..${sep}`) || inside === '..' || /\.(br|gz)$/.test(file)) return none()
      if (path.endsWith('.html') && isFile(file)) return to(path.slice(0, -5))
      const dirPage = join(root, path.slice(0, -5), 'index.html')
      if (path.endsWith('.html') && !isFile(file) && isFile(dirPage))
        return to(`${path.slice(0, -5)}/`)
      const bare = path.slice(0, -1)
      const slashedFile = path.endsWith('/index/') || !isFile(file)
      if (path.endsWith('/') && slashedFile && isFile(join(root, `${bare}.html`))) return to(bare)
      if (!path.endsWith('/') && !isFile(file)) file = `${file}.html`
      if (!isFile(file)) return none()
      const bytes = readFileSync(file)
      const etag = `"${createHash('sha256').update(bytes).digest('hex').slice(0, 32)}"`
      const headers = {
        'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
        etag,
        'cache-control': 'public, max-age=0, must-revalidate',
      }
      if (request.headers.get('if-none-match') === etag) {
        return Promise.resolve(new Response(null, { status: 304, headers }))
      }
      const body = request.method === 'HEAD' ? null : bytes
      return Promise.resolve(new Response(body, { status: 200, headers }))
    },
  }
}

export interface InjectOptions {
  method?: string
  url: string
  headers?: Record<string, string>
  payload?: string
  /** Sent as CF-Connecting-IP; Fastify's inject default. */
  remoteAddress?: string
  /** Another scheme and host than the Worker's own (the host redirect). */
  origin?: string
}

export interface Injected {
  statusCode: number
  headers: Record<string, string | undefined>
  body: string
  /** (cr-8-T38) The bytes as sent: `body` is decoded and drops a byte-order mark. */
  bytes: Uint8Array
  json(): unknown
}

export interface App {
  inject(options: InjectOptions | string): Promise<Injected>
}

export function appOf(worker: Worker, env: Env, origin: string): App {
  return {
    inject: async (options) => {
      const o = typeof options === 'string' ? { url: options } : options
      const method = o.method ?? 'GET'
      const request = new Request(`${o.origin ?? origin}${o.url}`, {
        method,
        headers: { 'cf-connecting-ip': o.remoteAddress ?? '127.0.0.1', ...o.headers },
        ...(o.payload === undefined || method === 'GET' || method === 'HEAD'
          ? {}
          : { body: o.payload }),
      })
      const response = await worker.fetch(request, env)
      const headers: Record<string, string | undefined> = {}
      response.headers.forEach((value, key) => {
        headers[key] = value
      })
      // Every Set-Cookie, one a line: a Record would keep only the last of them.
      const cookies = response.headers.getSetCookie()
      if (cookies.length > 0) headers['set-cookie'] = cookies.join('\n')
      const bytes = new Uint8Array(await response.arrayBuffer())
      const body = new TextDecoder().decode(bytes)
      return {
        statusCode: response.status,
        headers,
        body,
        bytes,
        json: (): unknown => JSON.parse(body),
      }
    },
  }
}

/** A movable clock (standards section 6: nothing reads the system time). */
function testClock(start: number): Clock & { set: (ms: number) => void } {
  let now = start
  return {
    now: () => now,
    set: (ms) => {
      now = ms
    },
  }
}

export const HASH_KEY = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)))

export function fixtureManifest(outDir: string = FIXTURE_OUT): BuildManifest {
  return JSON.parse(readFileSync(join(outDir, 'manifest.json'), 'utf8')) as BuildManifest
}

export interface TestWorker {
  app: App
  db: D1Database
  env: Env
  calls: Rendered[]
  logs: string[]
  /** Moves the Worker's clock; it starts at FIXED_NOW. */
  setNow(ms: number): void
  /** Runs the Worker's scheduled handler, as the Cron Trigger does. */
  scheduled(): Promise<void>
}

export interface TestWorkerOptions {
  variant?: ConfigVariant
  notify?: Notify
  production?: boolean
  /** Keeps the database as it is (a second isolate on the same D1). */
  keepDb?: boolean
  extend?: (routes: RouteTable) => void
  env?: Partial<Env>
  /** (cr-11-T104) Another build manifest than the fixture's. */
  manifest?: BuildManifest
  /** (cr-8) false: no portal renderer (a portal page is then a fault, 500). */
  portal?: false
  /** (cr-11-T45) The configuration with a change, for a switch the fixtures leave off. */
  configure?: (config: SiteConfig) => SiteConfig
}

/** Registers one local D1 for the test file; testWorker() empties it for each Worker it makes. */
export function useLocalD1(): () => LocalD1 {
  let d1: LocalD1 | undefined
  beforeAll(async () => {
    d1 = await localD1()
  })
  afterAll(async () => {
    await d1?.dispose()
  })
  return () => {
    if (d1 === undefined) throw new Error('useLocalD1: the database is not open yet')
    return d1
  }
}

export async function testWorker(
  d1: LocalD1,
  options: TestWorkerOptions = {},
): Promise<TestWorker> {
  if (options.keepDb !== true) await d1.reset()
  const calls: Rendered[] = []
  const logs: string[] = []
  const parsed = testConfig(options.variant ?? 'sample')
  const config = options.configure?.(parsed) ?? parsed
  const clock = testClock(Date.parse(FIXED_NOW))
  const worker = createWorker({
    renderer: stubRenderer(calls),
    ...(options.portal === false ? {} : { portal: stubPortal(calls) }),
    config,
    manifest: options.manifest ?? fixtureManifest(),
    clock,
    ...(options.notify === undefined ? {} : { notify: options.notify }),
    sink: (line) => logs.push(line),
    ...(options.extend === undefined ? {} : { extend: options.extend }),
  })
  const production = options.production ?? false
  const env: Env = {
    DB: d1.db,
    ASSETS: fixtureAssets(),
    ENVIRONMENT: production ? 'production' : 'development',
    CLIENT_HASH_KEY: HASH_KEY,
    ...options.env,
  }
  const origin = production ? new URL(config.site.url).origin : 'http://localhost'
  return {
    app: appOf(worker, env, origin),
    db: d1.db,
    env,
    calls,
    logs,
    setNow: clock.set,
    scheduled: () => worker.scheduled({ cron: '30 20 * * *' }, env),
  }
}
