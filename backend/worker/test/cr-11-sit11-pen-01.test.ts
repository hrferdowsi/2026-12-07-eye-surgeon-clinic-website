// Bug cr-11-sit11-pen-01 (Q11 d, R32): a call request deleted between a route's read and its write
// is 404, with no "saved" notice and no history line; a repeated mark stays 303. Test data only.
import { describe, expect, it } from 'vitest'
import type { D1Database, D1PreparedStatement } from '../src/bindings.js'
import { row, run } from './helpers/forms.js'
import { NOW, portalAs } from './helpers/portal.js'
import { requestRow } from './helpers/rows.js'
import { insertRequestGuarded } from '../src/db/requests.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()

/** The test database, with one thing that runs before the next `batch()`. */
function besideTheWrite() {
  const real = d1()
  let next: (() => Promise<unknown>) | null = null
  const db = {
    prepare: (sql: string) => real.db.prepare(sql),
    batch: async (statements: D1PreparedStatement[]) => {
      const other = next
      next = null
      if (other !== null) await other()
      return real.db.batch(statements)
    },
  } as unknown as D1Database
  return {
    d1: { ...real, db },
    beforeNextBatch: (other: () => Promise<unknown>) => {
      next = other
    },
    ran: () => next === null,
  }
}

async function setUp() {
  const beside = besideTheWrite()
  const assistant = await portalAs(beside.d1, 'assistant')
  const db = assistant.db
  const inserted = await insertRequestGuarded(db, requestRow(NOW), {
    from: NOW - 1,
    to: NOW + 1,
    max: 1,
  })
  expect(inserted.kind).toBe('inserted')
  const id = (await row<{ id: number }>(db, 'SELECT id FROM request'))?.id ?? 0
  const url = (action: string) => `/en/staff/requests/${String(id)}/${action}/`
  const remove = () => run(db, `DELETE FROM request WHERE id = ${String(id)}`)
  const written = () =>
    row<Record<string, number>>(
      db,
      `SELECT (SELECT count(*) FROM audit WHERE action IN ('request_edit', 'request_mark')) AS lines,
         (SELECT count(*) FROM staff_notice) AS notices`,
    )
  return { ...beside, assistant, db, id, url, remove, written }
}

const EDIT = { first: 'Sample', last: 'Corrected', tel: '0912 000 8301', note: '' }

describe('bug cr-11-sit11-pen-01: a call request deleted between the read and the write', () => {
  it.each([
    ['edit', EDIT],
    ['called', {}],
    ['closed', {}],
  ] as [string, Record<string, string>][])('%s: 404, nothing written', async (action, body) => {
    const s = await setUp()
    const before = await s.written()
    s.beforeNextBatch(s.remove)
    const res = await s.assistant.post(s.url(action), body)
    expect(s.ran()).toBe(true)
    expect(res.statusCode).toBe(404)
    expect(await s.written()).toEqual(before)
  })

  it.each(['called', 'closed'])(
    'a repeat of "%s" stays 303 with one history line',
    async (mark) => {
      const s = await setUp()
      expect((await s.assistant.post(s.url(mark), {})).statusCode).toBe(303)
      expect((await s.assistant.post(s.url(mark), {})).statusCode).toBe(303)
      expect((await s.written())?.lines).toBe(1)
    },
  )

  it('a normal correction is saved, with its history line and notice', async () => {
    const s = await setUp()
    const res = await s.assistant.post(s.url('edit'), EDIT)
    expect(res.statusCode).toBe(303)
    expect(await s.written()).toEqual({ lines: 1, notices: 1 })
    expect(await row(s.db, `SELECT name FROM request WHERE id = ${String(s.id)}`)).toEqual({
      name: 'Sample Corrected',
    })
  })
})
