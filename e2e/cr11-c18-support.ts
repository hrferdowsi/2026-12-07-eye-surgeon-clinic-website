// cr-11-T179: a server of one test's own (or one worker's), with the portal's seeded logins, on a
// free port and a database of its own. It needs `out/`, which the run's webServer has built.
// `ceiling` starts it from a copy of the Worker and of `out/` whose day's ceiling of web bookings
// (config/site.yaml, booking.daily_booking_ceiling) is that number: the ceiling is one for a whole
// site, and part of what the Worker is built from, so no other spec sees it. `restart` gives the
// same database a later day.
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
  mkdirSync,
} from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, request as playwrightRequest, type APIRequestContext } from '@playwright/test'
import { must } from './cr2-support.js'
import { clientAddress } from './cr8-support.js'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const WRANGLER = join(ROOT, 'node_modules', '.bin', 'wrangler')

export const TODAY = '2026-12-12T08:00:00+03:30'
export const TOMORROW = '2026-12-13T08:00:00+03:30'

export interface Own {
  base: string
  password: string
  sql: (query: string) => Record<string, unknown>[]
  /** Stops the server and starts it again on the same database with this clock. */
  restart: (now: string) => Promise<void>
  stop: () => Promise<void>
}

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address !== null ? address.port : 0
      server.close(() => {
        resolve(port)
      })
    })
  })

/** A copy of what `wrangler dev` reads, with the ceiling changed in the built configuration. */
function copyWithCeiling(scratch: string, ceiling: number): string {
  const dir = join(scratch, 'site')
  mkdirSync(join(dir, 'backend', 'worker'), { recursive: true })
  for (const part of ['wrangler.toml', 'package.json', 'tsconfig.base.json', 'out'])
    cpSync(join(ROOT, part), join(dir, part), { recursive: true })
  for (const part of ['src', 'migrations', 'tsconfig.json'])
    cpSync(join(ROOT, 'backend', 'worker', part), join(dir, 'backend', 'worker', part), {
      recursive: true,
    })
  for (const part of ['node_modules', 'shared', 'web'])
    symlinkSync(join(ROOT, part), join(dir, part))
  const file = join(dir, 'out', 'site.config.json')
  const config = JSON.parse(readFileSync(file, 'utf8')) as {
    booking: { daily_booking_ceiling: { value: number } }
  }
  config.booking.daily_booking_ceiling.value = ceiling
  writeFileSync(file, JSON.stringify(config))
  return dir
}

export async function startOwn(options: { ceiling?: number } = {}): Promise<Own> {
  const scratch = mkdtempSync(join(tmpdir(), 'clinic-e2e-c18-'))
  const persist = join(scratch, 'd1')
  const password = randomBytes(18).toString('base64url')
  const key = randomBytes(32).toString('base64')
  const env = {
    ...process.env,
    WRANGLER_SEND_METRICS: 'false',
    SEED_PASSWORD: password,
    STAFF_PASSWORD_KEY: key,
  }
  const cwd = options.ceiling === undefined ? ROOT : copyWithCeiling(scratch, options.ceiling)
  execFileSync(WRANGLER, ['d1', 'migrations', 'apply', 'DB', '--local', '--persist-to', persist], {
    cwd: ROOT,
    env,
    stdio: 'pipe',
  })
  execFileSync('node', ['backend/worker/scripts/seed-portal.mjs', '--persist-to', persist], {
    cwd: ROOT,
    env,
    stdio: 'pipe',
  })

  let child: ChildProcess | undefined
  const port = await freePort()
  const base = `http://127.0.0.1:${String(port)}`

  const halt = async () => {
    const running = child
    if (running?.pid === undefined || running.exitCode !== null) return
    const gone = new Promise((resolve) => running.once('exit', resolve))
    // The group: `wrangler dev` has children (workerd).
    process.kill(-running.pid, 'SIGTERM')
    await gone
  }
  const run = async (now: string) => {
    const inspector = await freePort()
    child = spawn(
      WRANGLER,
      [
        ...['dev', '--local', '--ip', '127.0.0.1', '--port', String(port)],
        ...['--inspector-port', String(inspector), '--persist-to', persist],
        ...['--var', 'ENVIRONMENT:development', '--var', `FAKE_NOW:${now}`],
        ...['--var', `STAFF_PASSWORD_KEY:${key}`, '--var', 'LOG_LEVEL:warn'],
        ...['--var', 'DEV_CLIENT_HEADER:x-forwarded-for'],
        ...['--var', 'DEV_COUNTRY_HEADER:x-test-country'],
      ],
      { cwd, env, stdio: 'ignore', detached: true },
    )
    await expect
      .poll(
        () =>
          fetch(`${base}/healthz`)
            .then((r) => r.status)
            .catch(() => 0),
        { timeout: 180_000 },
      )
      .toBe(200)
  }

  const sql = (query: string) => {
    const out = execFileSync(
      'curl',
      [
        ...['--silent', '--show-error', '--fail-with-body', '--max-time', '30'],
        ...['--retry', '5', '--retry-all-errors', '--retry-delay', '1'],
        ...['--header', 'content-type: application/json'],
        ...['--data-raw', JSON.stringify({ sql: query })],
        `${base}/cdn-cgi/explorer/api/d1/database/00000000-0000-0000-0000-000000000000/raw`,
      ],
      { encoding: 'utf8', stdio: 'pipe' },
    )
    const answer = JSON.parse(out) as {
      result: { results: { columns: string[]; rows: unknown[][] } }[]
    }
    const { columns, rows } = must(answer.result.at(-1), 'a result').results
    return rows.map((row) => Object.fromEntries(columns.map((c, i) => [c, row[i]])))
  }

  const stop = async () => {
    await halt()
    rmSync(scratch, { recursive: true, force: true })
  }
  try {
    await run(TODAY)
  } catch (error) {
    await stop()
    throw error
  }
  return {
    base,
    password,
    sql,
    stop,
    restart: async (now) => {
      await halt()
      await run(now)
    },
  }
}

/** A client without a browser: its own cookies and address. */
export const guest = (site: Own): Promise<APIRequestContext> =>
  playwrightRequest.newContext({
    baseURL: site.base,
    extraHTTPHeaders: { Origin: site.base, 'X-Forwarded-For': clientAddress() },
  })

export const STAFF = { admin: 'admin@example.com', assistant: 'assistant@example.com' }

export async function staff(site: Own, user: string): Promise<APIRequestContext> {
  const http = await guest(site)
  const answer = await http.post('/sign-in/', {
    form: { user, pass: site.password },
    maxRedirects: 0,
  })
  expect(answer.status(), `sign-in of ${user}`).toBe(303)
  return http
}
