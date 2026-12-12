// Numbered migration files `NNN-name.sql`, applied in order, each once. The applied number is
// SQLite's `user_version`, so no bookkeeping table is needed.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type BetterSqlite3 from 'better-sqlite3'

const FILE = /^(\d{3})-[a-z0-9-]+\.sql$/

export interface Migration {
  version: number
  file: string
}

export function migrationsIn(dir: string): Migration[] {
  const found: Migration[] = []
  for (const file of readdirSync(dir)) {
    const m = FILE.exec(file)
    if (m?.[1] !== undefined) found.push({ version: Number(m[1]), file: join(dir, file) })
  }
  found.sort((a, b) => a.version - b.version)
  found.forEach((m, i) => {
    if (m.version !== i + 1)
      throw new Error(`migrations: expected number ${String(i + 1)} at ${m.file}`)
  })
  return found
}

/** Applies every migration above the file's `user_version`; returns how many were applied. */
export function migrate(db: BetterSqlite3.Database, dir: string): number {
  let applied = 0
  for (const m of migrationsIn(dir)) {
    const sql = readFileSync(m.file, 'utf8')
    if (Number(db.pragma('user_version', { simple: true })) >= m.version) continue
    // Table rebuilds need foreign keys off, and SQLite ignores that pragma inside a transaction.
    const keys = Number(db.pragma('foreign_keys', { simple: true }))
    db.pragma('foreign_keys = OFF')
    let done: boolean
    try {
      done = db
        .transaction(() => {
          const current = Number(db.pragma('user_version', { simple: true }))
          if (current >= m.version) return false
          db.exec(sql)
          if ((db.pragma('foreign_key_check') as unknown[]).length > 0)
            throw new Error(`migrations: ${m.file} left a broken foreign key`)
          // A pragma takes no bound value; the number is three digits from the file name.
          db.pragma(`user_version = ${String(m.version)}`)
          return true
        })
        .immediate()
    } finally {
      db.pragma(`foreign_keys = ${keys === 1 ? 'ON' : 'OFF'}`)
    }
    if (done) applied += 1
  }
  return applied
}
