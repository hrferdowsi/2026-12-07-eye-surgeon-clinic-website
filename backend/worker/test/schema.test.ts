// cr-7-T2, the divergence guard (plan "The Node server stays"): the D1 schema of migrations 0001
// and 0002 equals, table by table, the one backend's openDatabase makes. Only the Worker's own
// `staff_notice` (cr-7-T4, migrations/0002_staff_notice.sql) is excepted, and it must be there.
// (cr-8-T3, D40) From 0003 the Worker's schema is its own: the guard covers 0001 and 0002 only,
// and `wrangler d1 migrations apply --local` must apply all three.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDatabase, openDatabase } from '../../src/db/index.js'
import type { D1Database } from '../src/bindings.js'
import { localD1, wranglerD1Local, type LocalD1 } from './helpers/d1.js'

interface Entry {
  type: string
  name: string
  tbl_name: string
  sql: string | null
}

/** Tables only the Worker has (declared exceptions). */
const WORKER_ONLY = new Set(['staff_notice'])
const LISTING =
  "SELECT type, name, tbl_name, sql FROM sqlite_master WHERE type IN ('table', 'index') ORDER BY name"

/** The entries of the given tables, by name. */
function byName(entries: Entry[], tables: ReadonlySet<string>): Map<string, Entry> {
  return new Map(entries.filter((e) => tables.has(e.tbl_name)).map((e) => [e.name, e]))
}

/** Every difference between two schemas, as lines; none when they are equal. */
function differences(node: Entry[], d1: Entry[]): string[] {
  const tables = new Set(node.filter((e) => e.type === 'table').map((e) => e.tbl_name))
  const d1Tables = new Set(
    d1
      .filter((e) => e.type === 'table' && !WORKER_ONLY.has(e.name))
      .filter((e) => !/^(sqlite_|_cf_|d1_migrations$)/.test(e.name))
      .map((e) => e.tbl_name),
  )
  const out: string[] = []
  for (const t of d1Tables) if (!tables.has(t)) out.push(`table only on D1: ${t}`)
  const a = byName(node, tables)
  const b = byName(d1, tables)
  for (const [name, e] of a) {
    const other = b.get(name)
    if (other === undefined) out.push(`missing on D1: ${e.type} ${name}`)
    else if (other.type !== e.type || other.tbl_name !== e.tbl_name || other.sql !== e.sql)
      out.push(`differs: ${e.type} ${name}`)
  }
  for (const name of b.keys()) if (!a.has(name)) out.push(`only on D1: ${name}`)
  return out
}

async function listing(db: D1Database): Promise<Entry[]> {
  return (await db.prepare(LISTING).all<Entry>()).results
}

describe('cr-7-T2: the D1 schema equals the Node schema', () => {
  const dir = mkdtempSync(join(tmpdir(), 'clinic-worker-schema-'))
  let d1: LocalD1
  let wrangler: LocalD1
  let applied: { status: number | null; output: string }
  let node: Entry[]

  beforeAll(async () => {
    // The real migration path: wrangler's own `d1 migrations apply`, local only.
    applied = wranglerD1Local(['migrations', 'apply', 'DB'], dir)
    // --persist-to <dir> keeps its state under <dir>/v3, where getPlatformProxy's path points.
    wrangler = await localD1({ migrate: false, dir: join(dir, 'v3') })
    // The guarded schema: 0001 and 0002 only (D40).
    d1 = await localD1({ upTo: '0002_staff_notice.sql' })
    const nodeDir = mkdtempSync(join(tmpdir(), 'clinic-worker-node-'))
    const db = openDatabase(join(nodeDir, 'clinic.db'))
    node = db.prepare<[], Entry>(LISTING).all()
    closeDatabase(db)
    rmSync(nodeDir, { recursive: true, force: true })
  })

  afterAll(async () => {
    await d1.dispose()
    await wrangler.dispose()
    rmSync(dir, { recursive: true, force: true })
  })

  it('wrangler d1 migrations apply --local applies 0001, 0002 and 0003_portal.sql', () => {
    expect(applied.status, applied.output).toBe(0)
    expect(applied.output).toContain('0001_schema.sql')
    expect(applied.output).toContain('0002_staff_notice.sql')
    expect(applied.output).toContain('0003_portal.sql')
  })

  it('cr-7-T4: the declared exception is exactly staff_notice, keyed by its session', async () => {
    const d1Schema = await listing(d1.db)
    const workerOnly = d1Schema
      .filter((e) => e.type === 'table' && !/^(sqlite_|_cf_|d1_migrations$)/.test(e.name))
      .filter((e) => !node.some((n) => n.name === e.name))
      .map((e) => e.name)
    expect(workerOnly).toEqual([...WORKER_ONLY])
    const notice = d1Schema.find((e) => e.name === 'staff_notice')
    expect(notice?.sql).toMatch(
      /session_id INTEGER PRIMARY KEY REFERENCES session \(id\) ON DELETE CASCADE/,
    )
  })

  it('every table and index of the Node schema is on D1 with the same SQL, and nothing more', async () => {
    const d1Schema = await listing(d1.db)
    expect(node.filter((e) => e.type === 'table').length).toBe(6)
    expect(differences(node, d1Schema)).toEqual([])
  })

  it('control: a changed index, a missing one and an extra table are each reported', async () => {
    const d1Schema = await listing(d1.db)
    const changed = d1Schema.map((e) =>
      e.name === 'booking_phone'
        ? { ...e, sql: 'CREATE INDEX booking_phone ON booking (phone)' }
        : e,
    )
    expect(differences(node, changed)).toEqual(['differs: index booking_phone'])
    expect(
      differences(
        node,
        d1Schema.filter((e) => e.name !== 'attempt_at'),
      ),
    ).toEqual(['missing on D1: index attempt_at'])
    const extra = { type: 'table', name: 'extra', tbl_name: 'extra', sql: 'CREATE TABLE extra (a)' }
    expect(differences(node, [...d1Schema, extra])).toEqual(['table only on D1: extra'])
    // The declared exception.
    const notice = { ...extra, name: 'staff_notice', tbl_name: 'staff_notice' }
    expect(differences(node, [...d1Schema, notice])).toEqual([])
  })

  it('the tests apply the migrations the same way as wrangler (helper batch path, 0001 to 0003)', async () => {
    const fresh = await localD1()
    const all = (db: D1Database) =>
      db
        .prepare(
          "SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name <> 'd1_migrations' ORDER BY name",
        )
        .all<Entry>()
    try {
      const helper = (await all(fresh.db)).results
      expect(helper.length).toBeGreaterThan(40)
      expect(helper).toEqual((await all(wrangler.db)).results)
    } finally {
      await fresh.dispose()
    }
  })
})
