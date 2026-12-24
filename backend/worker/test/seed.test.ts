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
import { fileURLToPath } from 'node:url'
import { portalScenario } from '@clinic/shared/fixtures'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { localD1, wranglerD1Local, type LocalD1 } from './helpers/d1.js'
import { encode, rows } from './helpers/forms.js'
import { FORM, SAME, STAFF_KEY } from './helpers/staff.js'
import { testWorker, type TestWorker } from './helpers/worker.js'

const backend = fileURLToPath(new URL('../../', import.meta.url))
const SCRIPT = join(backend, 'worker', 'scripts', 'seed-portal.mjs')
/** A test value only, for this file's scratch database. */
const SEED_PASSWORD = 'seed sample password 12'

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
      // Follow the redirects to the role's landing page (/staff/ sends on to admin or day).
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
              : '/staff/day/'
      expect(location.startsWith(landing) || location === landing, `${l.key} ${location}`).toBe(
        true,
      )
    }
  }, 120_000)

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
      { n: portalScenario.logins.length },
    ])
    // cr-8-T17: the other doctors' hours; cr-8-T18: every arrived visit has its arrival time.
    expect(
      await rows(t.db, 'SELECT doctor_id, count(*) AS n FROM doctor_hours GROUP BY doctor_id'),
    ).toEqual([
      { doctor_id: 2, n: 2 },
      { doctor_id: 3, n: 2 },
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
})
