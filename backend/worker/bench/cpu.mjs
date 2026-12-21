// The Worker's CPU bench (cr-7-T3; plan section 1, "The free plan's 10 ms CPU limit"; standards
// 13f): drives the Worker's fetch handler in Node 26 with the real renderer from out/ and a local
// D1 (getPlatformProxy, Miniflare), 30 warm-up runs then 200 measured runs per route, and prints
// the median and p95 CPU of each (process.cpuUsage around the request and the reading of its body).
// D1 runs in its own local process, so its queries are waiting, not CPU, as on Cloudflare. The
// proxy's own work in this process (serialising each query and its rows) is not the Worker's: it
// is measured while any D1 call is in flight and shown apart, and the Worker's figure is the
// total less it. Both are printed.
// Target: p95 under 5 ms for public routes. Usage: `npm run build` once, then
// `npm run bench:worker -w backend` (the script compiles the Worker to backend/worker/dist first).
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gridOf, instantAt, windowAt, windowDates } from '@clinic/backend/pure'
import { BUILT_CONFIG_FILE, parseConfig, toSlotValue } from '@clinic/shared/core'
import { BODIES } from '@clinic/shared/fixtures'
import { createRendererFrom, parseRenderData } from '@clinic/web/renderer'
import { getPlatformProxy } from 'wrangler'
import { createWorker } from '../dist/app.js'

const cpuMs = (used) => (used.user + used.system) / 1000
const WARM = 30
const RUNS = 200
const TARGET_MS = 5
const here = (p) => fileURLToPath(new URL(p, import.meta.url))
const OUT = here('../../../out/')
const CONFIG = here('../test/wrangler.toml')
const MIGRATIONS = here('../migrations/')

if (!existsSync(join(OUT, 'manifest.json'))) {
  process.stderr.write('bench: out/ has no build; run `npm run build` at the root first\n')
  process.exit(1)
}

const json = (name) => JSON.parse(readFileSync(join(OUT, name), 'utf8'))
const manifest = json('manifest.json')
const config = parseConfig(json(BUILT_CONFIG_FILE), BUILT_CONFIG_FILE)
const renderer = createRendererFrom({
  manifest,
  config,
  renderData: parseRenderData(json('web-render.json')),
})

/** Built files held in memory, so the stand-in for Workers static assets costs next to nothing. */
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript' }
const files = new Map()
function load(dir, prefix) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) load(path, `${prefix}${name}/`)
    else if (!/\.(br|gz)$/.test(name)) files.set(`${prefix}${name}`, readFileSync(path))
  }
}
load(join(OUT, 'public'), '/')
const ASSETS = {
  fetch: (request) => {
    const path = new URL(request.url).pathname
    const body = files.get(path.endsWith('/') ? `${path}index.html` : path)
    if (body === undefined) return Promise.resolve(new Response(null, { status: 404 }))
    const type = TYPES[extname(path.endsWith('/') ? 'x.html' : path)] ?? 'application/octet-stream'
    return Promise.resolve(new Response(body, { headers: { 'content-type': type, etag: '"b"' } }))
  },
}

/** The statements of a migration file: comments dropped, split at `;` ending a line. */
const statementsOf = (sql) =>
  sql
    .split('\n')
    .filter((l) => !l.trimStart().startsWith('--'))
    .join('\n')
    .split(/;\s*(?:\n|$)/)
    .map((s) => s.trim())
    .filter((s) => s !== '')

const dir = mkdtempSync(join(tmpdir(), 'clinic-bench-'))
const proxy = await getPlatformProxy({
  configPath: CONFIG,
  persist: { path: dir },
  remoteBindings: false,
  envFiles: [],
})
const raw = proxy.env.DB
/** CPU spent while a D1 call is in flight (overlapping calls counted once). */
let inFlight = 0
let since = null
let proxyMs = 0
const timed = async (call) => {
  if (inFlight++ === 0) since = process.cpuUsage()
  try {
    return await call()
  } finally {
    if (--inFlight === 0) proxyMs += cpuMs(process.cpuUsage(since))
  }
}
const wrap = (stmt) => ({
  bind: (...v) => wrap(stmt.bind(...v)),
  first: (...a) => timed(() => stmt.first(...a)),
  all: () => timed(() => stmt.all()),
  run: () => timed(() => stmt.run()),
  inner: stmt,
})
const db = {
  prepare: (sql) => wrap(raw.prepare(sql)),
  batch: (list) => timed(() => raw.batch(list.map((s) => s.inner))),
}
for (const file of readdirSync(MIGRATIONS)
  .filter((f) => f.endsWith('.sql'))
  .sort()) {
  const sql = readFileSync(join(MIGRATIONS, file), 'utf8')
  await db.batch(statementsOf(sql).map((s) => db.prepare(s)))
}
const reset = () =>
  db.batch(['request', 'booking', 'closure', 'attempt'].map((t) => db.prepare(`DELETE FROM ${t}`)))

// A fixed time on an office day morning (Tehran), so the booking page shows the whole window.
const NOW_MS = Date.parse('2026-12-13T05:30:00Z')
const worker = createWorker({
  renderer,
  config,
  manifest,
  clock: { now: () => NOW_MS },
  sink: () => undefined,
})
const KEY = btoa(String.fromCharCode(...new Uint8Array(32).fill(3)))
const env = { DB: db, ASSETS, ENVIRONMENT: 'development', CLIENT_HASH_KEY: KEY }

/** The first bookable time of the window, as the form's slot value. */
function firstSlot() {
  const now = Math.floor(NOW_MS / 1000)
  const w = windowAt(config, now)
  for (const date of windowDates(w)) {
    const t = gridOf(config, date).find((s) => s >= w.earliest)
    if (t !== undefined) return toSlotValue(instantAt(t))
  }
  throw new Error('bench: no office time in the window')
}
const SLOT = firstSlot()

let serial = 0
const address = () =>
  `198.51.${String(Math.floor(serial / 250) % 250)}.${String((serial % 250) + 1)}`
const form = (fields) => {
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries(fields)) for (const x of [v].flat()) params.append(k, x)
  return params.toString()
}

function request(method, path, fields) {
  serial += 1
  const headers = { 'cf-connecting-ip': address() }
  if (fields === undefined) return new Request(`http://localhost${path}`, { method, headers })
  return new Request(`http://localhost${path}`, {
    method,
    headers: { ...headers, 'content-type': 'application/x-www-form-urlencoded' },
    body: form(fields),
  })
}

const bookingFields = () => ({
  ...BODIES.booking,
  slot: SLOT,
  form_token: `bench${String(serial).padStart(12, '0')}`,
  tel: `0912000${String(1000 + (serial % 9000))}`,
})

/** One booking made outside the measurement, for the ticket, the calendar file and the check. */
async function oneBooking() {
  await reset()
  const fields = bookingFields()
  const res = await worker.fetch(request('POST', '/booking/', fields), env)
  const location = res.headers.get('location') ?? ''
  if (res.status !== 303) throw new Error(`bench: booking answered ${String(res.status)}`)
  const row = await db.prepare('SELECT reference, phone FROM booking').first()
  return { ticket: location, ref: row.reference, tel: fields.tel }
}

const routes = [
  { name: 'GET / (static passthrough)', make: () => request('GET', '/') },
  { name: 'GET /booking/ (fa, 45 days)', make: () => request('GET', '/booking/') },
  { name: 'GET /en/booking/ (en, 45 days)', make: () => request('GET', '/en/booking/') },
  {
    name: 'POST /booking/ (to the ticket, 303)',
    before: reset,
    make: () => request('POST', '/booking/', bookingFields()),
    expect: 303,
  },
  { name: 'GET ticket', setup: oneBooking, make: (s) => request('GET', s.ticket) },
  { name: 'GET visit.ics', setup: oneBooking, make: (s) => request('GET', `${s.ticket}visit.ics`) },
  { name: 'GET /check/', make: () => request('GET', '/check/') },
  {
    name: 'POST /check/ (right pair)',
    setup: oneBooking,
    make: (s) => request('POST', '/check/', { ref: s.ref, tel: s.tel }),
    expect: 200,
  },
  {
    name: 'POST /request/ (303)',
    before: reset,
    make: () =>
      request('POST', '/request/', {
        ...BODIES.request,
        form_token: `breq${String(serial).padStart(12, '0')}`,
      }),
    expect: 303,
  },
  { name: 'GET /healthz', make: () => request('GET', '/healthz') },
]

const at = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))]

const results = []
for (const route of routes) {
  const state = route.setup ? await route.setup() : undefined
  const times = []
  const totals = []
  const proxies = []
  for (let i = 0; i < WARM + RUNS; i++) {
    if (route.before) await route.before()
    const req = route.make(state)
    proxyMs = 0
    const before = process.cpuUsage()
    const res = await worker.fetch(req, env)
    await res.arrayBuffer()
    const used = cpuMs(process.cpuUsage(before))
    if (res.status !== (route.expect ?? 200)) {
      throw new Error(`bench: ${route.name} answered ${String(res.status)}`)
    }
    if (i >= WARM) {
      totals.push(used)
      proxies.push(proxyMs)
      times.push(Math.max(0, used - proxyMs))
    }
  }
  for (const list of [times, totals, proxies]) list.sort((a, b) => a - b)
  results.push({
    route: route.name,
    median: at(times, 0.5),
    p95: at(times, 0.95),
    total: at(totals, 0.95),
    proxy: at(proxies, 0.5),
  })
}

await proxy.dispose()
rmSync(dir, { recursive: true, force: true })

const pad = (s, n) => String(s).padEnd(n)
process.stdout.write(
  `Worker CPU per request, ms (${String(RUNS)} runs after ${String(WARM)} warm-up; Node ${process.version})\n`,
)
process.stdout.write(
  `${pad('route', 40)}${pad('median', 9)}${pad('p95', 9)}${pad('p95 total', 11)}${pad('D1 proxy', 10)}\n`,
)
for (const r of results) {
  const over =
    r.p95 > TARGET_MS ? `  OVER ${String(TARGET_MS)} ms by ${(r.p95 - TARGET_MS).toFixed(2)}` : ''
  process.stdout.write(
    `${pad(r.route, 40)}${pad(r.median.toFixed(2), 9)}${pad(r.p95.toFixed(2), 9)}` +
      `${pad(r.total.toFixed(2), 11)}${pad(r.proxy.toFixed(2), 10)}${over}\n`,
  )
}
process.stdout.write(
  'median and p95: the Worker (total less the local D1 proxy); p95 total: everything measured; ' +
    'D1 proxy: median CPU of the local proxy per request.\n',
)
const over = results.filter((r) => r.p95 > TARGET_MS)
process.stdout.write(
  over.length === 0
    ? `Every route is under ${String(TARGET_MS)} ms at p95.\n`
    : `Over ${String(TARGET_MS)} ms at p95: ${over.map((r) => r.route).join('; ')}\n`,
)
