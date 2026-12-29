// cr-11-T107: opened days in the free times, and staff bookings 12 months ahead (openapi.yaml Q21,
// Q24; BA-145, BA-150; D59). Test data only. FIXED_NOW is Saturday 2026-12-12; the office works
// Saturday, Monday and Wednesday.
import { seconds } from '@clinic/backend/pure'
import type { StaffBookingData } from '@clinic/shared/core'
import { BODIES, FIXED_NOW, testConfig } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import type { D1Database } from '../src/bindings.js'
import { fixedSlot, gridFor, mainCal, staffBook } from '../src/diary/index.js'
import { count, lastVm, post } from './helpers/forms.js'
import {
  insertAccount,
  insertClosure,
  staffVm,
  staffWorker,
  tehran,
  signedIn,
} from './helpers/staff.js'
import { testWorker, useLocalD1, type TestWorker } from './helpers/worker.js'

const d1 = useLocalD1()
const NOW = seconds(FIXED_NOW)
const THURSDAY = '2026-12-17'
const times = (from: number, n: number) =>
  Array.from(
    { length: n },
    (_, i) => `${String(from + Math.floor(i / 4))}:${['00', '15', '30', '45'][i % 4] ?? ''}`,
  )

async function open(db: D1Database, date: string, opens: string, closes: string, doctor = 1) {
  const by =
    (await db.prepare('SELECT id FROM login LIMIT 1').first<{ id: number }>())?.id ??
    (await insertAccount(db, 'opener@example.com'))
  await db
    .prepare(
      `INSERT INTO opening (doctor_id, date, opens, closes, created_by, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, 0)`,
    )
    .bind(doctor, date, opens, closes, by)
    .run()
}

async function dayOf(t: TestWorker, date: string) {
  await t.app.inject({ url: '/booking/' })
  return lastVm(t.calls, 'booking')
    .weeks.flatMap((w) => w.days)
    .find((d) => d.date === date)
}

describe('cr-11-T107: an opened day (BA-145)', () => {
  it('a Thursday opened 10:00 to 12:00 offers eight times that day and no other Thursday', async () => {
    const t = await testWorker(d1())
    await open(t.db, THURSDAY, '10:00', '12:00')
    const day = await dayOf(t, THURSDAY)
    expect(day?.slots.map((s) => s.value)).toEqual(times(10, 8).map((h) => `${THURSDAY}T${h}`))
    expect(await dayOf(t, '2026-12-24')).toBeUndefined()
    const res = await post(t.app, '/booking/', { ...BODIES.booking, slot: `${THURSDAY}T10:15` })
    expect(res.statusCode).toBe(303)
  })

  it('when Thursday later joins the weekly hours, that day still offers the opening’s eight, each once', () => {
    const hours = mainCal(testConfig()).hours
    const weekly = {
      ...hours,
      spans: [...hours.spans, { day: 'thu' as const, opens: '16:00', closes: '19:30' }],
    }
    const openings = new Map([[THURSDAY, { opens: '10:00', closes: '12:00' }]])
    const grid = gridFor(weekly, THURSDAY, openings)
    expect(grid).toEqual(times(10, 8).map((h) => tehran(`${THURSDAY}T${h}`)))
    expect(gridFor(weekly, '2026-12-24', openings)).toHaveLength(14)
  })

  it('a closure over it wins', async () => {
    const t = await testWorker(d1())
    await open(t.db, THURSDAY, '10:00', '12:00')
    const by = await insertAccount(t.db, 'closer@example.com')
    await insertClosure(t.db, {
      starts_at: tehran(`${THURSDAY}T00:00`),
      ends_at: tehran(`${THURSDAY}T23:59`),
      note: '',
      created_by: by,
      created_at: NOW,
    })
    expect((await dayOf(t, THURSDAY))?.state).toBe('closed')
    const res = await post(t.app, '/booking/', { ...BODIES.booking, slot: `${THURSDAY}T10:00` })
    expect(res.statusCode).toBe(409)
  })

  it('the staff’s day page shows the opened times as free', async () => {
    const t = await staffWorker(d1())
    await open(t.db, THURSDAY, '10:00', '12:00')
    const s = await signedIn(t)
    await s.get(`/staff/day/${THURSDAY}/`)
    const day = staffVm(s.calls, 'staff.day')
    expect(day.officeDay).toBe(true)
    expect(day.rows.filter((r) => r.kind === 'free')).toHaveLength(8)
  })
})

describe('cr-11-T107: how far ahead (BA-150)', () => {
  const data = (slot: string) =>
    ({
      slot,
      name: 'Sample Person',
      person: null,
      phone: { e164: '+989120000011', iran: true },
      child: false,
      age: null,
      reason: 'eyelids' as const,
      note: '',
      requestId: null,
    }) as unknown as StaffBookingData
  // A Monday more than 100 days ahead, the last Saturday within 12 months, and one after them.
  const FAR = '2027-03-29T16:00'
  const LAST = '2027-12-11T16:00'
  const BEYOND = '2027-12-13T16:00'

  it('a patient’s time on day 46 is refused', async () => {
    const t = await testWorker(d1())
    // 2027-01-27 is a Wednesday, 46 days after FIXED_NOW.
    const res = await post(t.app, '/booking/', { ...BODIES.booking, slot: '2027-01-27T16:00' })
    expect(res.statusCode).toBe(409)
    expect(await count(t.db, 'booking')).toBe(0)
  })

  it('a staff visit 100 days and 12 months ahead is stored; one after 12 months is refused', async () => {
    const t = await testWorker(d1())
    const config = testConfig()
    for (const slot of [FAR, LAST]) {
      expect((await staffBook(t.db, config, NOW, data(slot))).kind, slot).toBe('booked')
    }
    expect((await staffBook(t.db, config, NOW, data(BEYOND))).kind).toBe('taken')
    const [date, time] = ['2027-12-13', '16:00']
    expect((await fixedSlot(t.db, config, NOW, date, time)).kind).toBe('none')
    expect((await fixedSlot(t.db, config, NOW, '2027-03-29', '16:15')).kind).toBe('free')
  })
})

describe('cr-11 (1.27.5, Q21): an optometrist is booked online with hours or an opened day', () => {
  const routine = async (t: TestWorker) => {
    await t.app.inject({ url: '/booking/routine/' })
    return lastVm(t.calls, 'booking')
  }
  const optometrist = async (db: D1Database) => {
    const made = await db
      .prepare(
        `INSERT INTO doctor (title, name_fa, name_en, active, created_at)
         VALUES ('optometrist', 'بینایی‌سنج نمونه', 'Sample Optometrist', 1, 0) RETURNING id`,
      )
      .first<{ id: number }>()
    return made?.id ?? 0
  }
  const values = async (t: TestWorker) =>
    (await routine(t)).weeks.flatMap((w) => w.days).flatMap((d) => d.slots.map((s) => s.value))

  it('with neither, no times: the office’s number; an opening past the window does not count', async () => {
    const t = await testWorker(d1())
    const id = await optometrist(t.db)
    expect(await values(t)).toEqual([])
    await open(t.db, '2027-06-03', '10:00', '12:00', id)
    await open(t.db, '2026-12-10', '10:00', '12:00', id)
    expect(await values(t)).toEqual([])
  })

  it('with only an opened day, that day’s times are offered', async () => {
    const t = await testWorker(d1())
    const id = await optometrist(t.db)
    await open(t.db, THURSDAY, '10:00', '11:00', id)
    const offered = await values(t)
    expect(offered.length).toBeGreaterThan(0)
    expect(offered.every((v) => v.startsWith(`${THURSDAY}T10:`))).toBe(true)
  })

  it('with weekly hours, the weekly times are offered', async () => {
    const t = await testWorker(d1())
    const id = await optometrist(t.db)
    await t.db
      .prepare(
        `INSERT INTO doctor_hours (doctor_id, weekday, opens, closes, slot_minutes)
         VALUES (?1, 'thu', '09:00', '10:00', 15)`,
      )
      .bind(id)
      .run()
    expect((await values(t)).slice(0, 2)).toEqual([`${THURSDAY}T09:00`, `${THURSDAY}T09:15`])
  })
})
