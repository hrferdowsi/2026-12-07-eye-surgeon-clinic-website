// The Worker's CPU bench (cr-7-T3; plan section 1, "The free plan's 10 ms CPU limit"; standards
// 13f): drives the Worker's fetch handler in Node 26 with the real renderer from out/ and a local
// D1 (getPlatformProxy, Miniflare), 30 warm-up runs then 200 measured runs per route, and prints
// the median and p95 CPU of each (process.cpuUsage around the request and the reading of its body).
// D1 runs in its own local process, so its queries are waiting, not CPU, as on Cloudflare. The
// proxy's own work in this process (serialising each query and its rows) is not the Worker's: it
// is measured while any D1 call is in flight and shown apart, and the Worker's figure is the
// total less it. Both are printed.
// The staff day and week (cr-7-T4) run signed in, on a diary with every other time of the window
// booked and 60 requests.
// Target: p95 under 5 ms for public routes. Usage: `npm run build` once, then
// `npm run bench:worker -w backend` (the script compiles the Worker to backend/worker/dist first).
import { createHash, randomBytes } from 'node:crypto'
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
import { generatePassword, hashPassword } from '../dist/password.js'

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
  portal: renderer,
  config,
  manifest,
  clock: { now: () => NOW_MS },
  sink: () => undefined,
})
const KEY = btoa(String.fromCharCode(...new Uint8Array(32).fill(3)))
const STAFF_KEY = randomBytes(32).toString('base64')
const env = {
  DB: db,
  ASSETS,
  ENVIRONMENT: 'development',
  CLIENT_HASH_KEY: KEY,
  STAFF_PASSWORD_KEY: STAFF_KEY,
}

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

function request(method, path, fields, extra = {}) {
  serial += 1
  const headers = { 'cf-connecting-ip': address(), ...extra }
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

/** A signed-in staff session on a busy diary: every other grid time of the window booked (some
 *  cancelled, some confirmed), 60 requests, one closed afternoon. Returns the cookie and a day. */
async function staffDiary() {
  await reset()
  await db.batch([
    // Lines of an earlier route name the bench login, which is made anew below.
    ...['patient_message', 'note', 'staff_unread', 'message_read', 'staff_message'].map((t) =>
      db.prepare(`DELETE FROM ${t}`),
    ),
    db.prepare('DELETE FROM session'),
    db.prepare("DELETE FROM login WHERE sign_in = 'bench'"),
  ])
  const now = Math.floor(NOW_MS / 1000)
  const w = windowAt(config, now)
  const times = windowDates(w).flatMap((d) => gridOf(config, d))
  const length = config.booking.slot_minutes * 60
  const bookings = times
    .filter((_, i) => i % 2 === 0)
    .map((t, i) =>
      db
        .prepare(
          `INSERT INTO booking (reference, view_key, starts_at, ends_at, status, confirmed_at, name,
             phone, is_child, age, reason, note, heard_from, lang, source, created_at, doctor_id)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, '', ?12, ?13, ?14, ?15, 1)`,
        )
        .bind(
          String(30_000_000 + i),
          `bench-view-${String(i).padStart(11, '0')}`,
          t,
          t + length,
          i % 7 === 3 ? 'cancelled' : 'booked',
          i % 3 === 0 ? now : null,
          BODIES.booking.name,
          `+98912000${String(1000 + i).slice(-4)}`,
          i % 4 === 0 ? 1 : 0,
          i % 4 === 0 ? 8 : null,
          'strabismus',
          i % 2 === 0 ? 'search' : null,
          ['fa', 'en', 'ar', 'tg'][i % 4],
          i % 5 === 0 ? 'staff' : 'web',
          now - (i % 10) * 86_400,
        ),
    )
  const requests = Array.from({ length: 60 }, (_, i) =>
    db
      .prepare(
        `INSERT INTO request (reference, view_key, kind, status, cause, name, phone, email, country,
           reach_by, reason, preferred_days, lang, created_at)
         VALUES (?1, ?2, ?3, ?4, 'chosen', ?5, ?6, ?7, ?8, ?9, 'eyelids', 'sat,wed', 'fa', ?10)`,
      )
      .bind(
        String(40_000_000 + i),
        `bench-req-${String(i).padStart(12, '0')}`,
        i % 4 === 0 ? 'abroad' : 'call',
        ['new', 'called', 'closed'][i % 3],
        BODIES.booking.name,
        i % 4 === 0 ? null : `+98912000${String(5000 + i).slice(-4)}`,
        i % 4 === 0 ? `p${String(i)}@example.com` : null,
        i % 4 === 0 ? 'OM' : null,
        i % 4 === 0 ? 'email' : 'call',
        now - (i % 7) * 86_400,
      ),
  )
  await db.batch([...bookings, ...requests])
  const day = windowDates(w).find((d) => gridOf(config, d).length > 0)
  const first = gridOf(config, day)[0]
  await db
    .prepare(
      "INSERT INTO closure (starts_at, ends_at, note, created_by, created_at) VALUES (?1, ?2, '', NULL, ?3)",
    )
    .bind(first + 6 * length, first + 10 * length, now)
    .run()
  const token = randomBytes(32).toString('base64url')
  const pass = generatePassword()
  const account = await db
    .prepare(
      `INSERT INTO login (sign_in, password_hash, created_at, role, name_fa, name_en)
       VALUES ('bench', ?2, ?1, 'admin', 'bench', 'bench') RETURNING id`,
    )
    .bind(now, await hashPassword(pass, STAFF_KEY))
    .first()
  await db
    .prepare(
      'INSERT INTO session (token_hash, account_id, csrf, created_at, last_seen_at) VALUES (?1, ?2, ?3, ?4, ?4)',
    )
    .bind(createHash('sha256').update(token).digest('hex'), account.id, 'bench-csrf', now)
    .run()
  return { cookie: `session=${token}`, day, pass }
}

/** (cr-8-sit4-performance-1) The staff diary's admin, 3 000 patient logins, and a live R55 pause:
 *  one for a made-up name and one for a login's email, with its lock row (db/staff.ts). Before the
 *  fix, any live pause row made the users page hash every login's sign-in forms. */
async function usersWithPause() {
  const state = await staffDiary()
  const now = Math.floor(NOW_MS / 1000)
  const made = await db
    .prepare("SELECT count(*) AS n FROM login WHERE email LIKE 'many%@example.com'")
    .first()
  for (let start = 0; made.n === 0 && start < 3000; start += 100) {
    await db.batch(
      Array.from({ length: 100 }, (_, i) =>
        db
          .prepare(
            `INSERT INTO login (sign_in, role, email, name_fa, name_en, password_hash, created_at)
             VALUES (?1, 'patient', ?2, '', 'Sample Many', 'x', ?3)`,
          )
          .bind(String(3_900_000 + start + i), `many${String(start + i)}@example.com`, now),
      ),
    )
  }
  const locked = await db.prepare("SELECT id FROM login WHERE email = 'many7@example.com'").first()
  await db.batch(
    ['pause|bench-nobody', 'pause|bench-many7', `lock|${String(locked.id)}`].map((subject) =>
      db
        .prepare("INSERT INTO attempt (kind, subject, at) VALUES ('sign-in', ?1, ?2)")
        .bind(subject, now - 60),
    ),
  )
  return state
}

/** (D43, cr-8-performance-p1-1) The heaviest record sections at their worst case: a record with
 *  100 conversation lines of about 300 characters (half by a patient login, some questions) and 50
 *  general notes (the most the care section shows), read by the admin. */
async function longRecord() {
  // Lines name the bench login, which staffDiary makes anew: they go first.
  await db.batch([db.prepare('DELETE FROM patient_message'), db.prepare('DELETE FROM note')])
  const state = await staffDiary()
  const now = Math.floor(NOW_MS / 1000)
  let record = await db.prepare("SELECT id FROM patient WHERE name_key = 'benchlong'").first()
  if (record === null) {
    record = await db
      .prepare(
        `INSERT INTO patient (first_name, last_name, name_key, created_at)
         VALUES ('سارا', 'نمونه', 'benchlong', ?1) RETURNING id`,
      )
      .bind(now)
      .first()
    const login = await db
      .prepare(
        `INSERT INTO login (sign_in, role, name_fa, name_en, password_hash, created_at)
         VALUES ('3999999', 'patient', '', '', 'x', ?1) RETURNING id`,
      )
      .bind(now)
      .first()
    await db.batch([
      db
        .prepare('INSERT INTO issued_number (number, patient_id, issued_at) VALUES (?1, ?2, ?3)')
        .bind('3999999', record.id, now),
      db
        .prepare(
          `INSERT INTO login_patient (login_id, patient_id, relationship, created_at)
           VALUES (?1, ?2, 'self', ?3)`,
        )
        .bind(login.id, record.id, now),
    ])
  }
  const staff = await db.prepare("SELECT id FROM login WHERE sign_in = 'bench'").first()
  const patient = await db.prepare("SELECT id FROM login WHERE sign_in = '3999999'").first()
  const text = 'این یک پیام نمونه برای سنجش است و داده واقعی نیست. '.repeat(6).slice(0, 300)
  await db.batch([
    ...Array.from({ length: 100 }, (_, i) =>
      db
        .prepare(
          `INSERT INTO patient_message (patient_id, author, is_question, text, created_at,
             staff_read_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5)`,
        )
        .bind(
          record.id,
          i % 2 === 0 ? staff.id : patient.id,
          i % 10 === 0 ? 1 : 0,
          text,
          now - (100 - i) * 600,
        ),
    ),
    ...Array.from({ length: 50 }, (_, i) =>
      db
        .prepare(
          `INSERT INTO note (patient_id, kind, heading, text, author, created_at)
           VALUES (?1, 'general', '', ?2, ?3, ?4)`,
        )
        .bind(record.id, text, staff.id, now - (50 - i) * 600),
    ),
  ])
  return { ...state, pid: record.id }
}

/** (cr-11-T33) The home of cards of an assistant, on the busy diary. */
async function assistantHome() {
  const state = await staffDiary()
  await db.batch([db.prepare("DELETE FROM login WHERE sign_in = 'bench-desk'")])
  const now = Math.floor(NOW_MS / 1000)
  const account = await db
    .prepare(
      `INSERT INTO login (sign_in, password_hash, created_at, role, name_fa, name_en)
       VALUES ('bench-desk', 'x', ?1, 'assistant', 'bench', 'bench') RETURNING id`,
    )
    .bind(now)
    .first()
  const token = randomBytes(32).toString('base64url')
  await db
    .prepare(
      'INSERT INTO session (token_hash, account_id, csrf, created_at, last_seen_at) VALUES (?1, ?2, ?3, ?4, ?4)',
    )
    .bind(createHash('sha256').update(token).digest('hex'), account.id, 'bench-csrf', now)
    .run()
  return { ...state, cookie: `session=${token}` }
}

/** (cr-11-T36) The conversation list at the volume of sit9: 3 000 threads with 9 000 replies and
 *  300 patients' conversations of 20 lines, read by the admin, who may read every thread. */
async function conversations() {
  await db.batch(
    ['staff_unread', 'message_read', 'patient_message', 'staff_message'].map((t) =>
      db.prepare(`DELETE FROM ${t}`),
    ),
  )
  const state = await staffDiary()
  const now = Math.floor(NOW_MS / 1000)
  const me = await db.prepare("SELECT id FROM login WHERE sign_in = 'bench'").first()
  const seq = (n) =>
    `WITH RECURSIVE q(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM q WHERE i < ${String(n)})`
  const made = await db
    .prepare("SELECT count(*) AS n FROM patient WHERE name_key = 'benchtalk'")
    .first()
  if (made.n === 0) {
    await db
      .prepare(
        `${seq(300)} INSERT INTO patient (first_name, last_name, name_key, created_at)
         SELECT 'Sample', 'Talk', 'benchtalk', ?1 FROM q`,
      )
      .bind(now)
      .run()
    await db
      .prepare(
        `INSERT INTO issued_number (number, patient_id, issued_at)
         SELECT CAST(4200000 + id AS TEXT), id, ?1 FROM patient WHERE name_key = 'benchtalk'`,
      )
      .bind(now)
      .run()
  }
  await db.batch([
    db
      .prepare(
        `${seq(3000)} INSERT INTO staff_message (id, sender, addressee, text, created_at)
         SELECT i, ?1, NULL, 'Sample thread text for the bench', ?2 - i FROM q`,
      )
      .bind(me.id, now),
    db
      .prepare(
        `${seq(9000)} INSERT INTO staff_message (thread_id, sender, addressee, text, created_at)
         SELECT 1 + i % 3000, ?1, NULL, 'Sample reply text for the bench', ?2 - i % 3000 FROM q`,
      )
      .bind(me.id, now),
    db
      .prepare(
        `${seq(20)} INSERT INTO patient_message (patient_id, author, text, created_at, staff_read_at)
         SELECT p.id, ?1, 'Sample patient line for the bench', ?2 - p.id * 3 - q.i, ?2
         FROM q, patient p WHERE p.name_key = 'benchtalk'`,
      )
      .bind(me.id, now),
  ])
  return state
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
  {
    name: 'GET /staff/day/{date}/ (staff, busy day)',
    setup: staffDiary,
    make: (s) => request('GET', `/staff/day/${s.day}/`, undefined, { cookie: s.cookie }),
  },
  {
    name: 'GET /staff/week/ (staff, current week)',
    setup: staffDiary,
    make: (s) => request('GET', '/staff/week/', undefined, { cookie: s.cookie }),
  },
  // (cr-8-T21) The portal. A name with "password hash" pays one PBKDF2, so it is read apart from
  // the 5 ms page target; "(staff" keeps a signed-in route out of the public summary line.
  { name: 'GET /sign-in/ (fa)', make: () => request('GET', '/sign-in/') },
  { name: 'GET /en/sign-in/ (en)', make: () => request('GET', '/en/sign-in/') },
  { name: 'GET /sign-up/', make: () => request('GET', '/sign-up/') },
  {
    name: 'POST /sign-in/ (password hash, unknown login)',
    before: reset,
    make: () =>
      request(
        'POST',
        '/sign-in/',
        { user: `nobody${String(serial)}@example.com`, pass: 'not-a-password' },
        { origin: 'http://localhost' },
      ),
    expect: 401,
  },
  {
    name: 'POST /sign-up/ (password hash)',
    before: reset,
    make: () =>
      request(
        'POST',
        '/sign-up/',
        {
          first: 'سارا',
          last: 'نمونه',
          tel: `0912001${String(1000 + (serial % 9000))}`,
          consent: 'on',
          form_token: `bsignup${String(serial).padStart(12, '0')}`,
        },
        { origin: 'http://localhost' },
      ),
  },
  {
    name: 'POST /sign-in/ (staff, password hash)',
    setup: staffDiary,
    make: (s) =>
      request('POST', '/sign-in/', { user: 'bench', pass: s.pass }, { origin: 'http://localhost' }),
    expect: 303,
  },
  {
    name: 'GET /staff/admin/ (staff)',
    setup: staffDiary,
    make: (s) => request('GET', '/staff/admin/', undefined, { cookie: s.cookie }),
  },
  {
    name: 'GET /staff/admin/users/new/ (staff)',
    setup: staffDiary,
    make: (s) => request('GET', '/staff/admin/users/new/', undefined, { cookie: s.cookie }),
  },
  {
    name: 'GET /staff/admin/users/ (staff, 3000 logins, pause)',
    setup: usersWithPause,
    make: (s) => request('GET', '/staff/admin/users/', undefined, { cookie: s.cookie }),
  },
  {
    name: 'POST /staff/admin/users/export/ (staff, pause)',
    setup: usersWithPause,
    make: (s) =>
      request(
        'POST',
        '/staff/admin/users/export/',
        { csrf: 'bench-csrf' },
        { cookie: s.cookie, origin: 'http://localhost' },
      ),
  },
  {
    // cr-8-T39 part 2: the current month's figures over the diary above (SQL aggregates only).
    name: 'GET /staff/admin/figures/ (staff)',
    setup: staffDiary,
    make: (s) => request('GET', '/staff/admin/figures/', undefined, { cookie: s.cookie }),
  },
  {
    name: 'GET record talk, long (staff)',
    setup: longRecord,
    make: (s) =>
      request('GET', `/staff/patients/${String(s.pid)}/talk/`, undefined, { cookie: s.cookie }),
  },
  {
    name: 'GET record care, 50 notes (staff)',
    setup: longRecord,
    make: (s) =>
      request('GET', `/staff/patients/${String(s.pid)}/care/`, undefined, { cookie: s.cookie }),
  },
  {
    name: 'GET /staff/patients/new/ (staff)',
    setup: staffDiary,
    make: (s) => request('GET', '/staff/patients/new/', undefined, { cookie: s.cookie }),
  },
  // Last: their rows name logins that staffDiary would delete.
  {
    name: 'GET /staff/ (staff, home of cards)',
    setup: assistantHome,
    make: (s) => request('GET', '/staff/', undefined, { cookie: s.cookie }),
  },
  {
    name: 'GET /staff/messages/ (staff, 3000 threads)',
    setup: conversations,
    make: (s) => request('GET', '/staff/messages/', undefined, { cookie: s.cookie }),
  },
]

const at = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))]

const results = []
// BENCH_ONLY=text measures only the routes whose name holds it.
const only = process.env.BENCH_ONLY ?? ''
for (const route of routes.filter((r) => r.name.includes(only))) {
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
  `${pad('route', 46)}${pad('median', 9)}${pad('p95', 9)}${pad('p95 total', 11)}${pad('D1 proxy', 10)}\n`,
)
for (const r of results) {
  const over =
    r.p95 > TARGET_MS ? `  OVER ${String(TARGET_MS)} ms by ${(r.p95 - TARGET_MS).toFixed(2)}` : ''
  process.stdout.write(
    `${pad(r.route, 46)}${pad(r.median.toFixed(2), 9)}${pad(r.p95.toFixed(2), 9)}` +
      `${pad(r.total.toFixed(2), 11)}${pad(r.proxy.toFixed(2), 10)}${over}\n`,
  )
}
process.stdout.write(
  'median and p95: the Worker (total less the local D1 proxy); p95 total: everything measured; ' +
    'D1 proxy: median CPU of the local proxy per request.\n',
)
// (cr-8-T17b, change request bench-worker-portal) A route named "password hash" pays one PBKDF2
// on purpose: it is printed above and judged against the Workers Paid note (guide section 11), not
// the 5 ms page target.
const over = results.filter(
  (r) => r.p95 > TARGET_MS && !r.route.includes('(staff') && !r.route.includes('password hash'),
)
process.stdout.write(
  over.length === 0
    ? `Every public route is under ${String(TARGET_MS)} ms at p95.\n`
    : `Public routes over ${String(TARGET_MS)} ms at p95: ${over.map((r) => r.route).join('; ')}\n`,
)
