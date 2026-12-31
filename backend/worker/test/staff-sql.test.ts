// cr-7-T4 criterion 4 (standards 13f): `npm run staff:sql -w backend -- <user> [--key <file>]`.
// The script is run as npm runs it (after the Worker is compiled to worker/dist), its SQL is
// applied with `wrangler d1 execute DB --local --file`, and the Worker on that database signs the
// user in with the printed password. The SQL holds no password, the output no hash, and the key
// file is git-ignored.
import { execFileSync, spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { normaliseOneTimePassword } from '@clinic/shared/core'
import { localD1, wranglerD1Local, type LocalD1 } from './helpers/d1.js'
import { count, encode, row, run } from './helpers/forms.js'
import { FORM, SAME } from './helpers/staff.js'
import { testWorker, type TestWorker } from './helpers/worker.js'

const backend = fileURLToPath(new URL('../../', import.meta.url))
const SCRIPT = join(backend, 'worker', 'scripts', 'staff-sql.mjs')
// (cr-8-T12) A one-time password: 10 characters of the R51 alphabet, shown in two groups of five.
const PASSWORD_LINE = /^ {2}([a-hjkmnp-z2-9]{5} [a-hjkmnp-z2-9]{5})$/m
// The line the run guide (deploy/CLOUDFLARE.md section 5) tells the user to run, with the
// configuration that holds the live database (bug cr-7-sit1-functional-1 follow-up).
const SQL_LINE =
  /^ {2}npx wrangler d1 execute clinic --remote -c deploy\/d1-remote\.toml --file (\S+)$/m

interface Ran {
  status: number | null
  out: string
  err: string
}

/** The script as npm runs it: from backend/, with the caller's folder in INIT_CWD. */
function staffSql(args: string[], cwd: string): Ran {
  const ran = spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: backend,
    encoding: 'utf8',
    env: { ...process.env, INIT_CWD: cwd },
  })
  return { status: ran.status, out: ran.stdout, err: ran.stderr }
}

function printed(ran: Ran): { password: string; file: string } {
  const password = PASSWORD_LINE.exec(ran.out)?.[1]
  const file = SQL_LINE.exec(ran.out)?.[1]
  if (password === undefined || file === undefined) throw new Error(`unexpected output: ${ran.err}`)
  return { password, file }
}

describe('cr-7-T4: staff:sql', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'clinic-staff-sql-test-'))
  const keyFile = join(scratch, 'staff.key')
  const dbDir = join(scratch, 'd1')
  const made: string[] = []
  let d1: LocalD1 | undefined

  beforeAll(() => {
    // `npm run staff:sql` compiles the Worker first; so does the test.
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
  }, 120_000)

  afterAll(async () => {
    await d1?.dispose()
    for (const file of made) rmSync(dirname(file), { recursive: true, force: true })
    rmSync(scratch, { recursive: true, force: true })
  })

  /** Applies a SQL file the way the run guide says, but to the local database. */
  async function apply(file: string): Promise<TestWorker> {
    const applied = wranglerD1Local(['execute', 'DB', '--file', file, '--yes'], dbDir)
    expect(applied.status, applied.output).toBe(0)
    d1 ??= await localD1({ migrate: false, dir: join(dbDir, 'v3') })
    return testWorker(d1, {
      keepDb: true,
      env: { STAFF_PASSWORD_KEY: readFileSync(keyFile, 'utf8') },
    })
  }

  const signIn = (t: TestWorker, pass: string) =>
    t.app.inject({
      method: 'POST',
      url: '/sign-in/',
      headers: { 'content-type': FORM, ...SAME },
      payload: encode({ user: 'maryam', pass }),
    })

  /** The SQL directories staff:sql has made under the temporary folder. */
  const sqlDirs = () =>
    readdirSync(tmpdir()).filter(
      (name) => name.startsWith('clinic-staff-') && !name.startsWith('clinic-staff-sql-test-'),
    )

  it('cr-8-T12 (cycle 4): without the key file and without --new-key it refuses, writes no key and no SQL, and names --new-key and guide section 5', () => {
    const before = sqlDirs()
    for (const args of [
      ['maryam', '--key', 'staff.key'],
      ['maryam', '--key', join(scratch, 'none', 'staff.key')],
    ]) {
      const ran = staffSql(args, scratch)
      expect(ran.status, args.join(' ')).toBe(1)
      expect(ran.out).toBe('')
      expect(ran.err).toContain('--new-key')
      expect(ran.err).toContain('deploy/CLOUDFLARE.md section 5')
      expect(ran.err).toContain('copy the existing key file')
      expect(ran.err).not.toContain('secret put')
    }
    expect(existsSync(keyFile)).toBe(false)
    expect(existsSync(join(scratch, 'none'))).toBe(false)
    expect(sqlDirs()).toEqual(before)
  })

  it('criterion 4 and cr-8-T12 (cycle 4): with --new-key (before or after the name) the first run makes the key file, prints the secret step, the password once and the d1 line; the SQL lets that password sign in', async () => {
    const ran = staffSql(['--new-key', 'maryam', '--key', 'staff.key'], scratch)
    expect(ran.status, ran.err).toBe(0)
    const { password, file } = printed(ran)
    made.push(file)

    // The key: 32 random bytes, base64, mode 0600, and the one step that stores it, through stdin.
    expect(Buffer.from(readFileSync(keyFile, 'utf8'), 'base64')).toHaveLength(32)
    expect(statSync(keyFile).mode & 0o777).toBe(0o600)
    expect(ran.out).toContain('\n  npx wrangler secret put STAFF_PASSWORD_KEY < staff.key\n')
    // The flag after the user name works the same.
    const after = staffSql(['maryam', '--new-key', '--key', 'after.key'], scratch)
    expect(after.status, after.err).toBe(0)
    expect(after.out).toContain('secret put STAFF_PASSWORD_KEY < after.key')
    made.push(printed(after).file)
    expect(statSync(join(scratch, 'after.key')).mode & 0o777).toBe(0o600)
    // (cr-11-arch-8, R50) The length it asks for is the rule's: 8.
    expect(ran.out).toContain('choose a new password of at least 8 characters:')
    // The password once, the hash never.
    expect(ran.out.split(password)).toHaveLength(2)
    expect(ran.out + ran.err).not.toMatch(/pbkdf2-sha256|hmac-sha256|\$[A-Za-z0-9_-]{22}\$/)
    // The SQL: mode 0600 in its own directory under the temporary folder; a hash, no password.
    expect(dirname(dirname(file))).toBe(tmpdir())
    expect(statSync(file).mode & 0o777).toBe(0o600)
    const sql = readFileSync(file, 'utf8')
    // cr-8 (D34): the PBKDF2 form, for an admin login.
    expect(sql).toMatch(/'pbkdf2-sha256\$100000\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{43}'/)
    expect(sql).toContain("'admin'")
    // cr-8-T12: a one-time password the login must change, valid 7 days from applying.
    expect(sql).toContain('must_change, otp_expires_at')
    expect(sql).toContain('unixepoch() + 604800')
    for (const form of [password, normaliseOneTimePassword(password), password.toUpperCase()]) {
      expect(sql).not.toContain(form)
    }

    const t = await apply(file)
    const res = await signIn(t, password)
    expect(res.statusCode).toBe(303)
    // P7: the first sign-in goes to the password page, and every other page sends it there.
    expect(res.headers.location).toBe('/password/')
    expect(await count(t.db, 'session')).toBe(1)
    expect(await row(t.db, 'SELECT role, must_change FROM login')).toEqual({
      role: 'admin',
      must_change: 1,
    })
    // (cr-11-T15) The one word is a first name, marked to be checked.
    expect(await row(t.db, 'SELECT last_fa, name_check FROM login')).toEqual({
      last_fa: '',
      name_check: 1,
    })
  }, 120_000)

  it('cr-11-sit1-pen-01 (BA-111): a new one-time password for an admin who is acting ends the act with its line', async () => {
    const ran = staffSql(['maryam', '--key', 'staff.key'], scratch)
    expect(ran.status, ran.err).toBe(0)
    const { file } = printed(ran)
    made.push(file)
    const t = await apply(file)
    await run(
      t.db,
      `INSERT INTO login (sign_in, password_hash, created_at, role)
       VALUES ('acted@example.com', '', 1, 'assistant')`,
    )
    await run(
      t.db,
      "UPDATE session SET acting_as = (SELECT id FROM login WHERE sign_in = 'acted@example.com'), acting_since = 1",
    )
    await run(
      t.db,
      `INSERT INTO session (token_hash, account_id, csrf, created_at, last_seen_at, acting_as, acting_since)
       SELECT 'sample-hash', id, 'sample-csrf', 1, 1,
         (SELECT id FROM login WHERE sign_in = 'acted@example.com'), 1
       FROM login WHERE sign_in = 'maryam' AND NOT EXISTS (SELECT 1 FROM session)`,
    )
    const lines = "SELECT count(*) AS n FROM audit WHERE action = 'act_end'"
    const before = (await row<{ n: number }>(t.db, lines))?.n ?? NaN

    const again = staffSql(['maryam', '--key', 'staff.key'], scratch)
    expect(again.status, again.err).toBe(0)
    const second = printed(again).file
    made.push(second)
    await apply(second)
    expect((await row<{ n: number }>(t.db, lines))?.n).toBe(before + 1)
    expect(await count(t.db, 'session')).toBe(0)
    // The tests after this one count the logins of the shared database.
    await run(t.db, "DELETE FROM login WHERE sign_in = 'acted@example.com'")
  }, 120_000)

  it('cr-8-T12 (cycle 4): --new-key with a key file present refuses and never overwrites the key', () => {
    const before = readFileSync(keyFile, 'utf8')
    const dirs = sqlDirs()
    for (const args of [
      ['maryam', '--key', 'staff.key', '--new-key'],
      ['--new-key', 'maryam', '--key', keyFile],
    ]) {
      const ran = staffSql(args, scratch)
      expect(ran.status, args.join(' ')).toBe(1)
      expect(ran.out).toBe('')
      expect(ran.err).toMatch(/^staff:sql: refused: .* already exists and is never overwritten/)
    }
    expect(readFileSync(keyFile, 'utf8')).toBe(before)
    expect(sqlDirs()).toEqual(dirs)
  })

  it('criterion 4: a second run for the same name changes the password, lifts a pause and ends the sessions; the key is reused and its step not printed again', async () => {
    const before = readFileSync(keyFile, 'utf8')
    const again = printed(staffSql(['maryam', '--key', 'staff.key'], scratch)).file
    made.push(again)
    const t0 = await apply(again)
    await run(t0.db, "UPDATE login SET paused_until = unixepoch() + 900 WHERE sign_in = 'maryam'")
    const first = await row(t0.db, 'SELECT password_hash FROM login')

    const ran = staffSql(['maryam', '--key', keyFile], '/')
    expect(ran.status, ran.err).toBe(0)
    expect(ran.out).not.toContain('secret put')
    const { password, file } = printed(ran)
    made.push(file)
    expect(readFileSync(keyFile, 'utf8')).toBe(before)

    const t = await apply(file)
    expect(await count(t.db, 'session')).toBe(0)
    expect(await row(t.db, 'SELECT count(*) AS n, paused_until FROM login')).toEqual({
      n: 1,
      paused_until: null,
    })
    expect(await row(t.db, 'SELECT password_hash FROM login')).not.toEqual(first)
    expect((await signIn(t, password)).statusCode).toBe(303)
  }, 120_000)

  it('the key file is git-ignored where the run guide puts it', () => {
    const ignored = spawnSync('git', ['check-ignore', '-q', 'worker/.staff-key'], { cwd: backend })
    expect(ignored.status).toBe(0)
  })

  it('refuses a missing, doubled or spaced user name, a password argument, a loose or short key', () => {
    for (const args of [
      [],
      ['a', 'b'],
      ['a b'],
      ['u'.repeat(65)],
      ['--key'],
      ['a', '--key'],
      ['--new-key'],
      ['--new-key', 'a', 'b'],
    ]) {
      const ran = staffSql(args, scratch)
      expect(ran.status, args.join(' ')).toBe(1)
      expect(ran.out).toBe('')
      expect(ran.err).toMatch(/^staff:sql: (usage|refused)/)
    }
    const loose = join(scratch, 'loose.key')
    writeFileSync(loose, Buffer.alloc(32, 1).toString('base64'), { mode: 0o644 })
    const looseRun = staffSql(['maryam', '--key', loose], scratch)
    expect(looseRun.status).toBe(1)
    expect(looseRun.err).toContain('chmod 600')
    const short = join(scratch, 'short.key')
    writeFileSync(short, Buffer.alloc(31, 1).toString('base64'), { mode: 0o600 })
    const shortRun = staffSql(['maryam', '--key', short], scratch)
    expect(shortRun.status).toBe(1)
    expect(shortRun.err).toContain('at least 32 bytes')
    expect(shortRun.out).toBe('')
  })
})
