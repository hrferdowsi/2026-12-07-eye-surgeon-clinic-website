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
// (cr-11-T53) The pages of cr-11 run on 5 000 records and a day of 60 bookings, each judged at
// 10 ms p95 (standards, portal pages); for them the D1 rows read, the Brotli size of the answer and
// the wall time on this machine are printed too.
// Target: p95 under 5 ms for public routes. Usage: `npm run build` once, then
// `npm run bench:worker -w backend` (the script compiles the Worker to backend/worker/dist first, and
// runs this with NODE_ENV=production, so that React is the build the Worker is deployed with).
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { loadavg, tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { brotliCompressSync, constants } from 'node:zlib'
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
/** D1 rows read since the request began. */
let rowsRead = 0
const counted = async (call) => {
  const result = await timed(call)
  for (const r of [result].flat()) rowsRead += r.meta?.rows_read ?? 0
  return result
}
/** A statement is prepared on the proxy only when it is run, inside the timed span: there each
 *  `prepare` and `bind` is a round trip to the other process, which is not the Worker's CPU. */
const real = ({ sql, args }) => {
  const statement = raw.prepare(sql)
  return args === undefined ? statement : statement.bind(...args)
}
const wrap = (sql, args) => {
  const me = { sql, args }
  const all = () => counted(() => real(me).all())
  return {
    ...me,
    bind: (...v) => wrap(sql, v),
    // `first` answers without the count of rows read, so it is made from `all`.
    first: async (column) => {
      const row = (await all()).results[0] ?? null
      return column === undefined || row === null ? row : row[column]
    },
    all,
    run: () => counted(() => real(me).run()),
  }
}
const db = {
  prepare: (sql) => wrap(sql),
  batch: (list) => counted(() => raw.batch(list.map(real))),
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

/** The sign-up routes draw patient numbers at random, and the seeds below take fixed blocks from
 *  3900000 to 5009999: a drawn number inside them would break a seed. Moved out, before the first
 *  seed, to 7900000 and up. */
async function moveDrawnNumbers() {
  const moved = (column) => `UPDATE ${column[0]} SET ${column[1]} =
    CAST(CAST(${column[1]} AS INTEGER) + 4000000 AS TEXT)
    WHERE length(${column[1]}) = 7 AND ${column[1]} BETWEEN '3900000' AND '5009999'`
  await db.batch([
    db.prepare(moved(['login', 'sign_in'])),
    db.prepare(moved(['issued_number', 'number'])),
  ])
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
  if (made.n === 0) await moveDrawnNumbers()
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

// ---------- cr-11-T53: the new pages, on 5 000 records and a day of 60 bookings ----------

const RECORDS = 5000
/** Patient logins with a record of their own, among the 5 000. */
const PATIENT_LOGINS = 3000
const DAY_BOOKINGS = 60
const numbers = `WITH RECURSIVE q(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM q WHERE i < ${String(RECORDS)})`

/** A login of these routes, never deleted (their audit lines name it), and a new session. */
async function seat(signIn, role) {
  const now = Math.floor(NOW_MS / 1000)
  let account = await db.prepare('SELECT id FROM login WHERE sign_in = ?1').bind(signIn).first()
  account ??= await db
    .prepare(
      `INSERT INTO login (sign_in, password_hash, created_at, role, name_fa, name_en)
       VALUES (?1, 'x', ?2, ?3, 'Sample', 'Sample') RETURNING id`,
    )
    .bind(signIn, now, role)
    .first()
  const token = randomBytes(32).toString('base64url')
  await db
    .prepare(
      'INSERT INTO session (token_hash, account_id, csrf, created_at, last_seen_at) VALUES (?1, ?2, ?3, ?4, ?4)',
    )
    .bind(createHash('sha256').update(token).digest('hex'), account.id, 'bench-csrf', now)
    .run()
  return { cookie: `session=${token}`, id: account.id }
}

/** 5 000 records with numbers and mobiles, 3 000 of them with a patient login. Made once. */
async function records() {
  const now = Math.floor(NOW_MS / 1000)
  const first = await db.prepare("SELECT id FROM patient WHERE name_key = 'sampleperson1'").first()
  if (first !== null) return first.id
  await db.batch([
    db
      .prepare(
        `${numbers} INSERT INTO patient (first_name, last_name, name_key, mobile, mobile_cc,
           birth_date, created_at)
         SELECT 'Sample', 'Person' || i, 'sampleperson' || i, '+98913' || printf('%07d', i), '98',
           '1990-01-01', ?1 FROM q`,
      )
      .bind(now),
    db
      .prepare(
        `INSERT INTO issued_number (number, patient_id, issued_at)
         SELECT CAST(5000000 + CAST(substr(name_key, 13) AS INTEGER) AS TEXT), id, ?1 FROM patient
         WHERE name_key GLOB 'sampleperson[0-9]*'`,
      )
      .bind(now),
    db
      .prepare(
        `${numbers} INSERT INTO login (sign_in, role, name_fa, name_en, password_hash, created_at)
         SELECT CAST(5000000 + i AS TEXT), 'patient', '', '', 'x', ?1 FROM q WHERE i <= ?2`,
      )
      .bind(now, PATIENT_LOGINS),
    db.prepare(
      `INSERT INTO login_patient (login_id, patient_id, relationship, created_at)
       SELECT l.id, n.patient_id, 'self', l.created_at FROM login l
       JOIN issued_number n ON n.number = l.sign_in
       WHERE l.role = 'patient' AND n.number GLOB '500[0-9][0-9][0-9][0-9]'`,
    ),
  ])
  return (await db.prepare("SELECT id FROM patient WHERE name_key = 'sampleperson1'").first()).id
}

/** One office day with 60 bookings of doctor 1, six minutes apart: every other one linked to a
 *  record, the others unlinked and likely a record's by name and phone (R70a). */
async function busyDay() {
  await reset()
  const base = await records()
  const now = Math.floor(NOW_MS / 1000)
  const w = windowAt(config, now)
  const day = windowDates(w).find((d) => gridOf(config, d).length > 0)
  const start = Math.floor(Date.parse(`${day}T10:00:00+03:30`) / 1000)
  await db.batch(
    Array.from({ length: DAY_BOOKINGS }, (_, i) =>
      db
        .prepare(
          `INSERT INTO booking (reference, view_key, starts_at, ends_at, status, name, first_name,
             last_name, phone, phone_cc, is_child, reason, note, lang, source, created_at,
             doctor_id, patient_id)
           VALUES (?1, ?2, ?3, ?4, 'booked', ?5, 'Sample', ?6, ?7, '98', 0, 'strabismus', '',
             'fa', 'web', ?8, 1, ?9)`,
        )
        .bind(
          String(50_000_000 + i),
          `bench-day-${String(i).padStart(12, '0')}`,
          start + i * 360,
          start + i * 360 + 360,
          `Sample Person${String(i + 1)}`,
          `Person${String(i + 1)}`,
          `+98913${String(i + 1).padStart(7, '0')}`,
          now,
          i % 2 === 0 ? base + i : null,
        ),
    ),
  )
  return { day }
}

async function staffOnBusyDay(signIn, role) {
  const state = await busyDay()
  const me = await seat(signIn, role)
  if (role === 'doctor') {
    await db.prepare('UPDATE doctor SET login_id = ?1 WHERE id = 1').bind(me.id).run()
  }
  return { ...state, ...me }
}

/** A patient with a linked child, visits to come, shared notes and a conversation. */
async function patientHome() {
  const base = await records()
  const me = await seat(String(5_000_001), 'patient')
  const now = Math.floor(NOW_MS / 1000)
  await db.batch([
    db
      .prepare(
        `INSERT OR IGNORE INTO login_patient (login_id, patient_id, relationship, created_at)
         VALUES (?1, ?2, 'mother', ?3)`,
      )
      .bind(me.id, base + 4999, now),
    ...Array.from({ length: 6 }, (_, i) =>
      db
        .prepare(
          `INSERT OR IGNORE INTO booking (reference, view_key, starts_at, ends_at, status, name,
             phone, is_child, reason, note, lang, source, created_at, doctor_id, patient_id)
           VALUES (?1, ?2, ?3, ?3 + 900, 'booked', 'Sample Person1', '+98913${String(1).padStart(7, '0')}', 0,
             'strabismus', '', 'fa', 'web', ?4, 1, ?5)`,
        )
        .bind(
          String(51_000_000 + i),
          `bench-home-${String(i).padStart(12, '0')}`,
          now + (i + 2) * 86_400,
          now,
          i % 2 === 0 ? base : base + 4999,
        ),
    ),
    ...Array.from({ length: 20 }, (_, i) =>
      db
        .prepare(
          `INSERT INTO patient_message (patient_id, author, text, created_at, staff_read_at)
           VALUES (?1, ?2, 'Sample line for the bench', ?3, ?3)`,
        )
        .bind(base, me.id, now - i * 60),
    ),
  ])
  return me
}

/** The erase page of a record with 40 visits, 50 notes, 100 messages and unlinked bookings that
 *  share its phone, read by the admin. */
async function erasable() {
  const base = await records()
  const pid = base + 4000
  const me = await seat('bench-eraser', 'admin')
  const now = Math.floor(NOW_MS / 1000)
  const made = db.prepare('SELECT count(*) AS n FROM note WHERE patient_id = ?1')
  if ((await made.bind(pid).first()).n === 0) {
    const visit = (i, patient) =>
      db
        .prepare(
          `INSERT INTO booking (reference, view_key, starts_at, ends_at, status, name, phone,
             is_child, reason, note, lang, source, created_at, doctor_id, patient_id)
           VALUES (?1, ?2, ?3, ?3 + 900, 'booked', 'Sample Person4001', '+98913${String(4001).padStart(7, '0')}', 0,
             'strabismus', '', 'fa', 'web', ?4, 1, ?5)`,
        )
        .bind(
          String(52_000_000 + i),
          `bench-erase-${String(i).padStart(11, '0')}`,
          // Half a day off the visits of the routes above.
          now + (i - 30) * 86_400 + 43_200,
          now,
          patient,
        )
    await db.batch([
      ...Array.from({ length: 40 }, (_, i) => visit(i, pid)),
      ...Array.from({ length: 20 }, (_, i) => visit(100 + i, null)),
      ...Array.from({ length: 50 }, () =>
        db
          .prepare(
            `INSERT INTO note (patient_id, kind, heading, text, author, created_at)
             VALUES (?1, 'general', '', 'Sample note', ?2, ?3)`,
          )
          .bind(pid, me.id, now),
      ),
      ...Array.from({ length: 100 }, () =>
        db
          .prepare(
            `INSERT INTO patient_message (patient_id, author, text, created_at, staff_read_at)
             VALUES (?1, ?2, 'Sample line', ?3, ?3)`,
          )
          .bind(pid, me.id, now),
      ),
    ])
  }
  return { ...me, pid }
}

/** A staff form post of the signed-in session. */
const staffForm = (path, fields, state) =>
  request(
    'POST',
    path,
    { csrf: 'bench-csrf', ...fields },
    { cookie: state.cookie, origin: 'http://localhost' },
  )
const staffGet = (path, state) => request('GET', path, undefined, { cookie: state.cookie })
/** Each look-up and search is counted against the login's limit, which the runs would reach. */
const noAttempts = () => db.prepare('DELETE FROM attempt').run()

/** The pages of cr-11: each at most 10 ms of CPU at p95. */
const newRoutes = [
  {
    name: 'GET /staff/day/{date}/ (staff, 60, 30 unlinked)',
    setup: () => staffOnBusyDay('bench-desk2', 'assistant'),
    make: (s) => staffGet(`/staff/day/${s.day}/`, s),
  },
  {
    name: 'GET /staff/closures/ (staff, month, 60 visits)',
    setup: () => staffOnBusyDay('bench-desk2', 'assistant'),
    make: (s) => staffGet('/staff/closures/', s),
  },
  {
    name: 'GET /staff/ (staff, home of a doctor)',
    setup: () => staffOnBusyDay('bench-doctor', 'doctor'),
    make: (s) => staffGet('/staff/', s),
  },
  {
    name: 'GET /portal/ (patient, home of cards)',
    setup: patientHome,
    make: (s) => staffGet('/portal/', s),
  },
  {
    name: 'GET /portal/profile/ (patient)',
    setup: patientHome,
    make: (s) => staffGet('/portal/profile/', s),
  },
  {
    name: 'GET /staff/profile/ (staff, own)',
    setup: () => seat('bench-eraser', 'admin'),
    make: (s) => staffGet('/staff/profile/', s),
  },
  {
    name: 'GET /staff/admin/act/{lid}/ (staff, a profile)',
    setup: async () => {
      await records()
      const other = await db.prepare("SELECT id FROM login WHERE sign_in = '5000001'").first()
      return { ...(await seat('bench-eraser', 'admin')), lid: other.id }
    },
    make: (s) => staffGet(`/staff/admin/act/${String(s.lid)}/`, s),
  },
  {
    name: 'GET erase page (staff, a long record)',
    setup: erasable,
    make: (s) => staffGet(`/staff/admin/patients/${String(s.pid)}/erase/`, s),
  },
  {
    name: 'GET /staff/messages/ (staff, 3000 threads, 5000)',
    setup: async () => {
      await records()
      return conversations()
    },
    make: (s) => staffGet('/staff/messages/', s),
  },
  ...[
    ['patients', { place: 'find', q: 'sample person' }],
    ['logins', { q: 'sample person' }],
    ['users', { q: 'sample person', role: '' }],
  ].map(([kind, fields]) => ({
    name: `POST suggest/${kind}/ (staff, 5000 records)`,
    setup: async () => {
      await records()
      return seat('bench-eraser', 'admin')
    },
    before: noAttempts,
    make: (s) => staffForm(`/staff/suggest/${kind}/`, fields, s),
    maxBytes: 3072,
    maxWall: 150,
  })),
  {
    name: 'POST /staff/find/ (staff, plain search, 5000)',
    setup: async () => {
      await records()
      return seat('bench-eraser', 'admin')
    },
    before: noAttempts,
    make: (s) => staffForm('/staff/find/', { q: 'sample person' }, s),
  },
].map((r) => ({ ...r, limit: 10 }))

const routes = [
  { name: 'GET / (root: the language chosen)', make: () => request('GET', '/') },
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
  ...newRoutes,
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
  const walls = []
  const reads = []
  let bytes = 0
  for (let i = 0; i < WARM + RUNS; i++) {
    if (route.before) await route.before()
    const req = route.make(state)
    proxyMs = 0
    rowsRead = 0
    const began = performance.now()
    const before = process.cpuUsage()
    const res = await worker.fetch(req, env)
    const body = await res.arrayBuffer()
    const used = cpuMs(process.cpuUsage(before))
    const wall = performance.now() - began
    if (res.status !== (route.expect ?? 200)) {
      throw new Error(`bench: ${route.name} answered ${String(res.status)}`)
    }
    if (i >= WARM) {
      totals.push(used)
      proxies.push(proxyMs)
      times.push(Math.max(0, used - proxyMs))
      walls.push(wall)
      reads.push(rowsRead)
    }
    // As Cloudflare compresses an answer on the way out (standards 13h: Brotli 4).
    if (route.limit !== undefined && i === WARM) {
      bytes = brotliCompressSync(body, {
        params: { [constants.BROTLI_PARAM_QUALITY]: 4 },
      }).length
    }
  }
  for (const list of [times, totals, proxies, walls, reads]) list.sort((a, b) => a - b)
  results.push({
    route: route.name,
    median: at(times, 0.5),
    p95: at(times, 0.95),
    total: at(totals, 0.95),
    proxy: at(proxies, 0.5),
    wall: at(walls, 0.95),
    rows: at(reads, 0.5),
    bytes,
    limit: route.limit,
    maxWall: route.maxWall,
    maxBytes: route.maxBytes,
    // This machine's load average over the last minute, as the route's runs ended.
    load: loadavg()[0],
  })
}

await proxy.dispose()
rmSync(dir, { recursive: true, force: true })

const pad = (s, n) => String(s).padEnd(n)
process.stdout.write(
  `Worker CPU per request, ms (${String(RUNS)} runs after ${String(WARM)} warm-up; Node ${process.version})\n`,
)
process.stdout.write(
  `${pad('route', 52)}${pad('median', 9)}${pad('p95', 9)}${pad('p95 total', 11)}${pad('D1 proxy', 10)}load\n`,
)
for (const r of results) {
  const limit = r.limit ?? TARGET_MS
  const over = r.p95 > limit ? `  OVER ${String(limit)} ms by ${(r.p95 - limit).toFixed(2)}` : ''
  process.stdout.write(
    `${pad(r.route, 52)}${pad(r.median.toFixed(2), 9)}${pad(r.p95.toFixed(2), 9)}` +
      `${pad(r.total.toFixed(2), 11)}${pad(r.proxy.toFixed(2), 10)}${pad(r.load.toFixed(1), 6)}${over}\n`,
  )
}
process.stdout.write(
  'median and p95: the Worker (total less the local D1 proxy); p95 total: everything measured; ' +
    'D1 proxy: median CPU of the local proxy per request; load: the load average as the route ended.\n',
)
const added = results.filter((r) => r.limit !== undefined)
if (added.length > 0) {
  process.stdout.write(
    `\n${pad('cr-11 route', 52)}${pad('rows read', 11)}${pad('Brotli B', 10)}wall p95 ms\n`,
  )
  for (const r of added) {
    const over = [
      ...(r.maxBytes !== undefined && r.bytes > r.maxBytes ? ['OVER its bytes'] : []),
      ...(r.maxWall !== undefined && r.wall > r.maxWall ? ['OVER its wall time'] : []),
    ].join(', ')
    process.stdout.write(
      `${pad(r.route, 52)}${pad(r.rows, 11)}${pad(r.bytes, 10)}${pad(r.wall.toFixed(1), 8)}${over}\n`,
    )
  }
  const slow = added.filter((r) => r.p95 > r.limit)
  process.stdout.write(
    slow.length === 0
      ? 'Every cr-11 route run is under its limit at p95.\n'
      : `cr-11 routes over their limit at p95: ${slow.map((r) => r.route).join('; ')}\n`,
  )
}
// (cr-8-T17b, change request bench-worker-portal) A route named "password hash" pays one PBKDF2
// on purpose: it is printed above and judged against the Workers Paid note (guide section 11), not
// the 5 ms page target.
const over = results.filter(
  (r) =>
    r.p95 > TARGET_MS &&
    r.limit === undefined &&
    !r.route.includes('(staff') &&
    !r.route.includes('password hash'),
)
process.stdout.write(
  over.length === 0
    ? `Every public route is under ${String(TARGET_MS)} ms at p95.\n`
    : `Public routes over ${String(TARGET_MS)} ms at p95: ${over.map((r) => r.route).join('; ')}\n`,
)
