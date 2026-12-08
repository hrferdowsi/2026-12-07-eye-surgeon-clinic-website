// B12: the backup (R37a): online, while another process writes; dated, 0600; 30 days kept.
import { readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { FIXED_NOW } from '@clinic/shared/fixtures'
import BetterSqlite3 from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { closeDatabase, insertBooking, openDatabase } from '../src/db/index.js'
import { seconds } from '../src/diary/index.js'
import { backupName, backupTime } from '../src/jobs/index.js'
import { child, runCommand } from './helpers/children.js'
import { FIXTURE_OUT } from './helpers/fixture-out.js'
import { bookingRow } from './helpers/rows.js'
import { tempDbPath, tempDir } from './helpers/tmp.js'

const NOW = seconds(FIXED_NOW)

describe('backup (R37a)', () => {
  it('names each copy by its UTC moment and reads that moment back', () => {
    expect(backupName(NOW)).toBe('clinic-2026-12-12T083000Z.db')
    expect(backupTime('clinic-2026-12-12T083000Z.db')).toBe(NOW)
    expect(backupTime('clinic.db')).toBeNull()
  })

  it('R37a: backup writes a 0600 file that opens as a database and holds a booking made before it, while another process writes', async () => {
    const path = tempDbPath()
    const dir = join(tempDir(), 'backups')
    const db = openDatabase(path)
    insertBooking(db, bookingRow(NOW + 86_400, { reference: '32000001' }))
    closeDatabase(db)

    const writer = child('writer.mjs', [path])
    expect(await writer.line()).toBe('writing')
    const env = {
      NODE_ENV: 'test',
      OUT_DIR: FIXTURE_OUT,
      DATABASE_PATH: path,
      BACKUP_DIR: dir,
      FAKE_NOW: FIXED_NOW,
    }
    const ran = await runCommand('../../dist/commands/backup.js', [], env)
    writer.proc.stdin.end()
    const written = Number(await writer.line())
    expect(await writer.exit).toBe(0)
    expect(ran.code, ran.err).toBe(0)
    expect(ran.out).toBe('backup: wrote clinic-2026-12-12T083000Z.db, deleted 0 older copies\n')
    expect(written).toBeGreaterThan(0)

    const file = join(dir, 'clinic-2026-12-12T083000Z.db')
    expect(statSync(file).mode & 0o777).toBe(0o600)
    expect(statSync(dir).mode & 0o777).toBe(0o700)
    const copy = new BetterSqlite3(file, { readonly: true })
    try {
      expect(copy.pragma('integrity_check', { simple: true })).toBe('ok')
      expect(copy.prepare('SELECT reference FROM booking').all()).toEqual([
        { reference: '32000001' },
      ])
    } finally {
      copy.close()
    }
  })

  it('R37a: a copy older than 30 days is gone after the next run; newer copies and other files stay', async () => {
    const path = tempDbPath()
    const dir = tempDir()
    closeDatabase(openDatabase(path))
    for (const name of [
      'clinic-2026-11-01T000000Z.db',
      'clinic-2026-11-12T083000Z.db',
      'clinic-2026-11-20T000000Z.db',
      'notes.txt',
    ]) {
      writeFileSync(join(dir, name), 'x')
    }
    const ran = await runCommand('../../dist/commands/backup.js', [], {
      NODE_ENV: 'test',
      DATABASE_PATH: path,
      BACKUP_DIR: dir,
      FAKE_NOW: FIXED_NOW,
    })
    expect(ran.code, ran.err).toBe(0)
    expect(ran.out).toContain('deleted 1 older copies')
    expect(readdirSync(dir).sort()).toEqual([
      'clinic-2026-11-12T083000Z.db',
      'clinic-2026-11-20T000000Z.db',
      'clinic-2026-12-12T083000Z.db',
      'notes.txt',
    ])
  })
})
