// The backup (R37a; architecture section 4): SQLite's online backup of the live database into a
// dated file in BACKUP_DIR, readable by the service user only, and deletion of copies older than
// 30 days. Never a file copy, so a server writing at the same time is safe.
import { chmodSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { nowSeconds, type Clock } from '../clock.js'
import type { Db } from '../db/index.js'

export const KEEP_DAYS = 30
const NAME = /^clinic-(\d{4})-(\d{2})-(\d{2})T(\d{2})(\d{2})(\d{2})Z\.db$/

/** `clinic-2026-12-12T083000Z.db`: the UTC moment of the backup, sortable by name. */
export function backupName(at: number): string {
  const iso = new Date(at * 1000).toISOString()
  return `clinic-${iso.slice(0, 10)}T${iso.slice(11, 19).replaceAll(':', '')}Z.db`
}

/** The moment a backup file was made, from its name; null for any other file. */
export function backupTime(name: string): number | null {
  const m = NAME.exec(name)
  if (!m) return null
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number)
  return Date.UTC(y ?? 0, (mo ?? 1) - 1, d ?? 1, h ?? 0, mi ?? 0, s ?? 0) / 1000
}

export interface BackupResult {
  file: string
  pruned: number
}

export async function backup(db: Db, dir: string, clock: Clock): Promise<BackupResult> {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true, mode: 0o700 })
  const now = nowSeconds(clock)
  const file = join(dir, backupName(now))
  await db.backup(file)
  chmodSync(file, 0o600)
  let pruned = 0
  for (const name of readdirSync(dir)) {
    const made = backupTime(name)
    if (made !== null && made < now - KEEP_DAYS * 86_400) {
      rmSync(join(dir, name))
      pruned += 1
    }
  }
  return { file, pruned }
}
