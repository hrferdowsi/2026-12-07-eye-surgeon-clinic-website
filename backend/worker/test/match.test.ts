// cr-11-T109: the likely record of each unlinked booking (openapi.yaml Q23; R70a, BA-143). Test
// data only: the records and numbers are made up.
import type { MatchVM, StaffDayVM } from '@clinic/shared/core'
import { describe, expect, it } from 'vitest'
import { rows, run } from './helpers/forms.js'
import { insertPatient, portalAs } from './helpers/portal.js'
import { bookingRow } from './helpers/rows.js'
import { insertBooking, staffVm, tehran } from './helpers/staff.js'
import { useLocalD1 } from './helpers/worker.js'
import { matchHits, type BookingRow } from '../src/db/index.js'
import { sameOfRecord } from '../src/records/match.js'
import type { D1Database } from '../src/bindings.js'

const d1 = useLocalD1()
const DAY = '2026-12-14'
const PHONE = '+989120000061'
const OTHER = '+989120000062'

type Signed = Awaited<ReturnType<typeof portalAs>>

const record = (s: Signed, number: string, first: string, last: string, mobile: string) =>
  insertPatient(s.db, { number, first, last, key: `${first}${last}`, mobile })

/** A booking of the day at `time`. */
async function visit(
  s: Signed,
  time: string,
  name: string,
  phone: string,
  hint: string | null = null,
): Promise<number> {
  const id = await insertBooking(s.db, bookingRow(tehran(`${DAY}T${time}`), { name, phone }))
  if (hint !== null) {
    await run(s.db, `UPDATE booking SET patient_number_hint = '${hint}' WHERE id = ${String(id)}`)
  }
  return id
}

async function matches(s: Signed): Promise<Map<number, MatchVM | null | undefined>> {
  await s.get(`/staff/day/${DAY}/`)
  const day: StaffDayVM = staffVm(s.calls, 'staff.day')
  return new Map(
    day.rows.flatMap((r) =>
      r.kind === 'booking'
        ? [[r.booking.id, (r.booking as { match?: MatchVM | null }).match] as const]
        : [],
    ),
  )
}

async function setUp() {
  const s = await portalAs(d1(), 'assistant')
  const a = await record(s, '1033000', 'سارا', 'نادری', PHONE)
  return { s, a }
}

describe('cr-11-T109: the likely record of an unlinked booking (BA-143)', () => {
  it('the five cases: likely by two of three, possible by one, none', async () => {
    const { s, a } = await setUp()
    const namePhone = await visit(s, '16:00', 'سارا نادری', PHONE)
    const nameNumber = await visit(s, '16:15', 'سارا نادری', OTHER, '1033000')
    const phoneOnly = await visit(s, '16:30', 'نگار نمونه', PHONE)
    const numberOnly = await visit(s, '16:45', 'نگار نمونه', OTHER, '1033000')
    const nothing = await visit(s, '17:00', 'نگار نمونه', OTHER)
    const found = await matches(s)
    const one = (kind: string, same: string[], conflict = false) => ({
      kind,
      count: 1,
      rows: [{ id: a, number: '1033000', first: 'سارا', last: 'نادری', same, conflict }],
    })
    expect(found.get(namePhone)).toMatchObject(one('likely', ['phone', 'name']))
    expect(found.get(nameNumber)).toMatchObject(one('likely', ['number', 'name']))
    expect(found.get(phoneOnly)).toMatchObject(one('possible', ['phone']))
    expect(found.get(numberOnly)).toMatchObject(one('possible', ['number'], true))
    expect(found.get(nothing)).toEqual({ kind: 'none', count: 0, rows: [] })
    // Nothing is linked by it.
    expect(await s.db.prepare('SELECT count(patient_id) AS n FROM booking').first()).toEqual({
      n: 0,
    })
  })

  it('three rows of a higher count; two that agree on two are not "likely"; merged, deleted and archived', async () => {
    const { s, a } = await setUp()
    const b = await record(s, '1033001', 'سارا', 'نادری', PHONE)
    const archived = await record(s, '1033002', 'علی', 'نمونه', PHONE)
    const gone = await record(s, '1033003', 'سارا', 'نادری', PHONE)
    const merged = await record(s, '1033004', 'سارا', 'نادری', PHONE)
    const d = await record(s, '1033005', 'رضا', 'نمونه', PHONE)
    await run(s.db, `UPDATE patient SET archived_at = 1 WHERE id = ${String(archived)}`)
    await run(s.db, `UPDATE patient SET deleted_at = 1 WHERE id = ${String(gone)}`)
    await run(s.db, `UPDATE patient SET merged_into = ${String(a)} WHERE id = ${String(merged)}`)
    await run(
      s.db,
      `INSERT OR REPLACE INTO issued_number (number, patient_id, issued_at)
       VALUES ('1033004', ${String(a)}, 0)`,
    )
    const id = await visit(s, '16:00', 'سارا نادری', PHONE)
    // The merged record's number finds the kept one.
    const byOld = await visit(s, '16:15', 'نگار نمونه', OTHER, '1033004')
    const found = await matches(s)
    const match = found.get(id)
    expect(match).toMatchObject({ kind: 'possible', count: 4 })
    expect(match?.rows.map((r) => r.id)).toEqual([b, a, d])
    expect(found.get(byOld)).toMatchObject({ kind: 'possible', rows: [{ id: a }] })
    const arch = await visit(s, '16:30', 'علی نمونه', OTHER)
    expect((await matches(s)).get(arch)?.rows).toMatchObject([{ id: archived, mark: 'archived' }])
  })

  it('1.27.9: a row carries the record’s whole birth date, or null', async () => {
    const { s, a } = await setUp()
    const id = await visit(s, '16:00', 'سارا نادری', PHONE)
    expect((await matches(s)).get(id)?.rows).toMatchObject([{ birth: null, birthYear: null }])
    await run(s.db, `UPDATE patient SET birth_date = '1985-03-02' WHERE id = ${String(a)}`)
    expect((await matches(s)).get(id)?.rows).toMatchObject([
      { birth: '1985-03-02', birthYear: 1985 },
    ])
  })

  it('cr-11-T53: the name matched is that of the two boxes, not the old combined one', async () => {
    const { s } = await setUp()
    const id = await visit(s, '16:00', 'نگار نمونه', PHONE)
    await run(
      s.db,
      `UPDATE booking SET first_name = 'سارا', last_name = 'نادری' WHERE id = ${String(id)}`,
    )
    expect((await matches(s)).get(id)).toMatchObject({
      kind: 'likely',
      rows: [{ same: ['phone', 'name'] }],
    })
  })

  it('a doctor’s answer holds no name or number of a possible record; a linked visit has none', async () => {
    const { s, a } = await setUp()
    const id = await visit(s, '16:00', 'Typed Sample', PHONE)
    const doctor = await portalAs(d1(), 'doctor', s)
    expect((await matches(doctor)).get(id)).toBeNull()
    const text = JSON.stringify(staffVm(doctor.calls, 'staff.day'))
    expect(text).not.toContain('1033000')
    expect(text).not.toContain('نادری')
    await run(s.db, `UPDATE booking SET patient_id = ${String(a)} WHERE id = ${String(id)}`)
    expect((await matches(s)).get(id)).toBeNull()
  })

  it('one statement for 60 bookings, every branch by an index', async () => {
    const { s } = await setUp()
    const seen: string[] = []
    const spy: D1Database = {
      prepare: (sql: string) => {
        seen.push(sql)
        return s.db.prepare(sql)
      },
      batch: s.db.batch.bind(s.db),
    }
    const sought = Array.from({ length: 60 }, (_, i) => ({
      booking: i,
      phone: PHONE,
      name: 'ab',
      nameEn: 'cd',
      hint: '1033000',
    }))
    expect(await matchHits(spy, sought)).toHaveLength(60)
    expect(seen).toHaveLength(1)
    const plan = await s.db
      .prepare(`EXPLAIN QUERY PLAN ${seen[0] ?? ''}`)
      .bind(JSON.stringify(sought))
      .all<{ detail: string }>()
    const detail = plan.results.map((r) => r.detail).join('\n')
    expect(detail).not.toMatch(/SCAN (p|n)\b/)
    for (const index of ['patient_mobile', 'patient_landline', 'patient_name_key_en']) {
      expect(detail).toContain(index)
    }
  })
})

describe('contract 1.27.10, Q23: `same` of the record a booking is linked to', () => {
  it('number, phone and name, in that order; archived too; nothing for a record that agrees on none', async () => {
    const { s, a } = await setUp()
    const other = await record(s, '1033001', 'رضا', 'کریمی', OTHER)
    const booking = async (time: string, name: string, phone: string, hint: string | null) => {
      const id = await visit(s, time, name, phone, hint)
      await run(s.db, `UPDATE booking SET patient_id = ${String(a)} WHERE id = ${String(id)}`)
      const [found] = await rows<BookingRow>(s.db, `SELECT * FROM booking WHERE id = ${String(id)}`)
      if (found === undefined) throw new Error('no booking')
      return found
    }
    const all = await booking('16:00', 'سارا نادری', PHONE, '1033000')
    const phone = await booking('16:15', 'Sample Person', PHONE, null)
    const none = await booking('16:30', 'Sample Person', OTHER, null)
    expect(await sameOfRecord(s.db, all, a)).toEqual(['number', 'phone', 'name'])
    expect(await sameOfRecord(s.db, phone, a)).toEqual(['phone'])
    expect(await sameOfRecord(s.db, none, a)).toEqual([])
    expect(await sameOfRecord(s.db, none, other)).toEqual(['phone'])
    await run(s.db, `UPDATE patient SET archived_at = 1 WHERE id = ${String(a)}`)
    expect(await sameOfRecord(s.db, phone, a)).toEqual(['phone'])
  })
})
