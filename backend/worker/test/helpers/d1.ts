// A local D1 for one test file (cr-7-T2): getPlatformProxy() with the test-only configuration,
// persisted to a fresh temporary directory, with the Worker's migrations applied. Local only:
// remote bindings are off and no .env file is read.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getPlatformProxy } from 'wrangler'
import type { D1Database } from '../../src/bindings.js'

export const TEST_CONFIG = fileURLToPath(new URL('../wrangler.toml', import.meta.url))
export const MIGRATIONS = fileURLToPath(new URL('../../migrations/', import.meta.url))

/** Runs a local Wrangler D1 command (`d1 migrations apply DB --local`, `d1 execute DB --local`)
 *  against the test configuration, persisting to `dir`. Local only: `--local` is always given. */
export function wranglerD1Local(
  args: string[],
  dir: string,
): { status: number | null; output: string } {
  const cli = createRequire(import.meta.url).resolve('wrangler')
  const wrangler = join(dirname(cli), '..', 'bin', 'wrangler.js')
  const run = spawnSync(
    process.execPath,
    [wrangler, 'd1', ...args, '--local', '--persist-to', dir, '--config', TEST_CONFIG],
    {
      encoding: 'utf8',
      env: {
        ...process.env,
        CI: '1',
        WRANGLER_SEND_METRICS: 'false',
        WRANGLER_HIDE_BANNER: 'true',
      },
      cwd: join(TEST_CONFIG, '..'),
    },
  )
  return { status: run.status, output: run.stdout + run.stderr }
}

/** The statements of a migration file, in order: comments dropped, split at `;` ending a line. */
export function statementsOf(sql: string): string[] {
  return sql
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('--'))
    .join('\n')
    .split(/;\s*(?:\n|$)/)
    .map((s) => s.trim())
    .filter((s) => s !== '')
}

/** The migration files in name order; `upTo` keeps those whose name sorts at or before it. */
export function migrationFiles(upTo?: string): string[] {
  return readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .filter((f) => upTo === undefined || f <= upTo)
}

/** Applies the files of migrations/ in name order (all, or up to `upTo`), each as one batch. */
export async function migrate(db: D1Database, upTo?: string): Promise<void> {
  for (const file of migrationFiles(upTo)) {
    const sql = readFileSync(join(MIGRATIONS, file), 'utf8')
    await db.batch(statementsOf(sql).map((s) => db.prepare(s)))
  }
}

export interface LocalD1 {
  db: D1Database
  /** Empties every table, so each test starts from nothing. */
  reset(): Promise<void>
  dispose(): Promise<void>
}

/** Every table, children before parents (cr-8: the portal's tables of 0003; act_reason of 0004). */
const TABLES = [
  'act_reason',
  'record_action',
  'audit',
  'entry_version',
  'satisfaction',
  'follow_up',
  'pathway_event',
  'admin_request_event',
  'admin_request',
  'fee_adjustment',
  'payment',
  'patient_message',
  'message_read',
  'staff_unread',
  'staff_message',
  'note',
  'staff_notice',
  'patient_erasure',
  'opening',
  'site_switch',
  'session',
  'request',
  'booking',
  'closure',
  'attempt',
  'login_patient',
  'issued_number',
  'patient',
  'doctor_hours',
  'login',
] as const

/** Empties every table in one batch. The append-only triggers (D37) refuse a DELETE on audit
 *  and entry_version, so the batch drops them first and makes them again from their own SQL;
 *  doctor 1, which the migration makes, is kept. */
async function emptyAll(db: D1Database): Promise<void> {
  const triggers = (
    await db
      .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'trigger' ORDER BY name")
      .all<{ name: string; sql: string }>()
  ).results
  await db.batch([
    ...triggers.map((t) => db.prepare(`DROP TRIGGER ${t.name}`)),
    ...TABLES.filter((t) => t !== 'login').map((t) => db.prepare(`DELETE FROM ${t}`)),
    // (cr-8-T12) Calendars may name a login: freed and removed before the logins go.
    db.prepare('UPDATE doctor SET login_id = NULL'),
    db.prepare('DELETE FROM doctor WHERE id <> 1'),
    db.prepare('DELETE FROM login'),
    ...triggers.map((t) => db.prepare(t.sql)),
  ])
}

export async function localD1(
  options: { migrate?: boolean; dir?: string; upTo?: string } = {},
): Promise<LocalD1> {
  const dir = options.dir ?? mkdtempSync(join(tmpdir(), 'clinic-worker-'))
  const proxy = await getPlatformProxy<{ DB: D1Database }>({
    configPath: TEST_CONFIG,
    persist: { path: dir },
    remoteBindings: false,
    envFiles: [],
  })
  const db = proxy.env.DB
  if (options.migrate !== false) await migrate(db, options.upTo)
  return {
    db,
    reset: () => emptyAll(db),
    dispose: async () => {
      await proxy.dispose()
      if (options.dir === undefined) rmSync(dir, { recursive: true, force: true })
    },
  }
}
