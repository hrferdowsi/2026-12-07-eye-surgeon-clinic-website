// A local D1 for one test file (cr-7-T2): getPlatformProxy() with the test-only configuration,
// persisted to a fresh temporary directory, with the Worker's migrations applied. Local only:
// remote bindings are off and no .env file is read.
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getPlatformProxy } from 'wrangler'
import type { D1Database } from '../../src/bindings.js'

export const TEST_CONFIG = fileURLToPath(new URL('../wrangler.toml', import.meta.url))
export const MIGRATIONS = fileURLToPath(new URL('../../migrations/', import.meta.url))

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

/** Applies every file of migrations/ in name order, each as one batch (all or none). */
export async function migrate(db: D1Database): Promise<void> {
  const files = readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith('.sql'))
    .sort()
  for (const file of files) {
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

const TABLES = [
  'request',
  'booking',
  'closure',
  'attempt',
  'staff_notice',
  'session',
  'staff_account',
] as const

export async function localD1(options: { migrate?: boolean; dir?: string } = {}): Promise<LocalD1> {
  const dir = options.dir ?? mkdtempSync(join(tmpdir(), 'clinic-worker-'))
  const proxy = await getPlatformProxy<{ DB: D1Database }>({
    configPath: TEST_CONFIG,
    persist: { path: dir },
    remoteBindings: false,
    envFiles: [],
  })
  const db = proxy.env.DB
  if (options.migrate !== false) await migrate(db)
  return {
    db,
    reset: async () => {
      await db.batch(TABLES.map((t) => db.prepare(`DELETE FROM ${t}`)))
    },
    dispose: async () => {
      await proxy.dispose()
      if (options.dir === undefined) rmSync(dir, { recursive: true, force: true })
    },
  }
}
