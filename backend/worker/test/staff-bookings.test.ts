// The office's own bookings (cr-11-T158, T115; openapi.yaml Q21 and Q24). Test data only.
import { NAMES, PHONES } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { row, rows, run } from './helpers/forms.js'
import { portalAs } from './helpers/portal.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()

/** The Saturday after FIXED_NOW: an office day of doctor 1. */
const SATURDAY = '2026-12-19'
const TIME = `${SATURDAY}T16:00`

const booking = (doctor: string, slot = TIME) => ({
  slot,
  name: NAMES.fa,
  tel: PHONES.mobile,
  child: 'no',
  reason: 'eyelids',
  doctor,
})

type Signed = Awaited<ReturnType<typeof portalAs>>

/** An assistant, and a second doctor with Saturday hours that hold `TIME`. */
async function setUp() {
  const s = await portalAs(d1(), 'assistant')
  const made = await s.db
    .prepare(
      `INSERT INTO doctor (title, name_fa, name_en, active, created_at)
       VALUES ('optometrist', 'Sample نمونه', 'Sample', 1, 0) RETURNING id`,
    )
    .first<{ id: number }>()
  if (made === null) throw new Error('doctor not stored')
  await run(
    s.db,
    `INSERT INTO doctor_hours (doctor_id, weekday, opens, closes, slot_minutes)
     VALUES (${String(made.id)}, 'sat', '16:00', '17:00', 15)`,
  )
  return { s, other: String(made.id) }
}

const newest = async (s: Signed): Promise<number> =>
  (await row<{ id: number }>(s.db, 'SELECT max(id) AS id FROM booking'))?.id ?? 0

async function book(s: Signed, doctor: string): Promise<number> {
  expect((await s.post('/staff/bookings/', booking(doctor))).statusCode).toBe(303)
  return newest(s)
}

const cancel = (s: Signed, id: number, free: string) =>
  s.post(`/staff/bookings/${String(id)}/cancel/`, free === '' ? {} : { free })

describe('cr-11-T158: the time kept closed after a cancel is that doctor’s only (Q21, R68)', () => {
  it.each(['optometrist', 'doctor 1'])(
    'cancelling a visit of %s with free=closed leaves the other one’s same time bookable',
    async (whose) => {
      const { s, other } = await setUp()
      const [own, spared] = whose === 'optometrist' ? [other, '1'] : ['1', other]
      const id = await book(s, own)
      expect((await cancel(s, id, 'closed')).statusCode).toBe(303)

      expect(await rows(s.db, 'SELECT doctor_id FROM closure')).toEqual([
        { doctor_id: Number(own) },
      ])
      expect(await row(s.db, "SELECT fields FROM audit WHERE action = 'closure_create'")).toEqual({
        fields: `day=${SATURDAY},hours=16:00-16:15,doctor=${own}`,
      })
      expect((await s.post('/staff/bookings/', booking(own))).statusCode).toBe(409)
      expect((await s.post('/staff/bookings/', booking(spared))).statusCode).toBe(303)
    },
  )

  it('free=open writes no closure; without a choice it is 422 and the visit stays', async () => {
    const { s, other } = await setUp()
    const id = await book(s, other)
    expect((await cancel(s, id, '')).statusCode).toBe(422)
    expect(await row(s.db, 'SELECT status FROM booking')).toEqual({ status: 'booked' })
    expect((await cancel(s, id, 'open')).statusCode).toBe(303)
    expect(await rows(s.db, 'SELECT id FROM closure')).toEqual([])
    expect((await s.post('/staff/bookings/', booking(other))).statusCode).toBe(303)
  })
})
