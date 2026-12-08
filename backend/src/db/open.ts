// The database file (architecture section 4; standards sections 4 and 11 item 4).
import { chmodSync, closeSync, existsSync, mkdirSync, openSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import BetterSqlite3 from 'better-sqlite3'
import { migrate } from './migrate.js'

export type Db = BetterSqlite3.Database

/** From src/db or dist/db alike. */
export const MIGRATIONS_DIR = fileURLToPath(new URL('../../migrations/', import.meta.url))
export const BUSY_TIMEOUT_MS = 5000

/** Opens (creating when absent) the file at `path`, sets the connection rules and applies any
 *  migration not yet applied. The directory is created 0700 and the file 0600. */
export function openDatabase(path: string, migrationsDir: string = MIGRATIONS_DIR): Db {
  const dir = dirname(path)
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true, mode: 0o700 })
  if (!existsSync(path)) closeSync(openSync(path, 'wx', 0o600))
  // SQLite gives the write-ahead and shared-memory files the mode of the database file.
  chmodSync(path, 0o600)
  const db = new BetterSqlite3(path, { timeout: BUSY_TIMEOUT_MS })
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  db.pragma('synchronous = NORMAL')
  migrate(db, migrationsDir)
  return db
}

/** Closes the connection; the last connection to close checkpoints the write-ahead file. */
export function closeDatabase(db: Db): void {
  if (!db.open) return
  db.pragma('wal_checkpoint(TRUNCATE)')
  db.close()
}

/** Runs `work` in a `BEGIN IMMEDIATE` transaction (standards section 11 item 4). */
export function immediate<T>(db: Db, work: () => T): T {
  return db.transaction(work).immediate()
}

/** For `/healthz`: true when the file answers a read. */
export function readable(db: Db): boolean {
  try {
    return db.prepare<[], { ok: number }>('SELECT 1 AS ok').get()?.ok === 1
  } catch {
    return false
  }
}
