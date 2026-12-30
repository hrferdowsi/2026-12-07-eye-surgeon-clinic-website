// cr-11-T112: visits whose time must change (openapi.yaml Q22; R33b, BA-146). Test data only.
import { paths } from '@clinic/shared/core'
import { describe, expect, it } from 'vitest'
import { mustChangeFor } from '../src/diary/index.js'
import { lastVm, post, rows, run } from './helpers/forms.js'
import { insertPatient, link, NOW, portalAs, vm } from './helpers/portal.js'
import { bookingRow } from './helpers/rows.js'
import { insertBooking, staffVm, tehran } from './helpers/staff.js'
import { useLocalD1, type Injected } from './helpers/worker.js'

const d1 = useLocalD1()
const MON = '2026-12-14'
const TUE = '2026-12-15'
const PATH = '/staff/closures/'

type Signed = Awaited<ReturnType<typeof portalAs>>

const days = (s: Signed) => staffVm(s.calls, 'staff.days')
const summary = (s: Signed) => mustChangeFor(s.db, 'assistant', NOW)

const visit = (s: Signed, at: string) => insertBooking(s.db, bookingRow(tehran(at)))

const closureOf = async (s: Signed, who: 'office' | 'doctor'): Promise<number> => {
  const [row] = await rows<{ id: number }>(
    s.db,
    `SELECT id FROM closure WHERE doctor_id IS ${who === 'office' ? 'NULL' : '1'} ORDER BY id`,
  )
  return row?.id ?? 0
}

const marks = (s: Signed) =>
  rows<{ id: number; closure_id: number | null }>(
    s.db,
    'SELECT id, closure_id FROM booking ORDER BY id',
  )

/** (1.27.8) What the question's hidden field holds when it listed every visit. */
const shown = async (s: Signed): Promise<string> =>
  (await rows<{ id: number }>(s.db, 'SELECT id FROM booking')).map((b) => b.id).join(',')

/** Opens the page a POST sent to, and says what the Worker logged when it did not draw it. */
async function follow(s: Signed, res: Injected): Promise<void> {
  expect(res.statusCode, s.logs.join('\n')).toBe(303)
  const page = await s.get(String(res.headers.location))
  expect(page.statusCode, s.logs.join('\n')).toBe(200)
}

async function reopen(s: Signed, id: number): Promise<void> {
  await follow(s, await s.post(`${PATH}${String(id)}/reopen/`))
}

describe('cr-11-T112: the question on closing (BA-146)', () => {
  it('no answer is 422 with the visits and nothing stored; "yes" marks nothing', async () => {
    const s = await portalAs(d1(), 'assistant')
    const a = await visit(s, `${MON}T16:00`)
    const b = await visit(s, `${MON}T16:15`)
    const refused = await s.post(PATH, { date: MON, span: 'day', note: 'Sample' })
    expect(refused.statusCode).toBe(422)
    expect(staffVm(s.calls, 'staff.closeDay')).toMatchObject({
      visits: [{ id: a }, { id: b }],
      form: {
        values: { date: MON, span: 'day', note: 'Sample', doctor: '' },
        errors: [{ field: 'stand', code: 'choose' }],
      },
    })
    expect(await rows(s.db, 'SELECT id FROM closure')).toHaveLength(0)
    expect(await rows(s.db, "SELECT id FROM audit WHERE action = 'closure_create'")).toHaveLength(0)

    expect(
      (await s.post(PATH, { date: MON, span: 'day', stand: 'yes', visits_shown: await shown(s) }))
        .statusCode,
    ).toBe(303)
    expect((await marks(s)).map((m) => m.closure_id)).toEqual([null, null])
    expect(await summary(s)).toBeNull()
  })

  it('"no" marks every booked visit inside, each with the closure of its day, and no other', async () => {
    const s = await portalAs(d1(), 'assistant')
    const a = await visit(s, `${MON}T16:00`)
    const b = await visit(s, `${TUE}T16:00`)
    const later = await visit(s, `${TUE}T17:00`)
    const res = await s.post(PATH, {
      date: MON,
      to_date: TUE,
      span: 'day',
      stand: 'no',
      visits_shown: await shown(s),
    })
    expect(res.statusCode, s.logs.join('\n')).toBe(303)
    const made = await rows<{ id: number }>(s.db, 'SELECT id FROM closure ORDER BY starts_at')
    expect(await marks(s)).toEqual([
      { id: a, closure_id: made[0]?.id },
      { id: b, closure_id: made[1]?.id },
      { id: later, closure_id: made[1]?.id },
    ])
    expect(await summary(s)).toEqual({ count: 3, first: MON })
    await follow(s, res)
    expect(days(s).days.find((d) => d.date === TUE)?.mustChange).toBe(2)
    // Nothing is cancelled or moved.
    expect(await rows(s.db, "SELECT id FROM booking WHERE status = 'booked'")).toHaveLength(3)

    // One day of the run reopened clears that day only (BA-145).
    await reopen(s, made[1]?.id ?? 0)
    expect((await marks(s)).map((m) => m.closure_id)).toEqual([made[0]?.id, null, null])
    expect(await summary(s)).toEqual({ count: 1, first: MON })

    await run(s.db, `UPDATE booking SET status = 'cancelled' WHERE id = ${String(a)}`)
    expect(await summary(s)).toBeNull()
  })

  it('a close of some hours marks only the visits inside them', async () => {
    const s = await portalAs(d1(), 'assistant')
    await visit(s, `${MON}T16:00`)
    await visit(s, `${MON}T18:00`)
    await s.post(PATH, {
      date: MON,
      span: 'hours',
      from: '17:30',
      to: '19:00',
      doctor: '1',
      stand: 'no',
      visits_shown: await shown(s),
    })
    expect((await marks(s)).map((m) => m.closure_id !== null)).toEqual([false, true])
  })

  it('a patient who has arrived is not marked and not counted', async () => {
    const s = await portalAs(d1(), 'assistant')
    const a = await visit(s, `${MON}T16:00`)
    await visit(s, `${MON}T16:15`)
    await run(s.db, `UPDATE booking SET visit_state = 'arrived' WHERE id = ${String(a)}`)
    await s.post(PATH, { date: MON, span: 'day', stand: 'no', visits_shown: await shown(s) })
    expect((await marks(s)).map((m) => m.closure_id !== null)).toEqual([false, true])
    await run(s.db, "UPDATE booking SET visit_state = 'arrived'")
    expect(await summary(s)).toBeNull()
    await s.get(`${PATH}${MON}/office/`)
    expect(days(s).days.find((d) => d.date === MON)?.mustChange).toBe(0)
  })

  it('a doctor who may not close the calendar is 403 and marks nothing', async () => {
    const s = await portalAs(d1(), 'doctor')
    await visit(s, `${MON}T16:00`)
    const res = await s.post(PATH, { date: MON, span: 'day', doctor: '1' })
    expect(res.statusCode).toBe(403)
  })

  it('the home count is for the admin and assistants only, from today on', async () => {
    const s = await portalAs(d1(), 'assistant')
    await visit(s, `${MON}T16:00`)
    await s.post(PATH, { date: MON, span: 'day', stand: 'no', visits_shown: await shown(s) })
    expect(await mustChangeFor(s.db, 'admin', NOW)).toEqual({ count: 1, first: MON })
    expect(await mustChangeFor(s.db, 'doctor', NOW)).toBeNull()
    expect(await mustChangeFor(s.db, 'patient', NOW)).toBeNull()
    expect(await mustChangeFor(s.db, 'assistant', tehran(`${TUE}T09:00`))).toBeNull()
  })
})

describe('cr-11-T112: a mark stays while another closure covers the visit (Q22)', () => {
  for (const first of ['office', 'doctor'] as const) {
    for (const stand of ['no', 'yes'] as const) {
      it(`reopening the ${first} first, the second close answered "${stand}"`, async () => {
        const s = await portalAs(d1(), 'assistant')
        await visit(s, `${MON}T16:00`)
        await s.post(PATH, { date: MON, span: 'day', stand: 'no', visits_shown: await shown(s) })
        await s.post(PATH, {
          date: MON,
          span: 'day',
          doctor: '1',
          stand,
          visits_shown: await shown(s),
        })
        const second = first === 'office' ? 'doctor' : 'office'

        await reopen(s, await closureOf(s, first))
        expect((await marks(s))[0]?.closure_id).toBe(await closureOf(s, second))
        expect(await summary(s)).toEqual({ count: 1, first: MON })
        expect(days(s).days.find((d) => d.date === MON)?.mustChange).toBe(1)
        expect(days(s).stillClosed).toEqual({
          doctor: second === 'office' ? null : (expect.objectContaining({ id: 1 }) as unknown),
          hours: null,
        })

        await reopen(s, await closureOf(s, second))
        expect((await marks(s))[0]?.closure_id).toBeNull()
        expect(await summary(s)).toBeNull()
        expect(days(s).stillClosed).toBeNull()
      })
    }
  }
})

describe('cr-11-T112: what the patient is told (BA-146)', () => {
  it('the check page, the confirmation and the portal say so; the calendar file is unchanged', async () => {
    const s = await portalAs(d1(), 'assistant')
    const patient = await portalAs(d1(), 'patient', s)
    const id = await visit(s, `${MON}T16:00`)
    const [b] = await rows<{ view_key: string; reference: string; phone: string }>(
      s.db,
      'SELECT view_key, reference, phone FROM booking',
    )
    if (b === undefined) throw new Error('no booking')
    const record = await insertPatient(s.db, {
      number: '1000001',
      first: 'Sample',
      last: 'Person',
      key: 'sample person',
    })
    await link(s.db, patient.loginId, record)
    await run(s.db, `UPDATE booking SET patient_id = ${String(record)} WHERE id = ${String(id)}`)

    const ics = () => s.app.inject({ method: 'GET', url: paths.visitIcs('fa', b.view_key) })
    const before = await ics()
    const seen = async () => {
      await post(s.app, paths.check('fa'), { ref: b.reference, tel: b.phone })
      const check = lastVm(s.calls, 'check')
      if (check.step === 'form') throw new Error('not found')
      await s.app.inject({ method: 'GET', url: paths.bookingDone('fa', b.view_key) })
      await patient.get('/portal/visits/')
      await patient.get('/portal/')
      return [
        check.ticket.mustChange,
        lastVm(s.calls, 'ticket').mustChange,
        vm(s.calls, 'portal.visits').upcoming[0]?.mustChange,
        vm(s.calls, 'portal.home').next?.mustChange,
      ]
    }
    expect(await seen()).toEqual([false, false, false, false])
    await s.post(PATH, { date: MON, span: 'day', stand: 'no', visits_shown: await shown(s) })
    expect(await seen()).toEqual([true, true, true, true])
    const after = await ics()
    expect(after.body).toBe(before.body)
    await reopen(s, await closureOf(s, 'office'))
    expect(await seen()).toEqual([false, false, false, false])
  })
})

describe('cr-11-T112: the reads and writes of the marks are indexed', () => {
  it('the home count, the marks and their passing on read booking_closure', async () => {
    const s = await portalAs(d1(), 'assistant')
    const plan = async (sql: string) =>
      (await rows<{ detail: string }>(s.db, `EXPLAIN QUERY PLAN ${sql}`))
        .map((r) => r.detail)
        .join(' | ')
    const marked = `closure_id IS NOT NULL AND status = 'booked' AND visit_state IS NULL`
    for (const sql of [
      `SELECT count(*), min(starts_at) FROM booking INDEXED BY booking_closure WHERE ${marked} AND starts_at >= 0`,
      `SELECT id, closure_id FROM booking WHERE ${marked}`,
      'UPDATE booking SET closure_id = NULL WHERE closure_id = 1',
    ]) {
      expect(await plan(sql), sql).toContain('booking_closure')
    }
  })
})

describe('cr-11-T159: `mustChange` on the staff rows (Q22, BA-146)', () => {
  it('true for a marked, booked visit not arrived; false once arrived, seen, cancelled or without the mark', async () => {
    const s = await portalAs(d1(), 'assistant')
    const marked = await visit(s, `${MON}T16:00`)
    const arrived = await visit(s, `${MON}T16:15`)
    const seen = await visit(s, `${MON}T16:30`)
    const cancelled = await visit(s, `${MON}T16:45`)
    expect(
      (await s.post(PATH, { date: MON, span: 'day', stand: 'no', visits_shown: await shown(s) }))
        .statusCode,
    ).toBe(303)
    const free = await visit(s, `${TUE}T16:00`)
    await run(s.db, `UPDATE booking SET visit_state = 'arrived' WHERE id = ${String(arrived)}`)
    await run(s.db, `UPDATE booking SET visit_state = 'seen' WHERE id = ${String(seen)}`)
    await run(
      s.db,
      `UPDATE booking SET status = 'cancelled', cancelled_by = 'staff', cancelled_at = 1
       WHERE id = ${String(cancelled)}`,
    )
    const flags = async (date: string) => {
      await s.get(`/staff/day/${date}/`)
      return staffVm(s.calls, 'staff.day')
        .rows.flatMap((r) => ('booking' in r ? [r.booking] : []))
        .map((b) => [b.id, b.mustChange])
    }
    expect(await flags(MON)).toEqual([
      [marked, true],
      [arrived, false],
      [seen, false],
      [cancelled, false],
    ])
    expect(await flags(TUE)).toEqual([[free, false]])
  })
})
