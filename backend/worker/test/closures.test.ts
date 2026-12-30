// Ported from backend/test/closures.test.ts (cr-7-T4): closing a day or hours, the list with the
// bookings inside, reopening (R33, criterion 7; cr-11-T108), through the Worker on local D1.
import { BODIES, NAMES, PHONES, SLOT } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { count, lastVm, post, row, rows } from './helpers/forms.js'
import { bookingRow } from './helpers/rows.js'
import { insertBooking, staffTest as staffOn, staffVm, tehran } from './helpers/staff.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()
const staffTest = () => staffOn(d1())

const MONDAY = '2026-12-14'
const SLOT_START = tehran(SLOT)
const staffBooking = {
  slot: SLOT,
  name: NAMES.fa2,
  tel: PHONES.landlineLocal,
  child: 'no',
  reason: 'orbit',
}

describe('closures (R33, criterion 7)', () => {
  it('R33, criterion 7: a closed time cannot be booked by a patient or by staff; reopening frees it', async () => {
    const s = await staffTest()
    const res = await s.post('/staff/closures/', { date: MONDAY, span: 'day', note: 'away' })
    expect(res.statusCode).toBe(303)
    expect(res.headers.location).toBe(`/staff/closures/${MONDAY}/office/`)
    expect(await row(s.db, 'SELECT starts_at, ends_at, note, created_by FROM closure')).toEqual({
      starts_at: tehran(`${MONDAY}T00:00`),
      ends_at: tehran(`${MONDAY}T00:00`) + 86_400,
      note: 'away',
      created_by: s.accountId,
    })
    await s.app.inject({ url: '/booking/' })
    const day = lastVm(s.calls, 'booking')
      .weeks.flatMap((w) => w.days)
      .find((d) => d.date === MONDAY)
    expect(day?.state).toBe('closed')
    expect((await post(s.app, '/booking/', BODIES.booking)).statusCode).toBe(409)
    expect((await s.post('/staff/bookings/', staffBooking)).statusCode).toBe(409)
    expect((await s.get(`/staff/bookings/new/${MONDAY}/1615/`)).statusCode).toBe(200)
    expect(staffVm(s.calls, 'staff.bookingForm')).toMatchObject({
      fixedSlot: null,
      choices: [],
      form: { problem: 'taken' },
    })
    expect(await count(s.db, 'booking')).toBe(0)

    await s.get('/staff/closures/')
    const id = staffVm(s.calls, 'staff.days').closures[0]?.days[0]?.id ?? 0
    const reopened = await s.post(`/staff/closures/${String(id)}/reopen/`)
    expect(reopened.statusCode).toBe(303)
    expect(reopened.headers.location).toBe(`/staff/closures/${MONDAY}/office/`)
    expect((await post(s.app, '/booking/', BODIES.booking)).statusCode).toBe(303)
    expect((await s.post(`/staff/closures/${String(id)}/reopen/`)).statusCode).toBe(404)
    expect((await s.get(`/staff/closures/${String(id)}/reopen/`)).headers.location).toBe(
      '/staff/closures/',
    )
  })

  it('R33: closing a span that holds bookings cancels none, and the closure lists them', async () => {
    const s = await staffTest()
    const inside = await insertBooking(s.db, bookingRow(SLOT_START))
    await insertBooking(s.db, bookingRow(tehran(`${MONDAY}T18:00`)))
    const res = await s.post('/staff/closures/', {
      date: '۲۰۲۶-۱۲-۱۴',
      span: 'hours',
      from: '۱۶:۰۰',
      to: '17:00',
      // (cr-11-T112, Q22) A booked visit stands inside: the question must be answered.
      stand: 'yes',
      visits_shown: String(inside),
    })
    expect(res.statusCode).toBe(303)
    expect(await row(s.db, "SELECT count(*) AS n FROM booking WHERE status = 'booked'")).toEqual({
      n: 2,
    })
    await s.post('/staff/closures/', { date: '2026-12-16', span: 'day' })
    await s.get('/staff/closures/')
    const vm = staffVm(s.calls, 'staff.days')
    expect(vm.closures.map((c) => [c.from, c.hours])).toEqual([
      [MONDAY, { from: '2026-12-14T12:30:00Z', to: '2026-12-14T13:30:00Z' }],
      ['2026-12-16', null],
    ])
    expect(vm.days.find((d) => d.date === MONDAY)).toMatchObject({
      state: 'part_closed',
      closedBy: 'office',
      visits: 2,
    })
    expect(inside).toBeGreaterThan(0)
    // The day list shows the booking in its place and closed rows for the rest of the span.
    await s.get(`/staff/day/${MONDAY}/`)
    expect(
      staffVm(s.calls, 'staff.day')
        .rows.slice(0, 5)
        .map((r) => r.kind),
    ).toEqual(['closed', 'booking', 'closed', 'closed', 'free'])
  })

  it('R33: a past day, `to` not after `from`, a missing time or an over-long note answer 422', async () => {
    const s = await staffTest()
    const cases: [Record<string, string>, { field: string; code: string }[]][] = [
      [{ date: '2026-12-11', span: 'day' }, [{ field: 'date', code: 'invalid' }]],
      [
        { date: MONDAY, span: 'hours', from: '17:00', to: '16:00' },
        [{ field: 'to', code: 'invalid' }],
      ],
      [{ date: MONDAY, span: 'hours', to: '16:00' }, [{ field: 'from', code: 'required' }]],
      [
        { date: MONDAY, span: 'hours', from: '24:00', to: '25:00' },
        [
          { field: 'from', code: 'invalid' },
          { field: 'to', code: 'invalid' },
        ],
      ],
      [{ date: MONDAY, span: 'week' }, [{ field: 'span', code: 'invalid' }]],
      [{ date: MONDAY, span: 'day', note: 'x'.repeat(121) }, [{ field: 'note', code: 'too_long' }]],
    ]
    for (const [body, errors] of cases) {
      const res = await s.post('/staff/closures/', body)
      expect(res.statusCode, JSON.stringify(body)).toBe(422)
      expect(staffVm(s.calls, 'staff.closeDay').form.errors).toEqual(errors)
    }
    expect(await row(s.db, 'SELECT count(*) AS n FROM closure')).toEqual({ n: 0 })
    // Today is allowed.
    expect((await s.post('/staff/closures/', { date: '2026-12-12', span: 'day' })).statusCode).toBe(
      303,
    )
  })

  it('Q22 (1.27.8): a visit booked between the page and the button closes nothing and is shown', async () => {
    const s = await staffTest()
    const page = `/staff/closures/${MONDAY}/office/close/`
    expect((await s.get(page)).statusCode).toBe(200)
    expect(staffVm(s.calls, 'staff.closeDay')).toMatchObject({ today: '2026-12-12', visits: [] })

    const late = await insertBooking(s.db, bookingRow(SLOT_START))
    for (const stand of ['yes', 'no']) {
      const res = await s.post('/staff/closures/', {
        date: MONDAY,
        span: 'day',
        note: 'Sample',
        stand,
        visits_shown: '',
      })
      expect(res.statusCode, stand).toBe(422)
      expect(staffVm(s.calls, 'staff.closeDay')).toMatchObject({
        visits: [{ id: late }],
        form: {
          values: { date: MONDAY, note: 'Sample', stand: '' },
          errors: [{ field: 'stand', code: 'choose' }],
        },
      })
    }
    expect(await rows(s.db, 'SELECT id FROM closure')).toEqual([])
    expect(await rows(s.db, "SELECT id FROM audit WHERE action = 'closure_create'")).toEqual([])
    expect(await row(s.db, 'SELECT closure_id FROM booking')).toEqual({ closure_id: null })
  })

  it('Q22 (1.27.8): every visit inside must be among those shown; a gone or garbled id does no harm', async () => {
    const s = await staffTest()
    const first = await insertBooking(s.db, bookingRow(SLOT_START))
    const second = await insertBooking(s.db, bookingRow(tehran(`${MONDAY}T18:00`)))
    const close = (shown?: string) =>
      s.post('/staff/closures/', {
        date: MONDAY,
        span: 'day',
        stand: 'no',
        ...(shown === undefined ? {} : { visits_shown: shown }),
      })
    // Absent: read as none shown.
    for (const shown of [undefined, String(first), `${String(first)}x,${String(second)}`]) {
      expect((await close(shown)).statusCode, String(shown)).toBe(422)
    }
    expect(await rows(s.db, 'SELECT id FROM closure')).toEqual([])
    // One more id than stands inside: a visit that went away meanwhile.
    expect((await close(`${String(first)},${String(second)},999999`)).statusCode).toBe(303)
    expect(await rows(s.db, 'SELECT id FROM booking WHERE closure_id IS NOT NULL')).toHaveLength(2)
  })

  it('1.27.8: the form to open a day starts its list of days at today', async () => {
    const s = await staffTest()
    expect((await s.get(`/staff/closures/2026-12-18/office/open/`)).statusCode).toBe(200)
    expect(staffVm(s.calls, 'staff.openDay').today).toBe('2026-12-12')
  })
})

describe('cr-11-sit2-functional-03: a closed day says whose closure it is (MK-93)', () => {
  const DOCTOR_ONLY = '2026-12-14'
  const OFFICE_ONLY = '2026-12-16'
  const BOTH = '2026-12-19'

  it('the public page: a doctor’s closure says doctor; the office’s, or both, say office', async () => {
    const s = await staffTest()
    const close = (date: string, from: string, to: string, doctorId: number | null) =>
      s.db
        .prepare(
          'INSERT INTO closure (starts_at, ends_at, created_at, doctor_id) VALUES (?1, ?2, 0, ?3)',
        )
        .bind(tehran(`${date}T${from}`), tehran(`${date}T${to}`), doctorId)
        .run()
    await close(DOCTOR_ONLY, '00:00', '23:59', 1)
    await close(OFFICE_ONLY, '00:00', '23:59', null)
    await close(BOTH, '00:00', '23:59', 1)
    await close(BOTH, '00:00', '23:59', null)

    await s.app.inject({ url: '/booking/' })
    const days = lastVm(s.calls, 'booking').weeks.flatMap((w) => w.days)
    const closed = days.filter((d) => d.state === 'closed').map((d) => [d.date, d.closedBy])
    expect(closed).toEqual([
      [DOCTOR_ONLY, 'doctor'],
      [OFFICE_ONLY, 'office'],
      [BOTH, 'office'],
    ])
    expect(days.filter((d) => d.state !== 'closed').every((d) => d.closedBy === undefined)).toBe(
      true,
    )
  })
})
