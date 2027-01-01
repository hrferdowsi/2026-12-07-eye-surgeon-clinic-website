// cr-8-T13: `npm run seed:worker -w backend` (standards 13g "Test data"). The script is run as npm
// runs it (after the Worker is compiled to worker/dist), with --persist-to a scratch local D1; the
// Worker on that database signs every scenario login in with SEED_PASSWORD and lands each on its
// page. Refused without SEED_PASSWORD and with ENVIRONMENT=production; prints no password or hash;
// running it twice gives the same rows.
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { addDays, seconds } from '@clinic/backend/pure'
import { instantOf, tehranDate, toInstant } from '@clinic/shared/core'
import { portalScenario } from '@clinic/shared/fixtures'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { figuresOf } from '../src/reports/figures.js'
import { localD1, wranglerD1Local, type LocalD1 } from './helpers/d1.js'
import { encode, rows } from './helpers/forms.js'
import { FORM, SAME, STAFF_KEY } from './helpers/staff.js'
import { testWorker, type TestWorker } from './helpers/worker.js'

const backend = fileURLToPath(new URL('../../', import.meta.url))
const SCRIPT = join(backend, 'worker', 'scripts', 'seed-portal.mjs')
/** A test value only, for this file's scratch database. */
const SEED_PASSWORD = 'seed sample password 12'
// The script imports the compiled Worker, which a clean checkout does not have yet.
const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc')
execFileSync(
  process.execPath,
  [
    tsc,
    '-p',
    'worker/tsconfig.json',
    '--noEmit',
    'false',
    '--outDir',
    'worker/dist',
    '--rootDir',
    'worker/src',
  ],
  { cwd: backend },
)
const { CR11 } = (await import(pathToFileURL(SCRIPT).href)) as {
  CR11: {
    login: { number: string }
    doctor: { id: number }
    records: Record<'empty' | 'medical' | 'asked' | 'declined' | 'wrong', { id: number }>
  }
}

interface Ran {
  status: number | null
  out: string
  err: string
}

function seed(args: string[], env: Record<string, string | undefined>): Ran {
  const ran = spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: backend,
    encoding: 'utf8',
    env: { ...process.env, ENVIRONMENT: '', SEED_PASSWORD: '', STAFF_PASSWORD_KEY: '', ...env },
  })
  return { status: ran.status, out: ran.stdout, err: ran.stderr }
}

describe('cr-8-T13: seed:worker', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'clinic-seed-test-'))
  const dbDir = join(scratch, 'd1')
  let d1: LocalD1 | undefined
  let first: Ran | undefined

  beforeAll(() => {
    expect(wranglerD1Local(['migrations', 'apply', 'DB'], dbDir).status).toBe(0)
    first = seed(['--persist-to', dbDir], { SEED_PASSWORD, STAFF_PASSWORD_KEY: STAFF_KEY })
  }, 180_000)

  afterAll(async () => {
    await d1?.dispose()
    rmSync(scratch, { recursive: true, force: true })
  })

  async function worker(): Promise<TestWorker> {
    d1 ??= await localD1({ migrate: false, dir: join(dbDir, 'v3') })
    return testWorker(d1, { keepDb: true, env: { STAFF_PASSWORD_KEY: STAFF_KEY } })
  }

  it('refuses without SEED_PASSWORD, with ENVIRONMENT=production and without a key; prints nothing else', () => {
    const cases: Record<string, string>[] = [
      { STAFF_PASSWORD_KEY: STAFF_KEY },
      { SEED_PASSWORD, STAFF_PASSWORD_KEY: STAFF_KEY, ENVIRONMENT: 'production' },
      { SEED_PASSWORD },
    ]
    for (const env of cases) {
      const ran = seed([], env)
      expect(ran.status, JSON.stringify(Object.keys(env))).toBe(1)
      expect(ran.out).toBe('')
      expect(ran.err).toMatch(/^seed:worker: refused/)
    }
    expect(seed(['--persist-to'], { SEED_PASSWORD, STAFF_PASSWORD_KEY: STAFF_KEY }).err).toMatch(
      /usage/,
    )
  })

  it('after the seed, each scenario login signs in with SEED_PASSWORD and its landing page answers 200; nothing printed holds the password or a hash', async () => {
    expect(first?.status, first?.err).toBe(0)
    expect((first?.out ?? '') + (first?.err ?? '')).not.toContain(SEED_PASSWORD)
    expect((first?.out ?? '') + (first?.err ?? '')).not.toMatch(/pbkdf2-sha256|hmac-sha256/)
    const t = await worker()
    for (const l of portalScenario.logins) {
      const user = l.number ?? l.email ?? ''
      const res = await t.app.inject({
        method: 'POST',
        // Persian: the cr-7 day list has no /en/ form yet (cr-8-T14).
        url: '/sign-in/',
        headers: { 'content-type': FORM, ...SAME },
        payload: encode({ user, pass: SEED_PASSWORD }),
      })
      expect(res.statusCode, l.key).toBe(303)
      const cookie = /^session=([^;]+)/.exec(String(res.headers['set-cookie']))?.[1] ?? ''
      const headers = { ...SAME, cookie: `session=${cookie}` }
      // Follow the redirects to the role's landing page (/staff/ sends the admin on).
      let location = res.headers.location ?? ''
      let page = await t.app.inject({ url: location, headers })
      while (page.statusCode === 303 && page.headers.location !== undefined) {
        location = page.headers.location
        page = await t.app.inject({ url: location, headers })
      }
      expect(page.statusCode, `${l.key} ${location}`).toBe(200)
      const landing =
        l.status === 'must_change'
          ? '/password/'
          : l.role === 'patient'
            ? '/portal/'
            : l.role === 'admin'
              ? '/staff/admin/'
              : '/staff/'
      expect(location.startsWith(landing) || location === landing, `${l.key} ${location}`).toBe(
        true,
      )
    }
  }, 120_000)

  it('no seeded visit counts towards today’s ceiling of web bookings (R26a)', async () => {
    const t = await worker()
    expect(
      await rows(
        t.db,
        `SELECT count(*) AS n FROM booking WHERE source = 'web'
           AND date(created_at, 'unixepoch', '+210 minutes') >= date('now', '+210 minutes')`,
      ),
    ).toEqual([{ n: 0 }])
  })

  it('running it twice gives the same rows', async () => {
    const t = await worker()
    const tables = [
      'login',
      'doctor',
      'doctor_hours',
      'patient',
      'issued_number',
      'login_patient',
      'booking',
      'note',
      'admin_request',
      'closure',
      'opening',
    ]
    const dump = async () => {
      const out: Record<string, unknown> = {}
      for (const table of tables)
        out[table] = await rows(t.db, `SELECT * FROM ${table} ORDER BY rowid`)
      return JSON.stringify(out)
    }
    // Sign-ins above changed last_sign_in_at and sessions only; the dump is taken after them.
    const before = await dump()
    const again = seed(['--persist-to', dbDir], { SEED_PASSWORD, STAFF_PASSWORD_KEY: STAFF_KEY })
    expect(again.status, again.err).toBe(0)
    expect(await dump()).toBe(before)
    expect(await rows(t.db, 'SELECT count(*) AS n FROM login')).toEqual([
      { n: portalScenario.logins.length + 1 },
    ])
    // (cr-11-T15) The seed writes each number with its code and each name split.
    expect(
      await rows(
        t.db,
        `SELECT (SELECT count(*) FROM patient WHERE mobile IS NOT NULL AND mobile_cc IS NULL) AS p,
           (SELECT count(*) FROM booking WHERE phone_cc IS NULL OR first_name = '') AS b,
           (SELECT count(*) FROM login WHERE role <> 'patient' AND first_en = '') AS l`,
      ),
    ).toEqual([{ p: 0, b: 0, l: 0 }])
    // cr-8-T17: the other doctors' hours; cr-8-T18: every arrived visit has its arrival time.
    expect(
      await rows(t.db, 'SELECT doctor_id, count(*) AS n FROM doctor_hours GROUP BY doctor_id'),
    ).toEqual([
      { doctor_id: 2, n: 2 },
      { doctor_id: 3, n: 2 },
    ])
    // (cr-11-T53) The optometrist's two days differ in length.
    expect(
      await rows(
        t.db,
        'SELECT weekday, opens, closes FROM doctor_hours WHERE doctor_id = 3 ORDER BY id',
      ),
    ).toEqual([
      { weekday: 'sun', opens: '10:00', closes: '12:00' },
      { weekday: 'tue', opens: '10:00', closes: '13:00' },
    ])
    expect(
      await rows(
        t.db,
        "SELECT count(*) AS n FROM booking WHERE visit_state IN ('arrived', 'in_exam', 'seen') AND arrived_at IS NULL",
      ),
    ).toEqual([{ n: 0 }])
    expect(
      await rows(t.db, "SELECT count(*) AS n FROM booking WHERE referral_name = 'Dr Test'"),
    ).toEqual([
      {
        n: portalScenario.bookings.filter((b) => b.patient === null && b.status === 'booked')
          .length,
      },
    ])
    // Bug cr-8-sit8-pen-01: the seeded change request holds a difference from the record as it
    // is, so the office can approve it (BA-75).
    const change = await rows<{ proposed: string; landline: string | null }>(
      t.db,
      `SELECT r.proposed, p.landline FROM admin_request r JOIN patient p ON p.id = r.patient_id
       WHERE r.kind = 'detail_change' AND r.status = 'open'`,
    )
    expect(change).toHaveLength(1)
    const proposed = JSON.parse(change[0]?.proposed ?? '[]') as { old: string; new: string }[]
    expect(proposed).toEqual([{ field: 'landline', old: '', new: '+982100000012' }])
    expect(change[0]?.landline ?? '').toBe(proposed[0]?.old)
  }, 120_000)

  it('cr-11-T53: the seed holds the states the testers need', async () => {
    const t = await worker()
    const { records, doctor, login } = CR11
    const all = async <T>(sql: string) => rows<T>(t.db, sql)
    expect(
      await all(`SELECT login_id, active FROM doctor WHERE id = ${String(doctor.id)}`),
    ).toEqual([{ login_id: null, active: 1 }])
    // A record to erase of each kind: nothing medical, medical, asked for, declined with a reason.
    expect(
      await all(
        `SELECT patient_id, status, reply <> '' AS replied FROM admin_request WHERE erase = 1 ORDER BY id`,
      ),
    ).toEqual([
      { patient_id: records.asked.id, status: 'open', replied: 0 },
      { patient_id: records.declined.id, status: 'declined', replied: 1 },
    ])
    for (const [record, medical] of [
      [records.empty, 0],
      [records.medical, 1],
    ] as const) {
      expect(
        await all(
          `SELECT EXISTS (SELECT 1 FROM note WHERE patient_id = ${String(record.id)}) AS n`,
        ),
      ).toEqual([{ n: medical }])
    }
    expect(
      await all(
        `SELECT coalesce(visit_state, status) AS state FROM booking
         WHERE patient_id = ${String(records.wrong.id)} ORDER BY state`,
      ),
    ).toEqual(
      ['arrived', 'booked', 'cancelled', 'in_exam', 'no_show', 'seen'].map((state) => ({ state })),
    )
    const run = await all<{ starts_at: number; created_at: number; marked: number }>(
      `SELECT starts_at, created_at, (SELECT count(*) FROM booking b WHERE b.closure_id = c.id) AS marked
       FROM closure c ORDER BY starts_at`,
    )
    expect(run.map((c) => c.marked)).toEqual([1, 0, 1, 0, 0])
    expect(run.map((c) => c.starts_at - (run[0]?.starts_at ?? 0))).toEqual(
      [0, 1, 2, 3, 4].map((d) => d * 86_400),
    )
    expect(new Set(run.map((c) => c.created_at)).size).toBe(1)
    expect(await all('SELECT doctor_id, opens FROM opening')).toEqual([
      { doctor_id: 1, opens: '10:00' },
    ])
    const res = await t.app.inject({
      method: 'POST',
      url: '/sign-in/',
      headers: { 'content-type': FORM, ...SAME },
      payload: encode({ user: login.number, pass: SEED_PASSWORD }),
    })
    expect(res.statusCode).toBe(303)
    expect(res.headers.location).toBe('/portal/')
  }, 120_000)

  it('cr-8-T39 part 2 (BA-77, BA-88): on the seed, the figures of the period of its bookings equal the seeded rows', async () => {
    const t = await worker()
    const bookings = await rows<{
      starts_at: number
      status: string
      visit_state: string | null
      doctor_id: number | null
      arrived_at: number | null
      in_exam_at: number | null
    }>(
      t.db,
      'SELECT starts_at, status, visit_state, doctor_id, arrived_at, in_exam_at FROM booking',
    )
    expect(bookings.length).toBeGreaterThan(0)
    const dayOf = (s: number) => tehranDate(toInstant(new Date(s * 1000)))
    const starts = bookings.map((b) => b.starts_at).sort((a, b) => a - b)
    const period = {
      from: dayOf(starts[0] ?? 0),
      to: dayOf(starts.at(-1) ?? 0),
      doctor: null,
    }
    const f = await figuresOf(t.db, period)
    const byDoctor = new Map<number, number[]>()
    for (const b of bookings) {
      const d = b.doctor_id ?? 1
      const row = byDoctor.get(d) ?? [0, 0, 0, 0]
      if (b.status === 'booked') row[0] = (row[0] ?? 0) + 1
      if (b.status === 'booked' && b.visit_state === 'seen') row[1] = (row[1] ?? 0) + 1
      if (b.status === 'booked' && b.visit_state === 'no_show') row[2] = (row[2] ?? 0) + 1
      if (b.status === 'cancelled') row[3] = (row[3] ?? 0) + 1
      byDoctor.set(d, row)
    }
    expect(f.byStatus.map((s) => [s.doctor_id, s.booked, s.seen, s.no_show, s.cancelled])).toEqual(
      [...byDoctor.entries()].sort((a, b) => a[0] - b[0]).map(([d, r]) => [d, ...r]),
    )
    const from = seconds(instantOf(period.from))
    const to = seconds(instantOf(addDays(period.to, 1)))
    const patients = await rows<{ n: number }>(
      t.db,
      `SELECT count(*) AS n FROM patient WHERE created_at >= ${String(from)}
         AND created_at < ${String(to)} AND merged_into IS NULL AND deleted_at IS NULL`,
    )
    expect(f.newPatients).toBe(patients[0]?.n)
    const waits = bookings
      .filter((b) => b.arrived_at !== null && b.in_exam_at !== null && b.in_exam_at >= b.arrived_at)
      .map((b) => ((b.in_exam_at ?? 0) - (b.arrived_at ?? 0)) / 60)
    expect(f.minutesArrivedToExam).toBe(
      waits.length === 0
        ? null
        : Math.round((waits.reduce((a, b) => a + b, 0) / waits.length) * 10) / 10,
    )
    // The seed holds no payments, adjustments, follow-ups or answers.
    for (const table of ['payment', 'fee_adjustment', 'follow_up', 'satisfaction']) {
      expect(await rows(t.db, `SELECT id FROM ${table}`), table).toEqual([])
    }
    expect([f.paymentsByDay, f.free, f.adjusted, f.followUpsDue]).toEqual([[], 0, 0, 0])
    // (Bug cr-8-sit10-mobile-2) Its pathway events count as any other.
    const booked = await rows<{ n: number }>(
      t.db,
      `SELECT count(DISTINCT patient_id) AS n FROM pathway_event WHERE stage = 'surgery_booked'
         AND at >= ${String(from)} AND at < ${String(to)}`,
    )
    expect(f.reachedBooked).toBe(booked[0]?.n)
  }, 120_000)

  it('cr-8-sit10-mobile-2 (DS-85, cr-8-T13): every seeded stage has its pathway history entry, so the head and the section agree', async () => {
    const t = await worker()
    const mismatched = await rows(
      t.db,
      `SELECT p.id, p.pathway_stage, (SELECT e.stage FROM pathway_event e WHERE e.patient_id = p.id
         ORDER BY e.at DESC, e.id DESC LIMIT 1) AS latest
       FROM patient p WHERE p.pathway_stage <> coalesce((SELECT e.stage FROM pathway_event e
         WHERE e.patient_id = p.id ORDER BY e.at DESC, e.id DESC LIMIT 1), 'none')`,
    )
    expect(mismatched).toEqual([])
    const staged = portalScenario.patients.filter((p) => p.stage !== 'none').length
    expect(staged).toBeGreaterThan(0)
    expect(await rows(t.db, 'SELECT count(*) AS n FROM pathway_event')).toEqual([{ n: staged }])
    // A booked operation has its date and place, an operation its date (R93, BA-84).
    expect(
      await rows(
        t.db,
        `SELECT stage FROM pathway_event WHERE (stage = 'surgery_booked' AND (surgery_date IS NULL
           OR place_key IS NULL)) OR (stage = 'operated' AND surgery_date IS NULL)`,
      ),
    ).toEqual([])
  }, 120_000)
})
