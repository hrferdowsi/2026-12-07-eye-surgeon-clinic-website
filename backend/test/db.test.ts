import {
  copyFileSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  BUSY_TIMEOUT_MS,
  MIGRATIONS_DIR,
  cancelBooking,
  closeDatabase,
  immediate,
  insertAttempt,
  insertBooking,
  migrate,
  openDatabase,
  readable,
} from '../src/db/index.js'
import { child } from './helpers/children.js'
import { bookingRow } from './helpers/rows.js'
import { tempDbPath, tempDir } from './helpers/tmp.js'

const SRC = fileURLToPath(new URL('../src/', import.meta.url))
const AT = Date.UTC(2026, 11, 14, 12, 45) / 1000

function tables(path: string): string[] {
  const db = openDatabase(path)
  const names = db
    .prepare<[], { name: string }>(
      "SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name",
    )
    .all()
    .map((r) => r.name)
  closeDatabase(db)
  return names
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.ts'))
    .map((f) => join(dir, f))
}

describe('db: opening and migrations', () => {
  it('gives a fresh file the schema of architecture section 4, with its modes and settings', () => {
    const path = tempDbPath()
    expect(tables(path)).toEqual([
      'attempt',
      'booking',
      'closure',
      'request',
      'session',
      'staff_account',
    ])
    expect(statSync(join(path, '..')).mode & 0o777).toBe(0o700)
    expect(statSync(path).mode & 0o777).toBe(0o600)
    const db = openDatabase(path)
    expect(db.pragma('journal_mode', { simple: true })).toBe('wal')
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1)
    expect(db.pragma('busy_timeout', { simple: true })).toBe(BUSY_TIMEOUT_MS)
    expect(db.pragma('user_version', { simple: true })).toBe(1)
    expect(readable(db)).toBe(true)
    closeDatabase(db)
    expect(readable(db)).toBe(false)
  })

  it('applies nothing when opened again', () => {
    const path = tempDbPath()
    closeDatabase(openDatabase(path))
    const db = openDatabase(path)
    expect(migrate(db, MIGRATIONS_DIR)).toBe(0)
    closeDatabase(db)
  })

  it('applies a second migration file exactly once', () => {
    const dir = join(tempDir(), 'migrations')
    mkdirSync(dir)
    copyFileSync(join(MIGRATIONS_DIR, '001-initial.sql'), join(dir, '001-initial.sql'))
    const path = tempDbPath()
    closeDatabase(openDatabase(path, dir))
    writeFileSync(join(dir, '002-extra.sql'), 'CREATE TABLE extra (id INTEGER PRIMARY KEY) STRICT;')
    const db = openDatabase(path, dir)
    expect(db.pragma('user_version', { simple: true })).toBe(2)
    expect(migrate(db, dir)).toBe(0)
    closeDatabase(db)
    closeDatabase(openDatabase(path, dir))
  })

  it('refuses a gap in the migration numbers', () => {
    const dir = join(tempDir(), 'migrations')
    mkdirSync(dir)
    copyFileSync(join(MIGRATIONS_DIR, '001-initial.sql'), join(dir, '001-initial.sql'))
    writeFileSync(join(dir, '003-gap.sql'), 'SELECT 1;')
    expect(() => openDatabase(tempDbPath(), dir)).toThrow(/expected number 2/)
  })
})

describe('db: one booking per time', () => {
  it('R27, criterion 6: a second booked booking at one start fails; after cancelling it succeeds', () => {
    const db = openDatabase(tempDbPath())
    const first = insertBooking(db, bookingRow(AT))
    expect(() => insertBooking(db, bookingRow(AT))).toThrow(
      /UNIQUE constraint failed: booking.starts_at/,
    )
    expect(cancelBooking(db, first, 'patient', AT - 3600)).toBe(true)
    expect(cancelBooking(db, first, 'patient', AT - 3600)).toBe(false)
    expect(insertBooking(db, bookingRow(AT))).toBeGreaterThan(first)
    closeDatabase(db)
  })

  it('refuses a reference that starts with 0 or is not 8 digits (D7)', () => {
    const db = openDatabase(tempDbPath())
    expect(() => insertBooking(db, bookingRow(AT, { reference: '01234567' }))).toThrow(/CHECK/)
    expect(() => insertBooking(db, bookingRow(AT, { reference: '1234567' }))).toThrow(/CHECK/)
    closeDatabase(db)
  })
})

describe('db: other processes on the same file', () => {
  it('waits for another process holding a write transaction, then succeeds', async () => {
    const path = tempDbPath()
    const db = openDatabase(path)
    const holder = child('hold-lock.mjs', [path, '700'])
    expect(await holder.line()).toBe('locked')
    const started = performance.now()
    immediate(db, () => {
      insertAttempt(db, 'booking', 'subject', AT)
    })
    const waited = performance.now() - started
    expect(waited).toBeGreaterThan(300)
    expect(waited).toBeLessThan(BUSY_TIMEOUT_MS)
    expect(await holder.exit).toBe(0)
    closeDatabase(db)
  })
})

describe('db: SQL stays in the db module', () => {
  const files = sourceFiles(SRC)
  it('has no SQL text outside src/db/', () => {
    const sql = /\b(SELECT\s|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|CREATE\s+(TABLE|INDEX))/
    const outside = files.filter(
      (f) => !relative(SRC, f).startsWith('db/') && sql.test(readFileSync(f, 'utf8')),
    )
    expect(outside).toEqual([])
  })
  it('builds no statement from strings: every value is bound', () => {
    const built = /\.(prepare|exec)(<[^>]*>)?\(\s*(`[^`]*\$\{|['"][^'"]*['"]\s*\+)/
    expect(files.filter((f) => built.test(readFileSync(f, 'utf8')))).toEqual([])
  })
})
