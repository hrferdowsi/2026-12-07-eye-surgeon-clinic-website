// Bugs cr-11-sit5-pen-01 and cr-11-sit5-functional-2-02 (BA-158, R88, BA-79; contract 1.27.12,
// P14 and `/staff/bookings/{id}/time/`): a history line about a visit names what the visit has at
// the write, and a visit moved meanwhile is not moved again. The other write runs between the
// route's reads and its batch, so the order is certain. Test data only.
import { describe, expect, it } from 'vitest'
import type { D1Database, D1PreparedStatement } from '../src/bindings.js'
import { rows, run } from './helpers/forms.js'
import { insertPatient, portalAs, vm } from './helpers/portal.js'
import { bookingRow } from './helpers/rows.js'
import { insertBooking, tehran } from './helpers/staff.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()
const DAY = '2026-12-14'
const TODAY = '2026-12-12'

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
  const admin = await portalAs(beside.d1, 'admin')
  const assistant = await portalAs(beside.d1, 'assistant', admin)
  const db = admin.db
  const record = (n: number) =>
    insertPatient(db, {
      number: String(2_100_000 + n),
      first: 'Sample',
      last: `Record${String(n)}`,
      key: `samplerecord${String(n)}`,
    })
  const [first, second] = [await record(1), await record(2)]
  const visit = async (at: string, state: 'booked' | 'arrived' = 'booked') => {
    const id = await insertBooking(db, bookingRow(tehran(at)))
    await run(
      db,
      `UPDATE booking SET patient_id = ${String(first)}${
        state === 'arrived' ? `, visit_state = 'arrived', arrived_at = ${String(tehran(at))}` : ''
      } WHERE id = ${String(id)}`,
    )
    return id
  }
  const relink = (id: number) =>
    run(db, `UPDATE booking SET patient_id = ${String(second)} WHERE id = ${String(id)}`)
  const lines = (action: string) =>
    rows<{ patient_id: number | null; fields: string }>(
      db,
      `SELECT patient_id, fields FROM audit WHERE action = '${action}' ORDER BY id`,
    )
  const startOf = async (id: number) =>
    (
      await rows<{ starts_at: number }>(
        db,
        `SELECT starts_at FROM booking WHERE id = ${String(id)}`,
      )
    )
      .map((r) => r.starts_at)
      .at(0)
  return { ...beside, admin, assistant, db, first, second, visit, relink, lines, startOf }
}

const time = (id: number) => `/staff/bookings/${String(id)}/time/`
/** The hidden `was` of a page that showed the visit at 16:00 with doctor 1. */
const WAS = `${DAY}T16:00/1`
const problem = (calls: Parameters<typeof vm>[0]) =>
  (vm(calls, 'staff.move' as 'staffPortal.record') as unknown as { form: { problem: string } }).form
    .problem

describe('bug cr-11-sit5-pen-01: two moves of one visit sent together', () => {
  it('the other move is saved first: 409 moved, nothing written, one true history line', async () => {
    const s = await setUp()
    const id = await s.visit(`${DAY}T16:00`)
    s.beforeNextBatch(async () => {
      expect((await s.admin.post(time(id), { slot: `${DAY}T16:15`, was: WAS })).statusCode).toBe(
        303,
      )
    })
    const res = await s.assistant.post(time(id), { slot: `${DAY}T16:30`, was: WAS })
    expect(s.ran()).toBe(true)
    expect(res.statusCode).toBe(409)
    expect(problem(s.assistant.calls)).toBe('moved')
    expect(await s.startOf(id)).toBe(tehran(`${DAY}T16:15`))
    expect(await s.lines('booking_move')).toEqual([
      {
        patient_id: s.first,
        fields: `starts_at,day=${DAY},hours=16:00-16:15,doctor=1,day=${DAY},hours=16:15-16:30,doctor=1`,
      },
    ])
  })

  it('both at once: one 303 and one 409, one line', async () => {
    const s = await setUp()
    const id = await s.visit(`${DAY}T16:00`)
    const both = await Promise.all([
      s.admin.post(time(id), { slot: `${DAY}T16:15`, was: WAS }),
      s.assistant.post(time(id), { slot: `${DAY}T16:30`, was: WAS }),
    ])
    expect(both.map((r) => r.statusCode).sort()).toEqual([303, 409])
    expect(await s.lines('booking_move')).toHaveLength(1)
  })
})

describe('bug cr-11-sit5-functional-2-02: a move page left open', () => {
  it('`was` of a time the visit no longer has: 409 moved, the choice kept, nothing written', async () => {
    const s = await setUp()
    const id = await s.visit(`${DAY}T16:00`)
    const was = `${DAY}T16:00/1`
    expect((await s.admin.post(time(id), { slot: `${DAY}T17:00`, was })).statusCode).toBe(303)
    const res = await s.assistant.post(time(id), { slot: `${DAY}T16:30`, was })
    expect(res.statusCode).toBe(409)
    expect(problem(s.assistant.calls)).toBe('moved')
    expect(vm(s.assistant.calls, 'staff.move' as 'staffPortal.record')).toMatchObject({
      form: { values: { slot: `${DAY}T16:30` } },
    })
    expect(await s.startOf(id)).toBe(tehran(`${DAY}T17:00`))
    expect(await s.lines('booking_move')).toHaveLength(1)
  })

  it('the chosen time is the one the other person gave: moved, not taken', async () => {
    const s = await setUp()
    const id = await s.visit(`${DAY}T16:00`)
    const was = `${DAY}T16:00/1`
    await s.admin.post(time(id), { slot: `${DAY}T17:00`, was })
    expect((await s.assistant.post(time(id), { slot: `${DAY}T17:00`, was })).statusCode).toBe(409)
    expect(problem(s.assistant.calls)).toBe('moved')
  })

  it.each([
    ['another doctor', `${DAY}T16:00/2`, 409],
    ['malformed', 'yesterday', 409],
    ['as the visit stands', `${DAY}T16:00/1`, 303],
    ['absent', null, 409],
    ['empty', '', 409],
  ])('`was` %s', async (_, was, status) => {
    const s = await setUp()
    const id = await s.visit(`${DAY}T16:00`)
    const res = await s.assistant.post(time(id), {
      slot: `${DAY}T16:30`,
      ...(was === null ? {} : { was }),
    })
    expect(res.statusCode).toBe(status)
    expect(await s.lines('booking_move')).toHaveLength(status === 303 ? 1 : 0)
  })
})

describe('bug cr-11-sit5-pen-01: a link changed beside another write of the visit', () => {
  type Setup = Awaited<ReturnType<typeof setUp>>
  const at = (id: number, action: string) => `/staff/bookings/${String(id)}/${action}/`
  it.each<[string, 'booked' | 'arrived', (s: Setup, id: number) => Promise<unknown>]>([
    [
      'payment_record',
      'arrived',
      (s, id) =>
        s.admin.post(at(id, 'payment'), { paid: 'paid', amount: '1000', pay_method: 'cash' }),
    ],
    ['fee_set', 'booked', (s, id) => s.admin.post(at(id, 'fee'), { fee: 'free', why: 'Sample' })],
    ['fee_clear', 'booked', (s, id) => s.admin.post(at(id, 'fee'), { fee: 'normal' })],
    ['booking_cancel', 'booked', (s, id) => s.admin.post(at(id, 'cancel'), { free: 'open' })],
    ['booking_confirm', 'booked', (s, id) => s.admin.post(at(id, 'confirm'), {})],
    [
      'booking_move',
      'booked',
      (s, id) => s.admin.post(time(id), { slot: `${DAY}T17:00`, was: WAS }),
    ],
    ['visit_check_in', 'booked', (s, id) => s.admin.post(at(id, 'check-in'), {})],
    ['visit_state', 'arrived', (s, id) => s.admin.post(at(id, 'state'), { state: 'in_exam' })],
    [
      'booking_edit',
      'booked',
      (s, id) =>
        s.admin.post(`/staff/bookings/${String(id)}/edit/`, {
          first: 'Sample',
          last: 'Edited',
          tel: '09120000011',
          child: 'no',
          note: '',
        }),
    ],
  ])(
    '%s: the line stands on the record the visit has at the write',
    async (action, state, send) => {
      const s = await setUp()
      const id = await s.visit(`${state === 'arrived' ? TODAY : DAY}T16:00`, state)
      // A fee to clear.
      if (action === 'fee_clear') {
        await s.admin.post(at(id, 'fee'), { fee: 'free', why: 'Sample' })
      }
      s.beforeNextBatch(() => s.relink(id))
      await send(s, id)
      expect(s.ran()).toBe(true)
      expect((await s.lines(action)).map((l) => l.patient_id)).toEqual([s.second])
    },
  )
})
