// A seed scenario of the Node server (backend/src/commands/scenarios.ts) written into local D1: the
// scenario is made in a temporary SQLite file by the Node code, then its diary rows are copied
// as they are, ids included. Tests only (they may use Node code; standards 13f).
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { SiteConfig } from '@clinic/shared/core'
import { FIXED_NOW } from '@clinic/shared/fixtures'
import { fixedClock } from '../../../src/clock.js'
import { writeScenario, type Scenario } from '../../../src/commands/scenarios.js'
import { closeDatabase, openDatabase } from '../../../src/db/index.js'
import type { D1Database, D1Value } from '../../src/bindings.js'

/** Bookings before requests, which may point to them. */
const TABLES = ['booking', 'request', 'closure'] as const

export async function seedScenario(
  d1: D1Database,
  config: SiteConfig,
  scenario: Scenario,
): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'clinic-worker-scenario-'))
  const db = openDatabase(join(dir, 'clinic.db'))
  try {
    writeScenario(db, config, fixedClock(Date.parse(FIXED_NOW)), scenario)
    const statements = TABLES.flatMap((table) =>
      db
        .prepare<[], Record<string, D1Value>>(`SELECT * FROM ${table} ORDER BY id`)
        .all()
        .map((row) => {
          const columns = Object.keys(row)
          const marks = columns.map((_, i) => `?${String(i + 1)}`).join(', ')
          return d1
            .prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${marks})`)
            .bind(...columns.map((c) => row[c] ?? null))
        }),
    )
    // (cr-8) The Node rows have no calendar; migration 0003 gives every existing booking doctor 1.
    if (statements.length > 0) {
      await d1.batch([
        ...statements,
        d1.prepare('UPDATE booking SET doctor_id = 1 WHERE doctor_id IS NULL'),
      ])
    }
  } finally {
    closeDatabase(db)
    rmSync(dir, { recursive: true, force: true })
  }
}
