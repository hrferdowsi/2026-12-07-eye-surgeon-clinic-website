// cr-11-T140: a server of this spec's own for the list of online services. The list is one for the
// whole site, so a test that turns a service off must not share a server with any other spec. The
// server runs on the real clock: the public pages remember the list for 30 seconds of the server's
// clock, and FAKE_NOW, which the other servers use, never moves. It holds the portal's seeded test
// logins (seed:worker). Ports as cr7-support.ts: E2E_PORT+7+2n and +8+2n, n the parallel index.
import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  expect,
  request as playwrightRequest,
  test as base,
  type APIRequestContext,
} from '@playwright/test'
import { must } from './cr2-support.js'
import { clientAddress, csrfIn } from './cr8-support.js'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const WRANGLER = join(ROOT, 'node_modules', '.bin', 'wrangler')

export interface Site {
  base: string
  password: string
  sql: (query: string) => Record<string, unknown>[]
}

function explorer(url: string, query: string): Record<string, unknown>[] {
  for (let attempt = 0; ; attempt += 1) {
    try {
      const out = execFileSync(
        'curl',
        [
          ...['--silent', '--show-error', '--fail-with-body', '--max-time', '30'],
          ...['--header', 'content-type: application/json'],
          ...['--data-raw', JSON.stringify({ sql: query })],
          `${url}/cdn-cgi/explorer/api/d1/database/00000000-0000-0000-0000-000000000000/raw`,
        ],
        { encoding: 'utf8', stdio: 'pipe' },
      )
      const answer = JSON.parse(out) as {
        result: { results: { columns: string[]; rows: unknown[][] } }[]
      }
      const { columns, rows } = must(answer.result.at(-1), 'a result').results
      return rows.map((row) => Object.fromEntries(columns.map((c, i) => [c, row[i]])))
    } catch (error) {
      const { stdout, stderr } = error as { stdout?: string; stderr?: string }
      const locked = /database is locked|SQLITE_BUSY/.test(`${stdout ?? ''}${stderr ?? ''}`)
      if (!locked || attempt >= 5) throw error
      // Synchronous, as the caller is: the server is writing at this moment.
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200 * (attempt + 1))
    }
  }
}

export const test = base.extend<object, { site: Site }>({
  site: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use, info) => {
      const port = Number(process.env.E2E_PORT ?? '4120') + 7 + 2 * info.parallelIndex
      const url = `http://127.0.0.1:${String(port)}`
      await expect(fetch(url), `port ${String(port)} is free`).rejects.toThrow()
      const scratch = mkdtempSync(join(tmpdir(), 'clinic-e2e-switches-'))
      const persist = join(scratch, 'd1')
      const password = randomBytes(18).toString('base64url')
      const key = randomBytes(32).toString('base64')
      const env = {
        ...process.env,
        WRANGLER_SEND_METRICS: 'false',
        SEED_PASSWORD: password,
        STAFF_PASSWORD_KEY: key,
      }
      execFileSync(
        WRANGLER,
        ['d1', 'migrations', 'apply', 'DB', '--local', '--persist-to', persist],
        {
          cwd: ROOT,
          env,
          stdio: 'pipe',
        },
      )
      execFileSync('node', ['backend/worker/scripts/seed-portal.mjs', '--persist-to', persist], {
        cwd: ROOT,
        env,
        stdio: 'pipe',
      })
      const child = spawn(
        WRANGLER,
        [
          ...['dev', '--local', '--ip', '127.0.0.1', '--port', String(port)],
          ...['--inspector-port', String(port + 1), '--persist-to', persist],
          ...['--var', 'ENVIRONMENT:development', '--var', `STAFF_PASSWORD_KEY:${key}`],
          ...['--var', 'DEV_CLIENT_HEADER:x-forwarded-for', '--var', 'LOG_LEVEL:warn'],
        ],
        { cwd: ROOT, env, stdio: 'ignore', detached: true },
      )
      try {
        await expect
          .poll(
            () =>
              fetch(`${url}/healthz`)
                .then((r) => r.status)
                .catch(() => 0),
            { timeout: 180_000 },
          )
          .toBe(200)
        await use({ base: url, password, sql: (query) => explorer(url, query) })
      } finally {
        if (child.exitCode === null && child.pid !== undefined) {
          const gone = new Promise((resolve) => child.once('exit', resolve))
          // The group: `wrangler dev` has children (workerd).
          process.kill(-child.pid, 'SIGTERM')
          await gone
        }
        rmSync(scratch, { recursive: true, force: true })
      }
    },
    { scope: 'worker', timeout: 300_000 },
  ],
  baseURL: async ({ site }, use) => {
    await use(site.base)
  },
})

export { expect }

/** A client without a browser: its own cookies and address. */
export async function client(site: Site): Promise<APIRequestContext> {
  return playwrightRequest.newContext({
    baseURL: site.base,
    extraHTTPHeaders: { Origin: site.base, 'X-Forwarded-For': clientAddress() },
  })
}

export const SEEDED = {
  admin: 'admin@example.com',
  doctor: 'doctor1@example.com',
  assistant: 'assistant@example.com',
  mother: 'mother@example.com',
}

export async function signedIn(site: Site, user: string): Promise<APIRequestContext> {
  const http = await client(site)
  const answer = await http.post('/sign-in/', {
    form: { user, pass: site.password },
    maxRedirects: 0,
  })
  expect(answer.status(), `sign-in of ${user}`).toBe(303)
  return http
}

export const csrfOf = async (http: APIRequestContext) =>
  csrfIn(await (await http.get('/password/')).text())

/** One save of the list through its own forms: the question, when there is one, is answered. */
export async function save(http: APIRequestContext, form: Record<string, string>): Promise<void> {
  const csrf = await csrfOf(http)
  const answer = await http.post('/en/staff/switches/', {
    form: { csrf, ...form },
    maxRedirects: 0,
  })
  if (answer.status() === 303) return
  expect(answer.status(), 'the question before turning off').toBe(200)
  const html = await answer.text()
  const change = must(/name="change" value="([^"]+)"/.exec(html)?.[1], 'the change asked about')
  const done = await http.post('/en/staff/switches/', {
    form: { csrf, change },
    maxRedirects: 0,
  })
  expect(done.status(), 'the change is saved').toBe(303)
}

export type RowKey = 'booking.public' | 'booking.portal' | 'call.public' | 'abroad.public'

/** Turns rows off (all their languages), or some languages of one row, as the admin. */
export async function turnOff(
  site: Site,
  what: 'everything' | RowKey | { row: RowKey; langs: string[] },
): Promise<void> {
  const boss = await signedIn(site, SEEDED.admin)
  if (what === 'everything') await save(boss, { all: 'off' })
  else if (typeof what === 'string') await save(boss, { row: what, set: 'off' })
  else {
    const change = `${what.row}:${what.langs.map((l) => `${l}=0`).join(',')}`
    await save(boss, { change })
  }
  await boss.dispose()
}

/** Every service on again: no row means on. */
export const allOn = (site: Site) => site.sql('DELETE FROM site_switch')

/** What is off in the database, as `feature.place:lang`. */
export const offNow = (site: Site) =>
  site
    .sql('SELECT feature, place, lang FROM site_switch WHERE is_on = 0')
    .map((r) => `${String(r.feature)}.${String(r.place)}:${String(r.lang)}`)
    .sort()
