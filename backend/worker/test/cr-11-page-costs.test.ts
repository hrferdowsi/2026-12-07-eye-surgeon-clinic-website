// cr-11-T164 (BA-109, standards 13h): the rows D1 reads for one view of the conversation list and
// of the erase page, on 3 000 threads and 5 000 records. Test data only.
import type { StaffMessagesVM } from '@clinic/shared/core'
import { beforeAll, describe, expect, it } from 'vitest'
import type { D1Database, D1PreparedStatement, D1Result } from '../src/bindings.js'
import { insertPatient, NOW, portalAs } from './helpers/portal.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()

type Signed = Awaited<ReturnType<typeof portalAs>>

const RECORDS = 5000
const THREADS = 3000
const seq = (n: number) =>
  `WITH RECURSIVE q(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM q WHERE i < ${String(n)})`

/** The database, with the rows every statement reads added up in `read.rows`. */
function counting(db: D1Database, read: { rows: number }): D1Database {
  const add = <T>(result: D1Result<T>): D1Result<T> => {
    read.rows += (result.meta as { rows_read?: number }).rows_read ?? 0
    return result
  }
  const inner = new WeakMap<D1PreparedStatement, D1PreparedStatement>()
  const wrap = (statement: D1PreparedStatement): D1PreparedStatement => {
    const wrapped = {
      bind: (...values: Parameters<D1PreparedStatement['bind']>) =>
        wrap(statement.bind(...values)),
      // `first` does not say what it read, so it is made from `all`.
      first: async (column?: string) => {
        const row = add(await statement.all<Record<string, unknown>>()).results[0] ?? null
        return column === undefined || row === null ? row : row[column]
      },
      all: async () => add(await statement.all()),
      run: async () => add(await statement.run()),
    } as unknown as D1PreparedStatement
    inner.set(wrapped, statement)
    return wrapped
  }
  return {
    prepare: (sql: string) => wrap(db.prepare(sql)),
    batch: async (list: D1PreparedStatement[]) =>
      (await db.batch(list.map((s) => inner.get(s) ?? s))).map(add),
  } as unknown as D1Database
}

let admin: Signed
let doctor: Signed
let erased: number
const read = { rows: 0 }

const rowsFor = async (who: Signed, url: string): Promise<number> => {
  read.rows = 0
  expect((await who.get(url)).statusCode, url).toBe(200)
  return read.rows
}

beforeAll(async () => {
  admin = await portalAs(d1(), 'admin')
  doctor = await portalAs(d1(), 'doctor', admin)
  const other = await portalAs(d1(), 'doctor', admin)
  const db = admin.db
  const run = (sql: string, ...values: number[]) =>
    db
      .prepare(sql)
      .bind(...values)
      .run()

  await run(
    `${seq(RECORDS)} INSERT INTO patient (first_name, last_name, name_key, mobile, email,
       created_at)
     SELECT 'Sample', 'Person' || i, 'sampleperson' || i, '+98913' || printf('%07d', i),
       'person' || i || '@example.com', ?1 FROM q`,
    NOW,
  )
  await run(
    `INSERT INTO issued_number (number, patient_id, issued_at)
     SELECT CAST(5000000 + id AS TEXT), id, ?1 FROM patient`,
    NOW,
  )
  await run(
    `${seq(3000)} INSERT INTO login (sign_in, role, name_fa, name_en, password_hash, created_at)
     SELECT CAST(5000000 + i AS TEXT), 'patient', '', '', 'x', ?1 FROM q`,
    NOW,
  )
  await run(
    `INSERT INTO login_patient (login_id, patient_id, relationship, created_at)
     SELECT l.id, n.patient_id, 'self', ?1 FROM login l JOIN issued_number n
       ON n.number = l.sign_in WHERE l.role = 'patient'`,
    NOW,
  )
  // 3 000 threads with 9 000 replies, half to all staff and half between the other two logins,
  // which the first doctor may not read.
  await run(
    `${seq(THREADS)} INSERT INTO staff_message (id, sender, addressee, text, created_at)
     SELECT i, ?1, CASE WHEN i % 2 = 0 THEN ?2 END, 'Sample thread', ?3 - i FROM q`,
    admin.loginId,
    other.loginId,
    NOW,
  )
  await run(
    `${seq(9000)} INSERT INTO staff_message (thread_id, sender, addressee, text, created_at)
     SELECT 1 + i % ${String(THREADS)}, ?1, CASE WHEN (1 + i % ${String(THREADS)}) % 2 = 0 THEN ?2 END,
       'Sample reply', ?3 - i % ${String(THREADS)} FROM q`,
    admin.loginId,
    other.loginId,
    NOW,
  )
  // 300 patients' conversations of 20 lines.
  await run(
    `${seq(20)} INSERT INTO patient_message (patient_id, author, text, created_at, staff_read_at)
     SELECT p.id, ?1, 'Sample line', ?2 - p.id * 3 - q.i, ?2 FROM q, patient p WHERE p.id <= 300`,
    admin.loginId,
    NOW,
  )
  // Unlinked bookings and requests of other people, which the erase page must not read through.
  await run(
    `${seq(3000)} INSERT INTO booking (reference, view_key, starts_at, ends_at, name, phone,
       is_child, reason, lang, source, created_at, doctor_id)
     SELECT CAST(60000000 + i AS TEXT), 'view-' || i, ?1 + i * 900, ?1 + i * 900 + 900, 'Sample',
       '+98912' || printf('%07d', i), 0, 'other', 'fa', 'web', ?1 - i * 3600, 1 FROM q`,
    NOW,
  )
  await run(
    `${seq(3000)} INSERT INTO request (reference, view_key, kind, status, cause, name, phone,
       reach_by, reason, lang, created_at)
     SELECT CAST(70000000 + i AS TEXT), 'req-' || i, 'call', CASE WHEN i <= 60 THEN 'new'
       ELSE 'closed' END, 'chosen', 'Sample', '+98912' || printf('%07d', i), 'call', 'eyelids',
       'fa', ?1 - i * 3600 FROM q`,
    NOW,
  )

  // The record to erase: visits, a conversation, a thread about it, a record merged into it and
  // an unlinked booking with its phone.
  erased = await insertPatient(db, {
    number: '3700017',
    first: 'Sample',
    last: 'Erased',
    key: 'sampleerased',
    mobile: '+989140000001',
    email: 'erased@example.com',
  })
  await run(
    `INSERT INTO patient (first_name, last_name, name_key, merged_into, created_at)
     VALUES ('Sample', 'Merged', 'samplemerged', ?1, ?2)`,
    erased,
    NOW,
  )
  await run(
    `${seq(40)} INSERT INTO booking (reference, view_key, starts_at, ends_at, name, phone,
       is_child, reason, lang, source, created_at, doctor_id, patient_id)
     SELECT CAST(80000000 + i AS TEXT), 'erased-' || i, ?1 - i * 86400, ?1 - i * 86400 + 900,
       'Sample', '+989140000001', 0, 'other', 'fa', 'web', ?1, 1, ?2 FROM q`,
    NOW,
    erased,
  )
  await run(
    `${seq(100)} INSERT INTO patient_message (patient_id, author, text, created_at, staff_read_at)
     SELECT ?1, ?2, 'Sample line', ?3 - 100000, ?3 FROM q`,
    erased,
    admin.loginId,
    NOW,
  )
  await run(
    `INSERT INTO staff_message (id, sender, patient_id, text, created_at)
     VALUES (9000001, ?1, ?2, 'Sample thread', ?3)`,
    doctor.loginId,
    erased,
    NOW - 100_000,
  )
  await run(
    `INSERT INTO booking (reference, view_key, starts_at, ends_at, name, phone, is_child, reason,
       lang, source, created_at, doctor_id)
     VALUES ('90000001', 'unlinked', ?1 + 500, ?1 + 1400, 'Sample', '+989140000001', 0, 'other',
       'fa', 'web', ?1, 1)`,
    NOW,
  )
  admin.env.DB = counting(admin.env.DB, read)
}, 120_000)

describe('cr-11-T164: rows read for one view', () => {
  it('the conversation list: at most 20 000, for the admin and for a doctor', async () => {
    for (const who of [admin, doctor]) {
      for (const url of [
        '/staff/messages/',
        '/staff/messages/colleagues/',
        '/staff/messages/patients/',
        `/staff/messages/before/${String(NOW - 2000)}-4000/`,
      ]) {
        const n = await rowsFor(who, url)
        expect(n, url).toBeLessThanOrEqual(20_000)
        const vm = admin.calls.filter((c) => c.name === 'staffPortal.messages').at(-1)?.vm
        expect((vm as StaffMessagesVM).conversations?.items).toHaveLength(50)
      }
    }
  })

  it('the erase page: at most 5 000', async () => {
    const url = `/staff/admin/patients/${String(erased)}/erase/`
    const n = await rowsFor(admin, url)
    expect(n).toBeLessThanOrEqual(5_000)
    const vm = admin.calls.filter((c) => c.name === 'admin.erase').at(-1)?.vm
    expect(vm).toMatchObject({ also: [{ kind: 'booking' }] })
  })
})
