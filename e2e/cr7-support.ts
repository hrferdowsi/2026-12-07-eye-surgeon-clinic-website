// cr-7: a private product server for the specs that write to the diary as staff. Each Playwright
// worker gets its own server and its own empty database, of the same kind as the run's target
// (E2E_TARGET=worker: `wrangler dev --local`; otherwise the Node server), so these specs neither
// use up the shared server's daily booking ceiling nor see other specs' records. The scratch folder
// is removed and the server stopped when the worker ends. Passwords are made here, per account.
//
// Ports: E2E_PORT+7+2n (site) and E2E_PORT+8+2n (Wrangler's inspector), n = the worker's parallel
// index, so seven workers use up to E2E_PORT+20. E2E_PORT+1 to +6 belong to the scratch sites of
// cr4-scratch.ts and the specs beside it (+6 is cr5.spec.ts's): a shared port let one spec's server
// answer for another's and then close under it.
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test as base, expect } from '@playwright/test'
import { must } from './cr2-support.js'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const BIN = (name: string) => join(ROOT, 'node_modules', '.bin', name)
export const WORKER_TARGET = process.env.E2E_TARGET === 'worker'
const FAKE_NOW = '2026-12-12T08:00:00+03:30'

export interface Account {
  user: string
  password: string
}

export interface Clinic {
  base: string
  /** Makes a staff account the way the run guide does (Worker: staff:sql; Node: staff:add). */
  addStaff: (user: string) => Account
  /** Worker only: runs SQL on the local D1 and gives the rows of the last statement. */
  sql: (query: string) => Record<string, unknown>[]
}

async function waitHealthy(url: string, child: ChildProcess) {
  await expect
    .poll(
      async () => {
        if (child.exitCode !== null) throw new Error(`the server exited (${url})`)
        return fetch(url)
          .then((r) => r.status)
          .catch(() => 0)
      },
      { timeout: 120_000 },
    )
    .toBe(200)
}

/** Stops the whole process group: `wrangler dev` has children (workerd). */
async function stopGroup(child: ChildProcess) {
  if (child.exitCode !== null || child.pid === undefined) return
  const gone = new Promise<void>((resolve) =>
    child.once('exit', () => {
      resolve()
    }),
  )
  process.kill(-child.pid, 'SIGTERM')
  await gone
}

function startWorker(scratch: string, port: number, inspector: number) {
  const env = { ...process.env, WRANGLER_SEND_METRICS: 'false' }
  const persist = join(scratch, 'd1')
  const keyFile = join(scratch, 'staff.key')
  const key = randomBytes(32).toString('base64')
  writeFileSync(keyFile, key, { mode: 0o600 })
  const d1 = (args: string[]) =>
    execFileSync(BIN('wrangler'), ['d1', ...args, '--local', '--persist-to', persist], {
      cwd: ROOT,
      env,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  d1(['migrations', 'apply', 'DB'])
  const child = spawn(
    BIN('wrangler'),
    [
      ...['dev', '--local', '--ip', '127.0.0.1', '--port', String(port)],
      ...['--inspector-port', String(inspector), '--persist-to', persist, '--test-scheduled'],
      ...['--var', 'ENVIRONMENT:development', '--var', `FAKE_NOW:${FAKE_NOW}`],
      ...['--var', 'DEV_CLIENT_HEADER:x-forwarded-for', '--var', `STAFF_PASSWORD_KEY:${key}`],
      ...['--var', 'DEV_COUNTRY_HEADER:x-test-country', '--var', 'LOG_LEVEL:warn'],
    ],
    { cwd: ROOT, env, stdio: 'ignore', detached: true },
  )
  const addStaff = (user: string): Account => {
    // The script behind `npm run staff:sql`; playwright.config.ts has compiled what it imports.
    const out = execFileSync(
      'node',
      ['backend/worker/scripts/staff-sql.mjs', user, '--key', keyFile],
      { cwd: ROOT, encoding: 'utf8' },
    )
    // cr-8-T12: the one-time password is on its own indented line, in groups (R51).
    const shown = must(/shown only now.*\n.*\n\s+(\S.*)/.exec(out)?.[1], 'the generated password')
    const password = shown.replace(/\s/g, '')
    const file = must(/--remote .*--file (\S+)/.exec(out)?.[1], 'the SQL file')
    d1(['execute', 'DB', '--file', file])
    rmSync(dirname(file), { recursive: true, force: true })
    // cr-8-T12: staff:sql gives a one-time password that must be changed at the first sign-in
    // (R51). The cr-7 specs test the staff pages, not that change, so the account keeps the
    // password as its own; the forced change is tested by the backend and cr-8-T22.
    d1([
      'execute',
      'DB',
      '--command',
      `UPDATE login SET must_change = 0, otp_expires_at = NULL WHERE sign_in = '${user}'`,
    ])
    return { user, password }
  }
  const sql = (query: string) => {
    const out = d1(['execute', 'DB', '--json', '--command', query])
    const results = JSON.parse(out.slice(out.indexOf('['))) as {
      results: Record<string, unknown>[]
    }[]
    return results.at(-1)?.results ?? []
  }
  return { child, addStaff, sql }
}

function startNode(scratch: string, port: number) {
  const out = join(scratch, 'out')
  execFileSync('node', ['web/dist/build/cli.js'], {
    cwd: ROOT,
    env: { ...process.env, OUT_DIR: out },
    stdio: 'pipe',
  })
  const env = {
    ...process.env,
    NODE_ENV: 'development',
    HOST: '127.0.0.1',
    PORT: String(port),
    OUT_DIR: out,
    DATABASE_PATH: join(scratch, 'clinic.db'),
    BACKUP_DIR: join(scratch, 'backups'),
    TRUSTED_PROXY: '127.0.0.1',
    FAKE_NOW,
    LOG_LEVEL: 'warn',
  }
  const child = spawn('node', ['backend/dist/main.js'], {
    cwd: ROOT,
    env,
    stdio: 'ignore',
    detached: true,
  })
  const addStaff = (user: string): Account => {
    const password = randomBytes(18).toString('base64url')
    execFileSync('node', ['backend/dist/commands/staff.js', 'add', user], {
      cwd: ROOT,
      env,
      input: `${password}\n${password}\n`,
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    return { user, password }
  }
  const sql = (): Record<string, unknown>[] => {
    throw new Error('sql() is for the Worker target')
  }
  return { child, addStaff, sql }
}

export const test = base.extend<object, { clinic: Clinic }>({
  clinic: [
    // Playwright requires the first argument to be an object pattern.
    // eslint-disable-next-line no-empty-pattern
    async ({}, use, info) => {
      const first = Number(process.env.E2E_PORT ?? '4120') + 7 + 2 * info.parallelIndex
      const scratch = mkdtempSync(join(tmpdir(), 'clinic-e2e-cr7-'))
      const url = `http://127.0.0.1:${String(first)}`
      // Something already listening would pass the health check in this server's place.
      await expect(fetch(url), `port ${String(first)} is free`).rejects.toThrow()
      const server = WORKER_TARGET
        ? startWorker(scratch, first, first + 1)
        : startNode(scratch, first)
      try {
        await waitHealthy(`${url}/healthz`, server.child)
        await use({ base: url, addStaff: server.addStaff, sql: server.sql })
      } finally {
        await stopGroup(server.child)
        rmSync(scratch, { recursive: true, force: true })
      }
    },
    { scope: 'worker', timeout: 300_000 },
  ],
  baseURL: async ({ clinic }, use) => {
    await use(clinic.base)
  },
})

export { expect }
