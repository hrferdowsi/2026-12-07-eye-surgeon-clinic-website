// cr-8-T18: the day for any date, check-in with linking or a new record, and visit states, through
// the fetch handler on local D1 (R69/BA-61, R70/BA-62, BA-63; openapi.yaml
// /{plang}/staff/day/{date}/{doctor}/, /{plang}/staff/day/go/, /{plang}/staff/bookings/{id}/...;
// P1 for the cr-7 staff paths under /en/; D36). Test data only: names marked نمونه or Sample,
// example.com emails, 0912 000 00xx phones.
import type {
  BookingRowPortalFields,
  BookingRowVM,
  StaffDayVM,
  StaffLinkVM,
  StaffNewPatientVM,
} from '@clinic/shared/core'
import { NAMES } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { visitStateStatement } from '../src/db/index.js'
import { count, row, rows } from './helpers/forms.js'
import { insertPatient, link, NOW, portalAs, PORTAL_HASH, vm } from './helpers/portal.js'
import { bookingRow } from './helpers/rows.js'
import { addRequest, insertAccount, insertBooking, staffVm, tehran } from './helpers/staff.js'
import { useLocalD1, type Rendered, type TestWorker } from './helpers/worker.js'

const d1 = useLocalD1()

type Row = BookingRowVM & BookingRowPortalFields

const bookingRows = (day: StaffDayVM): Row[] =>
  day.rows.flatMap((r) => (r.kind === 'booking' ? [r.booking as Row] : []))

/** The model of the last portal render `name`, for the views helpers/portal.ts does not list. */
function last(calls: Rendered[], name: string): unknown {
  const found = calls.filter((c) => c.name === name).at(-1)
  if (found === undefined) throw new Error(`nothing rendered with ${name}`)
  return found.vm
}

async function addDoctor(t: TestWorker): Promise<number> {
  const made = await t.db
    .prepare(
      `INSERT INTO doctor (title, name_fa, name_en, active, created_at)
       VALUES ('doctor', 'دکتر نمونه', 'Dr Sample', 1, 0) RETURNING id`,
    )
    .first<{ id: number }>()
  if (made === null) throw new Error('doctor not stored')
  return made.id
}

/** Moves the clock to `ms` with the session still fresh (R55 ends it after 12 hours). */
async function moveTo(t: TestWorker, ms: number): Promise<void> {
  t.setNow(ms)
  const at = Math.floor(ms / 1000)
  await t.db.prepare('UPDATE session SET created_at = ?1, last_seen_at = ?1').bind(at).run()
}

/** A booking at a Tehran time with any cr-8 columns set as they are. */
async function booking(
  t: TestWorker,
  slot: string,
  set: Record<string, string | number | null> = {},
  phone = '+989120000011',
): Promise<number> {
  // A booking of another doctor at a time doctor 1 holds is written a few seconds off first, so
  // the unique index (doctor_id, starts_at) holds while its doctor is set, then moved.
  const start = tehran(slot)
  const other = 'doctor_id' in set
  const id = await insertBooking(t.db, bookingRow(other ? start + 7 : start, { phone }))
  for (const [column, value] of Object.entries(set)) {
    // Column names are this test's own literals; the value is bound.
    await t.db.prepare(`UPDATE booking SET ${column} = ?1 WHERE id = ?2`).bind(value, id).run()
  }
  if (other) {
    await t.db
      .prepare('UPDATE booking SET starts_at = ?1, ends_at = ?2 WHERE id = ?3')
      .bind(start, start + 900, id)
      .run()
  }
  return id
}

describe('cr-8-T18: the day for any date and doctor (R69, BA-61)', () => {
  it('BA-61: yesterday, today and next month list that day’s bookings, for one doctor or all, with the six statuses, record or not linked, triage, referral, stage and payment fields', async () => {
    const s = await portalAs(d1(), 'doctor')
    const second = await addDoctor(s)
    const p = await insertPatient(s.db, {
      number: '2100001',
      first: 'سارا',
      last: 'نمونه',
      key: 'سارانمونه',
    })
    // Yesterday (a Friday, no office hours): a seen and a no-show visit.
    await booking(s, '2026-12-11T10:00', {
      patient_id: p,
      visit_state: 'seen',
      arrived_at: NOW - 90_000,
    })
    await booking(s, '2026-12-11T10:15', { visit_state: 'no_show' })
    // Today: booked, arrived, in examination, and a cancelled one; one on the second doctor.
    await booking(s, '2026-12-12T16:00', {
      surgery_hint: 'yes',
      referral_name: 'Dr Test',
      heard_from: 'doctor',
      patient_number_hint: '2100001',
    })
    await booking(s, '2026-12-12T16:15', { patient_id: p, visit_state: 'arrived', arrived_at: NOW })
    await booking(s, '2026-12-12T16:30', { patient_id: p, visit_state: 'in_exam', arrived_at: NOW })
    await booking(s, '2026-12-12T16:45', { status: 'cancelled', cancelled_by: 'staff' })
    await booking(s, '2026-12-12T16:00', { doctor_id: second }, '+989120000012')
    // Next month.
    await booking(s, '2027-01-16T17:00')

    expect((await s.get('/staff/day/2026-12-11/')).statusCode).toBe(200)
    const yesterday = bookingRows(staffVm(s.calls, 'staff.day'))
    expect(yesterday.map((r) => r.visitStatus)).toEqual(['seen', 'no_show'])
    expect(yesterday[0]?.patient).toMatchObject({ number: '2100001', stage: 'none' })
    expect(yesterday[1]?.patient).toBeNull()

    expect((await s.get('/staff/day/')).statusCode).toBe(200)
    const today = staffVm(s.calls, 'staff.day')
    expect(today.doctor).toBeNull()
    expect(today.doctors?.map((d) => d.id)).toEqual([1, second])
    const all = bookingRows(today)
    expect(all.map((r) => [r.doctor.id, r.visitStatus])).toEqual([
      [1, 'booked'],
      [second, 'booked'],
      [1, 'arrived'],
      [1, 'in_exam'],
      [1, 'cancelled'],
    ])
    expect(all[0]).toMatchObject({
      patient: null,
      surgeryHint: 'yes',
      referralName: 'Dr Test',
      patientNumberHint: '2100001',
      payment: null,
      fee: null,
      bookedBy: 'guest',
    })
    expect(all[2]?.arrivedAt).toBe(new Date(NOW * 1000).toISOString().replace('.000', ''))

    // One doctor: the second doctor's bookings only.
    expect((await s.get(`/staff/day/2026-12-12/${String(second)}/`)).statusCode).toBe(200)
    const one = staffVm(s.calls, 'staff.day')
    expect(one.doctor?.id).toBe(second)
    expect(bookingRows(one).map((r) => r.doctor.id)).toEqual([second])

    expect((await s.get('/en/staff/day/2027-01-16/1/')).statusCode).toBe(200)
    const later = staffVm(s.calls, 'staff.day')
    expect(bookingRows(later)).toHaveLength(1)
    expect(later.next).toBe('2027-01-17')
    expect(s.calls.at(-1)?.lang).toBe('en')

    // An unknown doctor is 404; a malformed date too.
    expect((await s.get('/staff/day/2026-12-12/999/')).statusCode).toBe(404)
    expect((await s.get('/staff/day/2026-13-01/1/')).statusCode).toBe(404)
  })

  it('openapi /staff/day/go/: Jalali on a Persian page, Gregorian on an English one, a doctor or all; no date is today; an impossible date is 422', async () => {
    const s = await portalAs(d1(), 'assistant')
    const second = await addDoctor(s)
    const fa = await s.post('/staff/day/go/', {
      year: '۱۴۰۵',
      month: '۱۰',
      day: '۱',
      doctor: 'all',
    })
    expect(fa.statusCode).toBe(303)
    expect(fa.headers.location).toBe('/staff/day/2026-12-22/')
    const en = await s.post('/en/staff/day/go/', {
      year: '2027',
      month: '1',
      day: '16',
      doctor: String(second),
    })
    expect(en.headers.location).toBe(`/en/staff/day/2027-01-16/${String(second)}/`)
    expect((await s.post('/staff/day/go/', {})).headers.location).toBe('/staff/day/2026-12-12/')
    expect(
      (await s.post('/staff/day/go/', { year: '2027', month: '2', day: '30' })).statusCode,
    ).toBe(422)
    // openapi 1.9.0: the 422 gives the form back with its field errors (StaffDayVM.form).
    const refused: [Record<string, string>, string[]][] = [
      [{ year: '2027', month: '2', day: '30' }, ['day']],
      [{ year: '2027', month: '13', day: '1' }, ['month']],
      [{ year: 'next', month: '1', day: '' }, ['year', 'day']],
    ]
    for (const [body, fields] of refused) {
      expect((await s.post('/en/staff/day/go/', body)).statusCode).toBe(422)
      const form = staffVm(s.calls, 'staff.day').form
      expect(form?.errors).toEqual(fields.map((field) => ({ field, code: 'invalid' })))
      expect(form?.values).toMatchObject(body)
    }
    expect((await s.get('/en/staff/day/go/')).headers.location).toBe('/en/staff/day/')
  })
})

describe('cr-8-T18: check-in links every visit (R70, BA-62, BA-63)', () => {
  it('R70 (bug cr-8-sit5-functional-1): a booking linked before its day stays booked with no arrival time, notice linked; on the day the ordinary check-in marks it arrived', async () => {
    const s = await portalAs(d1(), 'assistant')
    const p = await insertPatient(s.db, {
      number: '2200009',
      first: 'سارا',
      last: 'نمونه',
      key: 'سارانمونه',
    })
    // FIXED_NOW is Saturday 2026-12-12 in Tehran; the booking is on Monday 2026-12-14.
    const id = await booking(s, '2026-12-14T16:15')
    expect((await s.get(`/staff/bookings/${String(id)}/link/`)).statusCode).toBe(200)
    expect((last(s.calls, 'staffPortal.link') as StaffLinkVM).arrives).toBe(false)
    const linked = await s.post(`/staff/bookings/${String(id)}/link/`, { patient: String(p) })
    expect(linked.statusCode).toBe(303)
    expect(linked.headers.location).toBe('/staff/day/2026-12-14/')
    const state = `SELECT patient_id, visit_state, arrived_at FROM booking WHERE id = ${String(id)}`
    expect(await row(s.db, state)).toEqual({ patient_id: p, visit_state: null, arrived_at: null })
    expect(await rows(s.db, 'SELECT notice FROM staff_notice ORDER BY rowid DESC LIMIT 1')).toEqual(
      [{ notice: 'linked' }],
    )
    // On the day, the day list's ordinary check-in.
    await moveTo(s, Date.parse('2026-12-14T12:30:00Z'))
    expect((await s.post(`/staff/bookings/${String(id)}/check-in/`)).statusCode).toBe(303)
    expect(await row(s.db, state)).toMatchObject({ patient_id: p, visit_state: 'arrived' })
  })

  it('BA-143, Q23: an archived likely record is listed, marked, and cannot be linked (bug cr-11-sit3-functional-2-01)', async () => {
    const s = await portalAs(d1(), 'assistant')
    const old = await insertPatient(s.db, {
      number: '2200009',
      first: 'زهرا',
      last: 'نمونه‌پور',
      key: 'زهرانمونهپور',
      mobile: '+989120000001',
    })
    await s.db.prepare('UPDATE patient SET archived_at = 1 WHERE id = ?1').bind(old).run()
    const id = await booking(s, '2026-12-14T16:15', {}, '+989120000001')
    await s.get(`/staff/bookings/${String(id)}/link/`)
    const page = last(s.calls, 'staffPortal.link') as StaffLinkVM
    expect(page.likely).toMatchObject([{ id: old, archived: true }])
    const res = await s.post(`/staff/bookings/${String(id)}/link/`, { patient: String(old) })
    expect(res.statusCode).toBe(404)
    expect(await row(s.db, `SELECT patient_id FROM booking WHERE id = ${String(id)}`)).toEqual({
      patient_id: null,
    })
  })

  it('BA-62: checking in an unlinked booking made with 09120000001 lists that record first; linking sets arrived with the time; `seen` on an unlinked booking is refused, by page and directly', async () => {
    const s = await portalAs(d1(), 'assistant')
    const byName = await insertPatient(s.db, {
      number: '2200001',
      first: 'مریم',
      last: 'نمونه',
      key: 'مریمنمونه',
    })
    const byPhone = await insertPatient(s.db, {
      number: '2200002',
      first: 'زهرا',
      last: 'نمونه‌پور',
      key: 'زهرانمونهپور',
      mobile: '+989120000001',
    })
    const id = await booking(s, '2026-12-14T16:15', {}, '+989120000001')
    expect(await row(s.db, `SELECT name FROM booking WHERE id = ${String(id)}`)).toEqual({
      name: NAMES.fa,
    })

    // `seen` before linking: refused through the page (409) and by the statement itself.
    const seen = await s.post(`/staff/bookings/${String(id)}/state/`, { state: 'seen' })
    expect(seen.statusCode).toBe(409)
    expect(staffVm(s.calls, 'staff.day').problem).toBe('not_linked')
    const direct = await visitStateStatement(s.db, id, 'seen', NOW).run()
    expect(direct.meta.changes).toBe(0)
    expect(await row(s.db, `SELECT visit_state FROM booking WHERE id = ${String(id)}`)).toEqual({
      visit_state: null,
    })

    // (1.14.0, R70) On the booking's own day, linking also checks in.
    const onTheDay = Date.parse('2026-12-14T12:30:00Z')
    await moveTo(s, onTheDay)
    const checkIn = await s.post(`/staff/bookings/${String(id)}/check-in/`)
    expect(checkIn.statusCode).toBe(303)
    expect(checkIn.headers.location).toBe(`/staff/bookings/${String(id)}/link/`)
    expect((await s.get(String(checkIn.headers.location))).statusCode).toBe(200)
    const page = last(s.calls, 'staffPortal.link') as StaffLinkVM
    expect(page.arrives).toBe(true)
    expect(page.likely.map((p) => p.id)).toEqual([byPhone, byName])
    expect(page.likely[0]?.matched).toEqual(['tel'])
    expect(page.likely[1]?.matched).toEqual(['name'])
    expect(page.booking.visitStatus).toBe('booked')

    const linked = await s.post(`/staff/bookings/${String(id)}/link/`, { patient: String(byPhone) })
    expect(linked.statusCode).toBe(303)
    expect(linked.headers.location).toBe('/staff/day/2026-12-14/')
    expect(
      await row(
        s.db,
        `SELECT patient_id, visit_state, arrived_at FROM booking WHERE id = ${String(id)}`,
      ),
    ).toEqual({ patient_id: byPhone, visit_state: 'arrived', arrived_at: onTheDay / 1000 })
    expect(
      await rows(s.db, "SELECT action, patient_id FROM audit WHERE action LIKE 'visit_%'"),
    ).toEqual([{ action: 'visit_link', patient_id: byPhone }])
    // Linking again is 409 already_linked; checking in again 409; an unknown record 404.
    const again = await s.post(`/staff/bookings/${String(id)}/link/`, { patient: String(byName) })
    expect(again.statusCode).toBe(409)
    expect((last(s.calls, 'staffPortal.link') as StaffLinkVM).form.problem).toBe('already_linked')
    expect((await s.post(`/staff/bookings/${String(id)}/check-in/`)).statusCode).toBe(409)
    expect(staffVm(s.calls, 'staff.day').problem).toBe('already')
    const other = await booking(s, '2026-12-14T16:30')
    expect(
      (await s.post(`/staff/bookings/${String(other)}/link/`, { patient: '999999' })).statusCode,
    ).toBe(404)
    // Now seen is allowed: arrived, then in examination, then seen.
    expect(
      (await s.post(`/staff/bookings/${String(id)}/state/`, { state: 'in_exam' })).statusCode,
    ).toBe(303)
    expect(
      (await s.post(`/staff/bookings/${String(id)}/state/`, { state: 'seen' })).statusCode,
    ).toBe(303)
    expect(
      await row(s.db, `SELECT visit_state, seen_at FROM booking WHERE id = ${String(id)}`),
    ).toEqual({
      visit_state: 'seen',
      seen_at: onTheDay / 1000,
    })
  })

  it('R70: a linked booking checks in directly (arrived with the time); a cancelled one is 409', async () => {
    const s = await portalAs(d1(), 'admin')
    const p = await insertPatient(s.db, {
      number: '2300001',
      first: 'Sample',
      last: 'Linked',
      key: 'samplelinked',
    })
    const id = await booking(s, '2026-12-14T16:15', { patient_id: p })
    const res = await s.post(`/en/staff/bookings/${String(id)}/check-in/`, {
      back: '/en/staff/day/2026-12-14/1/',
    })
    expect(res.statusCode).toBe(303)
    expect(res.headers.location).toBe('/en/staff/day/2026-12-14/1/')
    expect(
      await row(s.db, `SELECT visit_state, arrived_at FROM booking WHERE id = ${String(id)}`),
    ).toEqual({
      visit_state: 'arrived',
      arrived_at: NOW,
    })
    // `back` that is not a day path is ignored (no open redirect).
    const cancelled = await booking(s, '2026-12-14T16:30', { patient_id: p, status: 'cancelled' })
    expect(
      (
        await s.post(`/staff/bookings/${String(cancelled)}/check-in/`, {
          back: 'https://example.com/',
        })
      ).statusCode,
    ).toBe(409)
    expect(staffVm(s.calls, 'staff.day').problem).toBe('not_booked')
  })

  it('BA-63: no match: the record is made from the booking (prefilled, similar step), a login made in the same batch shows its password once, the booking arrives', async () => {
    const s = await portalAs(d1(), 'assistant')
    // Today (FIXED_NOW is Saturday 2026-12-12 in Tehran): the desk new record also checks in.
    const id = await booking(s, '2026-12-12T16:15', {}, '+989120000013')
    expect((await s.get(`/staff/bookings/${String(id)}/new-patient/`)).statusCode).toBe(200)
    const form = vm(s.calls, 'staffPortal.newPatient')
    expect(form.form.values).toMatchObject({ first: 'مریم', last: 'نمونه', tel: '+989120000013' })
    expect(form.booking?.id).toBe(id)

    // A record with the same phone exists: the similar step first.
    await insertPatient(s.db, {
      number: '2400001',
      first: 'Other',
      last: 'Sample',
      key: 'othersample',
      mobile: '+989120000013',
    })
    const body = {
      first: 'مریم',
      last: 'نمونه',
      tel: '0912 000 0013',
      consent: 'on',
      login: 'new',
      form_token: 'desk-token-000000000001',
    }
    const similar = await s.post(`/staff/bookings/${String(id)}/new-patient/`, body)
    expect(similar.statusCode).toBe(200)
    expect(vm(s.calls, 'staffPortal.similar').bookingId).toBe(id)
    // (1.27.8) The page can say that linking also checks in.
    expect(vm(s.calls, 'staffPortal.similar').arrives).toBe(true)
    expect(await count(s.db, 'patient')).toBe(1)

    const made = await s.post(`/staff/bookings/${String(id)}/new-patient/`, {
      ...body,
      anyway: 'yes',
    })
    expect(made.statusCode).toBe(200)
    const once = vm(s.calls, 'staffPortal.oneTimePassword')
    expect(once.kind).toBe('desk')
    expect(once.password).toMatch(/^[a-hjkmnp-z2-9]{10}$/)
    const record = await row<{ id: number; number: string }>(
      s.db,
      "SELECT p.id, n.number FROM patient p JOIN issued_number n ON n.patient_id = p.id WHERE p.first_name = 'مریم'",
    )
    expect(once.signIn).toBe(record?.number)
    expect(
      await row(s.db, `SELECT patient_id, visit_state FROM booking WHERE id = ${String(id)}`),
    ).toEqual({
      patient_id: record?.id,
      visit_state: 'arrived',
    })
    expect(
      await row(
        s.db,
        `SELECT l.role, lp.relationship FROM login l JOIN login_patient lp ON lp.login_id = l.id WHERE l.sign_in = '${record?.number ?? ''}'`,
      ),
    ).toEqual({ role: 'patient', relationship: 'self' })
    // P12: the same token again shows no password.
    const reused = await s.post(`/staff/bookings/${String(id)}/new-patient/`, {
      ...body,
      anyway: 'yes',
    })
    expect(reused.statusCode).toBe(409)
  })

  it('BA-63: or the new record is linked to an existing guardian login; the booking arrives', async () => {
    const s = await portalAs(d1(), 'assistant')
    const guardian = await insertAccount(s.db, '2500001', PORTAL_HASH, { role: 'patient' })
    const parent = await insertPatient(s.db, {
      number: '2500001',
      first: 'Sample',
      last: 'Parent',
      key: 'sampleparent',
    })
    await link(s.db, guardian, parent)
    const id = await booking(s, '2026-12-12T16:15', {}, '+989120000014')
    const res = await s.post(`/en/staff/bookings/${String(id)}/new-patient/`, {
      first: 'Sample',
      last: 'Child',
      email: 'child.sample@example.com',
      consent: 'on',
      login: 'guardian',
      guardian: '2500001',
      rel: 'child',
    })
    expect(res.statusCode).toBe(303)
    expect(res.headers.location).toBe('/en/staff/day/2026-12-12/')
    const child = await row<{ id: number }>(
      s.db,
      "SELECT id FROM patient WHERE first_name = 'Sample' AND last_name = 'Child'",
    )
    expect(
      await row(
        s.db,
        `SELECT relationship FROM login_patient WHERE login_id = ${String(guardian)} AND patient_id = ${String(child?.id ?? 0)}`,
      ),
    ).toEqual({
      relationship: 'child',
    })
    expect(
      await row(s.db, `SELECT patient_id, visit_state FROM booking WHERE id = ${String(id)}`),
    ).toEqual({
      patient_id: child?.id,
      visit_state: 'arrived',
    })
    // A booking already linked is not linked to another new record (409).
    const twice = await s.post(`/staff/bookings/${String(id)}/new-patient/`, {
      first: 'Sample',
      last: 'Again',
      email: 'again.sample@example.com',
      consent: 'on',
    })
    expect(twice.statusCode).toBe(409)
  })

  it("cr-8-functional-p1-01 (R70, BA-63): a desk new record for tomorrow's booking links it and leaves it booked with no arrival time, notice linked; today's booking arrives", async () => {
    const s = await portalAs(d1(), 'assistant')
    const state = (id: number) =>
      row(s.db, `SELECT patient_id, visit_state, arrived_at FROM booking WHERE id = ${String(id)}`)
    const recordOf = (first: string) =>
      row<{ id: number }>(s.db, `SELECT id FROM patient WHERE first_name = '${first}'`)
    const lastNotice = () =>
      rows(s.db, 'SELECT notice FROM staff_notice ORDER BY rowid DESC LIMIT 1')

    // Tomorrow (Sunday 2026-12-13), no new login: linked, still booked, notice `linked`.
    const tomorrow = await booking(s, '2026-12-13T16:15', {}, '+989120000015')
    const res = await s.post(`/en/staff/bookings/${String(tomorrow)}/new-patient/`, {
      first: 'Sample',
      last: 'Tomorrow',
      email: 'tomorrow.sample@example.com',
      consent: 'on',
    })
    expect(res.statusCode).toBe(303)
    const later = await recordOf('Sample')
    expect(await state(tomorrow)).toEqual({
      patient_id: later?.id,
      visit_state: null,
      arrived_at: null,
    })
    expect(await lastNotice()).toEqual([{ notice: 'linked' }])
    expect(
      await rows(
        s.db,
        "SELECT action FROM audit WHERE action IN ('visit_link', 'visit_check_in') ORDER BY id",
      ),
    ).toEqual([{ action: 'visit_link' }])
    // The day list's ordinary check-in still works on the day.
    await moveTo(s, Date.parse('2026-12-13T12:30:00Z'))
    expect((await s.post(`/staff/bookings/${String(tomorrow)}/check-in/`)).statusCode).toBe(303)
    expect(await state(tomorrow)).toMatchObject({ visit_state: 'arrived' })

    // The once-only page path (a new login) follows the same rule: two days ahead stays booked.
    const ahead = await booking(s, '2026-12-15T10:00', {}, '+989120000016')
    const once = await s.post(`/staff/bookings/${String(ahead)}/new-patient/`, {
      first: 'نمونه‌آینده',
      last: 'نمونه',
      tel: '0912 000 0016',
      consent: 'on',
      login: 'new',
      anyway: 'yes',
    })
    expect(once.statusCode).toBe(200)
    expect(vm(s.calls, 'staffPortal.oneTimePassword').kind).toBe('desk')
    const aheadRecord = await recordOf('نمونه‌آینده')
    expect(await state(ahead)).toEqual({
      patient_id: aheadRecord?.id,
      visit_state: null,
      arrived_at: null,
    })

    // Today's booking (2026-12-13 is now today) arrives, notice `checked_in`.
    const today = await booking(s, '2026-12-13T17:00', {}, '+989120000017')
    const now = await s.post(`/en/staff/bookings/${String(today)}/new-patient/`, {
      first: 'Today',
      last: 'Sample',
      email: 'today.sample@example.com',
      consent: 'on',
    })
    expect(now.statusCode).toBe(303)
    expect(await state(today)).toMatchObject({ visit_state: 'arrived' })
    expect((await state(today)) as { arrived_at: number | null }).not.toMatchObject({
      arrived_at: null,
    })
    expect(await lastNotice()).toEqual([{ notice: 'checked_in' }])
  })

  it('cr-8-audience-1-p1-1 (R70, design F14): the desk new-record form opens with "make a new account" chosen', async () => {
    const s = await portalAs(d1(), 'assistant')
    const id = await booking(s, '2026-12-12T16:15', {}, '+989120000013')
    expect((await s.get(`/staff/bookings/${String(id)}/new-patient/`)).statusCode).toBe(200)
    expect(vm(s.calls, 'staffPortal.newPatient').form.values.login).toBe('new')
  })

  it('cr-8-T29-regression-4 (BA-83, R92): linking a referred booking puts its referral on a record that has none, keeps one that has one; the new-record form is prefilled with it', async () => {
    const s = await portalAs(d1(), 'assistant')
    const referred = { heard_from: 'doctor', referral_name: 'Dr Test' }
    const empty = await insertPatient(s.db, {
      number: '2600001',
      first: 'Sample',
      last: 'Empty',
      key: 'sampleempty',
    })
    const kept = await insertPatient(s.db, {
      number: '2600002',
      first: 'Sample',
      last: 'Kept',
      key: 'samplekept',
    })
    await s.db
      .prepare("UPDATE patient SET referral_source = 'search' WHERE id = ?1")
      .bind(kept)
      .run()
    const first = await booking(s, '2026-12-14T16:15', referred)
    const second = await booking(s, '2026-12-14T16:30', referred, '+989120000012')
    const plain = await booking(s, '2026-12-14T16:45', {}, '+989120000013')

    expect(
      (await s.post(`/staff/bookings/${String(first)}/link/`, { patient: String(empty) }))
        .statusCode,
    ).toBe(303)
    expect(
      (await s.post(`/staff/bookings/${String(second)}/link/`, { patient: String(kept) }))
        .statusCode,
    ).toBe(303)
    expect(
      await rows(s.db, 'SELECT id, referral_source, referral_name FROM patient ORDER BY id'),
    ).toEqual([
      { id: empty, referral_source: 'doctor', referral_name: 'Dr Test' },
      { id: kept, referral_source: 'search', referral_name: '' },
    ])

    // The new-record form at the desk carries the referral; a booking without one carries none.
    await s.get(`/staff/bookings/${String(first)}/new-patient/`)
    expect(vm(s.calls, 'staffPortal.newPatient').form.values).toMatchObject({
      source: 'doctor',
      ref_name: 'Dr Test',
    })
    await s.get(`/staff/bookings/${String(plain)}/new-patient/`)
    expect(vm(s.calls, 'staffPortal.newPatient').form.values).not.toHaveProperty('source')
  })
})

describe('cr-8-T18: who sets which state (permission table; openapi /staff/bookings/{id}/state/)', () => {
  it('a doctor cannot check in or mark no-show (403); a doctor can mark in_exam and seen', async () => {
    const s = await portalAs(d1(), 'doctor')
    const p = await insertPatient(s.db, {
      number: '2600001',
      first: 'Sample',
      last: 'Visit',
      key: 'samplevisit',
    })
    const unlinked = await booking(s, '2026-12-14T16:00')
    const arrived = await booking(s, '2026-12-14T16:15', {
      patient_id: p,
      visit_state: 'arrived',
      arrived_at: NOW,
    })
    expect((await s.post(`/staff/bookings/${String(unlinked)}/check-in/`)).statusCode).toBe(403)
    expect(
      (await s.post(`/staff/bookings/${String(unlinked)}/state/`, { state: 'no_show' })).statusCode,
    ).toBe(403)
    expect(
      (await s.post(`/staff/bookings/${String(unlinked)}/state/`, { state: 'booked' })).statusCode,
    ).toBe(403)
    expect((await s.get(`/staff/bookings/${String(unlinked)}/link/`)).statusCode).toBe(303)
    expect(
      await row(s.db, `SELECT visit_state FROM booking WHERE id = ${String(unlinked)}`),
    ).toEqual({ visit_state: null })

    expect(
      (await s.post(`/staff/bookings/${String(arrived)}/state/`, { state: 'in_exam' })).statusCode,
    ).toBe(303)
    expect(
      (await s.post(`/staff/bookings/${String(arrived)}/state/`, { state: 'seen' })).statusCode,
    ).toBe(303)
    expect(
      await row(s.db, `SELECT visit_state FROM booking WHERE id = ${String(arrived)}`),
    ).toEqual({ visit_state: 'seen' })
  })

  it('an assistant marks no-show and clears it with booked; no-show after arrival is 409 order', async () => {
    const s = await portalAs(d1(), 'assistant')
    const id = await booking(s, '2026-12-14T16:00')
    expect(
      (await s.post(`/staff/bookings/${String(id)}/state/`, { state: 'no_show' })).statusCode,
    ).toBe(303)
    expect(await row(s.db, `SELECT visit_state FROM booking WHERE id = ${String(id)}`)).toEqual({
      visit_state: 'no_show',
    })
    expect(
      (await s.post(`/staff/bookings/${String(id)}/state/`, { state: 'booked' })).statusCode,
    ).toBe(303)
    expect(await row(s.db, `SELECT visit_state FROM booking WHERE id = ${String(id)}`)).toEqual({
      visit_state: null,
    })
    const p = await insertPatient(s.db, {
      number: '2700001',
      first: 'Sample',
      last: 'Order',
      key: 'sampleorder',
    })
    const arrived = await booking(s, '2026-12-14T16:15', {
      patient_id: p,
      visit_state: 'arrived',
      arrived_at: NOW,
    })
    expect(
      (await s.post(`/staff/bookings/${String(arrived)}/state/`, { state: 'no_show' })).statusCode,
    ).toBe(409)
    expect(staffVm(s.calls, 'staff.day').problem).toBe('order')
    expect(
      (await s.post(`/staff/bookings/${String(arrived)}/state/`, { state: 'late' })).statusCode,
    ).toBe(422)
  })

  it('openapi /staff/{kind}/{id}/delete/: a booking linked to a record is refused (409 linked) and kept', async () => {
    const s = await portalAs(d1(), 'assistant')
    const p = await insertPatient(s.db, {
      number: '2800001',
      first: 'Sample',
      last: 'Kept',
      key: 'samplekept',
    })
    const id = await booking(s, '2026-12-14T16:00', { patient_id: p })
    expect((await s.post(`/staff/bookings/${String(id)}/delete/`)).statusCode).toBe(409)
    expect(staffVm(s.calls, 'staff.confirm').form.problem).toBe('linked')
    expect(await count(s.db, 'booking')).toBe(1)
    const free = await booking(s, '2026-12-14T16:15')
    expect((await s.post(`/staff/bookings/${String(free)}/delete/`)).statusCode).toBe(303)
    expect(await count(s.db, 'booking')).toBe(1)
  })
})

describe('cr-8-T18, P1: the cr-7 staff paths under /en/', () => {
  it('P1: every cr-7 staff GET path answers under /en/ with lang en for each role allowed (route table); /en/staff/ lands on a 200 for a doctor and an assistant', async () => {
    const t = await portalAs(d1(), 'assistant')
    const request = await addRequest(t.db)
    const id = await booking(t, '2026-12-14T16:30')
    const desk = [
      '/en/staff/bookings/new/2026-12-14/1615/',
      '/en/staff/bookings/new/2026-12-14/1615/1/',
      `/en/staff/requests/${String(request)}/book/`,
      `/en/staff/bookings/${String(id)}/cancel/`,
      `/en/staff/bookings/${String(id)}/edit/`,
      `/en/staff/bookings/${String(id)}/delete/`,
      `/en/staff/requests/${String(request)}/edit/`,
      `/en/staff/requests/${String(request)}/delete/`,
    ]
    const everyone = [
      '/en/staff/closures/',
      '/en/staff/day/',
      '/en/staff/day/2026-12-14/',
      '/en/staff/week/',
      '/en/staff/week/2026-12-12/',
      '/en/staff/requests/',
      '/en/staff/requests/page/1/',
    ]
    const doctor = await portalAs(d1(), 'doctor', t)
    for (const [who, urls] of [
      [t, [...everyone, ...desk]],
      [doctor, everyone],
    ] as const) {
      for (const url of urls) {
        const res = await who.get(url)
        expect(res.statusCode, url).toBe(200)
        const rendered = who.calls.at(-1)
        expect(rendered?.lang, url).toBe('en')
        expect((rendered?.vm as { chrome: { lang: string } }).chrome.lang, url).toBe('en')
      }
    }
    // A doctor's desk path under /en/ goes to the doctor's English home (P8).
    expect((await doctor.get(desk[0] ?? '')).headers.location).toBe('/en/staff/')
    for (const who of [t, doctor]) {
      const home = await who.get('/en/staff/')
      // (cr-11, Q9) /staff/ is the home of cards for a doctor; the admin's stays /staff/admin/.
      expect([200, 303]).toContain(home.statusCode)
      expect((await who.get('/en/staff/day/')).statusCode).toBe(200)
    }
    // A redirect after an English POST keeps the prefix (P1).
    const confirmed = await t.post(`/en/staff/bookings/${String(id)}/confirm/`)
    expect(confirmed.headers.location).toBe('/en/staff/day/2026-12-14/')
    const find = await t.post('/en/staff/find/', { q: '09120000011' })
    expect(find.statusCode).toBe(200)
    expect(t.calls.at(-1)).toMatchObject({ name: 'staff.find', lang: 'en' })
  })
})

describe('cr-11-T24: the agreement of a web booking goes to the record (Q8, BA-110)', () => {
  const agreement = (s: { db: TestWorker['db'] }, id: number) =>
    row(s.db, `SELECT consent_at, consent_source FROM patient WHERE id = ${String(id)}`)
  const record = (s: { db: TestWorker['db'] }) =>
    insertPatient(s.db, { number: '2600001', first: 'Sample', last: 'Agreed', key: 'sampleagreed' })
  const none = { consent_at: null, consent_source: null }

  it('BA-110: linking at check-in copies the date of the booking, once, and the record shows it', async () => {
    const s = await portalAs(d1(), 'assistant')
    const p = await record(s)
    const id = await booking(s, '2026-12-12T16:15', { source: 'web', created_at: 1111 })
    const res = await s.post(`/staff/bookings/${String(id)}/link/`, { patient: String(p) })
    expect(res.statusCode).toBe(303)
    expect(await agreement(s, p)).toEqual({ consent_at: 1111, consent_source: 'booking' })
    // A later booking changes nothing: the record has its date.
    const later = await booking(s, '2026-12-13T16:15', { source: 'web', created_at: 2222 })
    await s.post(`/staff/bookings/${String(later)}/link/`, { patient: String(p) })
    expect(await agreement(s, p)).toEqual({ consent_at: 1111, consent_source: 'booking' })
    await s.get(`/staff/patients/${String(p)}/details/`)
    expect(vm(s.calls, 'staffPortal.record').body).toMatchObject({
      details: { agreement: { at: '1970-01-01T00:18:31Z', source: 'booking' } },
    })
  })

  it('a booking taken by staff gives no agreement, and the record is linked all the same', async () => {
    const s = await portalAs(d1(), 'assistant')
    const p = await record(s)
    const id = await booking(s, '2026-12-12T16:15', { source: 'staff' })
    const res = await s.post(`/staff/bookings/${String(id)}/link/`, { patient: String(p) })
    expect(res.statusCode).toBe(303)
    expect(await agreement(s, p)).toEqual(none)
  })

  it('BA-110: a new record from a web booking has its date; one made with no booking has none', async () => {
    const s = await portalAs(d1(), 'assistant')
    const id = await booking(s, '2026-12-12T16:15', { source: 'web', created_at: 3333 })
    const desk = await s.post(`/staff/bookings/${String(id)}/new-patient/`, {
      first: 'Sample',
      last: 'Deskbooking',
      email: 'desk.sample@example.com',
    })
    expect(desk.statusCode).toBe(303)
    const plain = await s.post('/staff/patients/new/', {
      first: 'Sample',
      last: 'Nobooking',
      email: 'no.booking@example.com',
    })
    expect(plain.statusCode).toBe(303)
    const by = (last: string) =>
      row(s.db, `SELECT consent_at, consent_source FROM patient WHERE last_name = '${last}'`)
    expect(await by('Deskbooking')).toEqual({ consent_at: 3333, consent_source: 'booking' })
    expect(await by('Nobooking')).toEqual(none)
  })
})

describe('cr-11-T69: a typed email is kept when the patient already exists (R105, BA-115, Q13)', () => {
  const BOOKED = 'booked.sample@example.com'
  const KEPT = 'kept.sample@example.com'
  const TYPED = 'typed.sample@example.com'
  const PHONE = '+989120000061'

  let made = 0

  /** A booking of today, and a record with the same phone; with `account`, its own login. */
  async function setUp(
    given: { record?: string; booking?: string | null; account?: string | null } = {},
  ) {
    made += 1
    const s = await portalAs(d1(), 'assistant')
    const patient = await insertPatient(s.db, {
      number: String(4_400_000 + made),
      first: 'سارا',
      last: 'نمونه',
      key: 'سارانمونه',
      mobile: PHONE,
      email: given.record ?? null,
    })
    const login =
      given.account === undefined
        ? null
        : await insertAccount(s.db, String(4_500_000 + made), 'hash', {
            role: 'patient',
            email: given.account,
          })
    if (login !== null) await link(s.db, login, patient, 'self')
    const id = await booking(s, '2026-12-12T16:00', {}, PHONE)
    const email = given.booking === undefined ? BOOKED : given.booking
    await s.db.prepare('UPDATE booking SET email = ?1 WHERE id = ?2').bind(email, id).run()
    return { s, patient, login, id, path: `/staff/bookings/${String(id)}/link/` }
  }

  type Made = Awaited<ReturnType<typeof setUp>>

  async function emails({ s, patient, login, id }: Made) {
    const one = async (table: 'patient' | 'login' | 'booking', key: number) =>
      (
        await row<{ email: string | null }>(
          s.db,
          `SELECT email FROM ${table} WHERE id = ${String(key)}`,
        )
      )?.email ?? null
    return {
      record: await one('patient', patient),
      account: login === null ? null : await one('login', login),
      booking: await one('booking', id),
    }
  }

  const emailLines = ({ s }: Made) =>
    rows(s.db, "SELECT target_login, fields FROM audit WHERE action = 'patient_edit' ORDER BY id")

  it('an empty record takes the booking’s email, and so does its own login, with a history line each', async () => {
    const t = await setUp({ account: null })
    expect((await t.s.post(t.path, { patient: String(t.patient) })).statusCode).toBe(303)
    expect(await emails(t)).toEqual({ record: BOOKED, account: BOOKED, booking: BOOKED })
    expect(await emailLines(t)).toEqual([
      { target_login: null, fields: 'email' },
      { target_login: t.login, fields: 'email' },
    ])
    expect(await count(t.s.db, 'booking')).toBe(1)
  })

  it('a record with another email keeps it and the booking keeps its own', async () => {
    const t = await setUp({ record: KEPT })
    expect((await t.s.post(t.path, { patient: String(t.patient), email: TYPED })).statusCode).toBe(
      303,
    )
    expect(await emails(t)).toEqual({ record: KEPT, account: null, booking: BOOKED })
    expect(await emailLines(t)).toEqual([])
  })

  it('the email typed at the desk wins over the booking’s; one that is no address does not', async () => {
    const typed = await setUp()
    await typed.s.post(typed.path, { patient: String(typed.patient), email: ` ${TYPED} ` })
    expect((await emails(typed)).record).toBe(TYPED)
    const bad = await setUp()
    await bad.s.post(bad.path, { patient: String(bad.patient), email: 'not an address' })
    expect((await emails(bad)).record).toBe(BOOKED)
  })

  it('a login’s own email stays when the empty record takes the booking’s', async () => {
    const t = await setUp({ account: KEPT })
    await t.s.post(t.path, { patient: String(t.patient) })
    expect(await emails(t)).toEqual({ record: BOOKED, account: KEPT, booking: BOOKED })
  })

  it('with no email on the booking, the record and its own login still meet', async () => {
    const t = await setUp({ account: KEPT, booking: null })
    await t.s.post(t.path, { patient: String(t.patient) })
    expect(await emails(t)).toEqual({ record: KEPT, account: KEPT, booking: null })
  })

  it('an address another login holds stays on the record only', async () => {
    const t = await setUp({ account: null })
    await insertAccount(t.s.db, 'holder.sample@example.com', 'hash', {
      role: 'patient',
      email: BOOKED,
    })
    await t.s.post(t.path, { patient: String(t.patient) })
    expect(await emails(t)).toEqual({ record: BOOKED, account: null, booking: BOOKED })
  })

  it('a link refused by its guard (409) writes no email, on the record or the login', async () => {
    // Linked to another record meanwhile.
    const linked = await setUp({ account: null })
    const elsewhere = await insertPatient(linked.s.db, {
      number: '4600001',
      first: 'نگار',
      last: 'نمونه',
      key: 'نگارنمونه',
    })
    await linked.s.db
      .prepare('UPDATE booking SET patient_id = ?1 WHERE id = ?2')
      .bind(elsewhere, linked.id)
      .run()
    expect((await linked.s.post(linked.path, { patient: String(linked.patient) })).statusCode).toBe(
      409,
    )
    expect(await emails(linked)).toEqual({ record: null, account: null, booking: BOOKED })
    // Cancelled meanwhile, with a record and a login that would otherwise have met.
    const cancelled = await setUp({ account: KEPT })
    await cancelled.s.db
      .prepare("UPDATE booking SET status = 'cancelled' WHERE id = ?1")
      .bind(cancelled.id)
      .run()
    expect(
      (await cancelled.s.post(cancelled.path, { patient: String(cancelled.patient) })).statusCode,
    ).toBe(409)
    expect(await emails(cancelled)).toEqual({ record: null, account: KEPT, booking: BOOKED })
    expect(await emailLines(cancelled)).toEqual([])
    // Pressed again after it was linked to this same record by another road.
    const again = await setUp({ account: KEPT })
    await again.s.db
      .prepare('UPDATE booking SET patient_id = ?1 WHERE id = ?2')
      .bind(again.patient, again.id)
      .run()
    expect((await again.s.post(again.path, { patient: String(again.patient) })).statusCode).toBe(
      409,
    )
    expect(await emails(again)).toEqual({ record: null, account: KEPT, booking: BOOKED })
  })

  it('the link page shows each record’s email, likely and found, and opening it writes nothing', async () => {
    const t = await setUp({ record: KEPT })
    const empty = await insertPatient(t.s.db, {
      number: '4600002',
      first: 'سارا',
      last: 'نمونه',
      key: 'سارانمونه',
      mobile: PHONE,
    })
    expect((await t.s.get(t.path)).statusCode).toBe(200)
    const likely = (last(t.s.calls, 'staffPortal.link') as StaffLinkVM).likely
    expect(likely.map((p) => [p.id, p.email])).toEqual(
      expect.arrayContaining([
        [t.patient, KEPT],
        [empty, ''],
      ]),
    )
    await t.s.post(t.path, { q: 'سارا' })
    const found = (last(t.s.calls, 'staffPortal.link') as StaffLinkVM).results
    expect(found?.map((p) => p.email).sort()).toEqual(['', KEPT].sort())
    expect((await emails(t)).record).toBe(KEPT)
  })

  it('the desk’s new-record form takes the booking’s email, and its similar page shows each record’s', async () => {
    const t = await setUp({ record: KEPT })
    const desk = `/staff/bookings/${String(t.id)}/new-patient/`
    await t.s.get(desk)
    expect(vm(t.s.calls, 'staffPortal.newPatient').form.values).toMatchObject({ email: BOOKED })
    const res = await t.s.post(desk, {
      first: 'سارا',
      last: 'نمونه',
      tel: PHONE,
      email: BOOKED,
    })
    expect(res.statusCode).toBe(200)
    const similar = vm(t.s.calls, 'staffPortal.similar')
    expect(similar.similar.map((p) => p.email)).toEqual([KEPT])
    expect(similar.form.values).toMatchObject({ email: BOOKED })
  })

  it('BA-115: add fills only a record that has none; a second press is 409 has_email, another address email_changed', async () => {
    const t = await setUp()
    const path = `/staff/patients/${String(t.patient)}/details/email/`
    expect((await t.s.post(path, { op: 'add', email: TYPED })).statusCode).toBe(303)
    for (const [email, problem] of [
      [TYPED, 'has_email'],
      [KEPT, 'email_changed'],
    ]) {
      expect((await t.s.post(path, { op: 'add', email: email ?? '' })).statusCode).toBe(409)
      expect(vm(t.s.calls, 'staffPortal.record').body).toMatchObject({ form: { problem } })
    }
    expect((await emails(t)).record).toBe(TYPED)
  })
})

describe('cr-11-T113: link without checking in, change a link, remove it (Q23, BA-143)', () => {
  const TODAY = '2026-12-12T16:00'
  const A_TEL = '+989120000077'

  async function two(t: TestWorker): Promise<{ a: number; b: number }> {
    const a = await insertPatient(t.db, {
      number: '1033000',
      first: 'سارا',
      last: 'نمونه',
      key: 'سارانمونه',
    })
    const b = await insertPatient(t.db, {
      number: '1033018',
      first: 'مینا',
      last: 'نمونه',
      key: 'میناونمونه',
    })
    await t.db
      .prepare("UPDATE patient SET mobile = ?1, email = 'a.sample@example.com' WHERE id = ?2")
      .bind(A_TEL, a)
      .run()
    return { a, b }
  }
  const path = (id: number, what = 'link') => `/staff/bookings/${String(id)}/${what}/`
  const visit = (t: TestWorker, id: number) =>
    row(
      t.db,
      `SELECT patient_id, visit_state, arrived_at, in_exam_at FROM booking WHERE id = ${String(id)}`,
    )
  const lines = async (t: TestWorker, action: string) =>
    (await rows(t.db, `SELECT id FROM audit WHERE action = '${action}'`)).length
  const followUp = async (t: TestWorker, patient: number, bookingId: number) => {
    await t.db
      .prepare(
        `INSERT INTO follow_up (patient_id, kind, due_on, created_at, created_by, booking_id)
         VALUES (?1, 'requested', '2026-12-20', 0, (SELECT min(id) FROM login), ?2)`,
      )
      .bind(patient, bookingId)
      .run()
  }

  it('BA-143: only=link on the day does not check in; the link changes from A to B once; both histories have a line', async () => {
    const s = await portalAs(d1(), 'assistant')
    const { a, b } = await two(s)
    const id = await booking(s, TODAY)
    const linked = await s.post(path(id), { patient: String(a), only: 'link' })
    expect(linked.statusCode).toBe(303)
    expect(await visit(s, id)).toMatchObject({ patient_id: a, visit_state: null, arrived_at: null })
    await followUp(s, a, id)

    const changed = await s.post(path(id), { patient: String(b), replace: String(a) })
    expect(changed.statusCode).toBe(303)
    expect(await visit(s, id)).toMatchObject({ patient_id: b, visit_state: null, arrived_at: null })
    expect(await row(s.db, 'SELECT booking_id FROM follow_up')).toEqual({ booking_id: null })
    expect(
      await rows(s.db, "SELECT patient_id FROM audit WHERE action = 'booking_relink' ORDER BY id"),
    ).toEqual([{ patient_id: b }, { patient_id: a }])
    await s.get('/staff/day/2026-12-12/')
    const day = staffVm(s.calls, 'staff.day')
    expect((day.chrome as unknown as { notice: string }).notice).toBe('visit_relinked')

    // The second person acted on the page that still showed A: nothing changes.
    const stale = await s.post(path(id), { patient: String(a), replace: String(a) })
    expect(stale.statusCode).toBe(409)
    expect((last(s.calls, 'staffPortal.link') as StaffLinkVM).form.problem).toBe('already_linked')
    expect(await visit(s, id)).toMatchObject({ patient_id: b })
    expect(await lines(s, 'booking_relink')).toBe(2)
  })

  it('two changes sent at once change it once', async () => {
    const s = await portalAs(d1(), 'assistant')
    const { a, b } = await two(s)
    const c = await insertPatient(s.db, {
      number: '1033026',
      first: 'لیلا',
      last: 'نمونه',
      key: 'لیلانمونه',
    })
    const id = await booking(s, TODAY, { patient_id: a })
    const answers = await Promise.all(
      [b, c].map((to) => s.post(path(id), { patient: String(to), replace: String(a) })),
    )
    expect(answers.map((r) => r.statusCode).sort()).toEqual([303, 409])
    expect(await lines(s, 'booking_relink')).toBe(2)
  })

  it('the page of a linked visit has `current`, in neither list; phone and email are whole there and not on the visits list', async () => {
    const s = await portalAs(d1(), 'assistant')
    const { a, b } = await two(s)
    const id = await booking(s, TODAY, { patient_id: b })

    expect((await s.get(path(id))).statusCode).toBe(200)
    let page = last(s.calls, 'staffPortal.link') as StaffLinkVM
    // Nothing of B matches the booking, and it is still given.
    expect(page.current).toMatchObject({ id: b, email: '' })
    expect(page.arrives).toBe(false)

    await s.post(path(id), { q: A_TEL })
    page = last(s.calls, 'staffPortal.link') as StaffLinkVM
    expect(page.results).toEqual([
      expect.objectContaining({ id: a, tel: A_TEL, email: 'a.sample@example.com' }),
    ])
    await s.post(path(id), { patient: String(a), replace: String(b) })
    await s.get(path(id))
    page = last(s.calls, 'staffPortal.link') as StaffLinkVM
    expect(page.current).toMatchObject({ id: a, tel: A_TEL, email: 'a.sample@example.com' })
    expect(page.likely.map((r) => r.id)).not.toContain(a)

    // The likely record of an unlinked visit on the list carries neither.
    await booking(s, '2026-12-12T16:30', { name: 'سارا نمونه' })
    await s.get('/staff/day/2026-12-12/')
    const likely = bookingRows(staffVm(s.calls, 'staff.day')).map((r) => r.match ?? null)
    const list = JSON.stringify(likely)
    expect(list).toContain('1033000')
    expect(list).not.toContain(A_TEL)
    expect(list).not.toContain('a.sample@example.com')
  })

  it('an arrived visit keeps its times when the link changes; removed, an arrived one and one in examination are booked again', async () => {
    const s = await portalAs(d1(), 'assistant')
    const { a, b } = await two(s)
    const arrived = { patient_id: a, visit_state: 'arrived', arrived_at: NOW }
    const id = await booking(s, TODAY, arrived)
    await s.post(path(id), { patient: String(b), replace: String(a) })
    expect(await visit(s, id)).toMatchObject({
      patient_id: b,
      visit_state: 'arrived',
      arrived_at: NOW,
    })

    const exam = await booking(s, '2026-12-12T16:15', {
      patient_id: a,
      visit_state: 'in_exam',
      arrived_at: NOW,
      in_exam_at: NOW,
    })
    await followUp(s, a, exam)
    for (const [booked, record] of [
      [id, b],
      [exam, a],
    ] as const) {
      expect((await s.get(path(booked, 'unlink'))).statusCode).toBe(200)
      expect(last(s.calls, 'staff.unlink')).toMatchObject({ patient: { id: record } })
      const done = await s.post(path(booked, 'unlink'), { patient: String(record) })
      expect(done.statusCode).toBe(303)
      expect(await visit(s, booked)).toEqual({
        patient_id: null,
        visit_state: null,
        arrived_at: null,
        in_exam_at: null,
      })
    }
    expect(await row(s.db, 'SELECT booking_id FROM follow_up')).toEqual({ booking_id: null })
    expect(await lines(s, 'booking_unlink')).toBe(2)
    // Not linked any more: the question goes to the day.
    expect((await s.get(path(id, 'unlink'))).statusCode).toBe(303)
    const again = await s.post(path(id, 'unlink'), { patient: String(b) })
    expect(again.statusCode).toBe(409)
    expect(staffVm(s.calls, 'staff.day').problem).toBe('not_linked')
  })

  it('after "seen" the link cannot be changed or removed (409), and both pages go to the day', async () => {
    const s = await portalAs(d1(), 'assistant')
    const { a, b } = await two(s)
    const id = await booking(s, TODAY, {
      patient_id: a,
      visit_state: 'seen',
      arrived_at: NOW,
    })
    const changed = await s.post(path(id), { patient: String(b), replace: String(a) })
    expect(changed.statusCode).toBe(409)
    expect((last(s.calls, 'staffPortal.link') as StaffLinkVM).form.problem).toBe('seen')
    expect((await s.post(path(id, 'unlink'), { patient: String(a) })).statusCode).toBe(409)
    expect(staffVm(s.calls, 'staff.day').problem).toBe('seen')
    for (const what of ['link', 'unlink']) {
      expect((await s.get(path(id, what))).statusCode).toBe(303)
    }
    expect(await visit(s, id)).toMatchObject({ patient_id: a })
  })

  it('an archived record cannot be linked; R105 applies to a changed link, and not to a refused one', async () => {
    const s = await portalAs(d1(), 'assistant')
    const { a, b } = await two(s)
    const id = await booking(s, TODAY, { patient_id: a, email: 'booked@example.com' })
    await s.db.prepare('UPDATE patient SET archived_at = 1 WHERE id = ?1').bind(b).run()
    expect((await s.post(path(id), { patient: String(b), replace: String(a) })).statusCode).toBe(
      404,
    )
    await s.db.prepare('UPDATE patient SET archived_at = NULL WHERE id = ?1').bind(b).run()
    const email = () => row(s.db, `SELECT email FROM patient WHERE id = ${String(b)}`)
    expect((await s.post(path(id), { patient: String(b), replace: String(b) })).statusCode).toBe(
      409,
    )
    expect(await email()).toEqual({ email: null })
    expect((await s.post(path(id), { patient: String(b), replace: String(a) })).statusCode).toBe(
      303,
    )
    expect(await email()).toEqual({ email: 'booked@example.com' })
  })
})

describe('cr-11-T152: what a wrong link had copied is undone (Q23, BA-143)', () => {
  const TODAY = '2026-12-12T16:00'
  const DAY = '/staff/day/2026-12-12/'
  const EMAIL = 'booked@example.com'
  const path = (id: number, what = 'link') => `/staff/bookings/${String(id)}/${what}/`
  const consent = (t: TestWorker, patient: number) =>
    row(t.db, `SELECT consent_at, consent_source, email FROM patient WHERE id = ${String(patient)}`)
  const made = async (t: TestWorker, id: number) =>
    (
      await row<{ at: number }>(
        t.db,
        `SELECT created_at AS at FROM booking WHERE id = ${String(id)}`,
      )
    )?.at ?? 0

  async function linked(email: string | null = EMAIL) {
    const s = await portalAs(d1(), 'assistant')
    const a = await insertPatient(s.db, {
      number: '1033000',
      first: 'سارا',
      last: 'نمونه',
      key: 'سارانمونه',
    })
    const b = await insertPatient(s.db, {
      number: '1033018',
      first: 'مینا',
      last: 'نمونه',
      key: 'میناونمونه',
    })
    const id = await booking(s, TODAY, { email })
    expect((await s.post(path(id), { patient: String(a), only: 'link' })).statusCode).toBe(303)
    expect(await consent(s, a)).toEqual({
      consent_at: await made(s, id),
      consent_source: 'booking',
      email,
    })
    return { s, a, b, id }
  }
  type Signed = Awaited<ReturnType<typeof portalAs>>
  const change = (t: Signed, how: 'change' | 'removal', id: number, a: number, b: number) =>
    how === 'change'
      ? t.post(path(id), { patient: String(b), replace: String(a) })
      : t.post(path(id, 'unlink'), {
          patient: String(a),
          back: '/staff/day/2026-12-12/1/',
        })
  const dayPage = async (t: Signed) => {
    await t.get(DAY)
    return staffVm(t.calls, 'staff.day')
  }

  it.each(['change', 'removal'] as const)(
    'BA-143: after a %s the earlier record has no agreement, keeps its email and is named to staff, once',
    async (how) => {
      const { s, a, b, id } = await linked()
      // The page before had its own notice; take it, so that only the next one is read.
      await dayPage(s)
      const res = await change(s, how, id, a, b)
      expect(res.statusCode).toBe(303)
      // The booking's day, also when `back` names another page.
      expect(res.headers.location).toBe(DAY)
      expect(await consent(s, a)).toEqual({
        consent_at: null,
        consent_source: null,
        email: EMAIL,
      })
      // The new record is filled as by any link (Q13 a).
      if (how === 'change') {
        expect(await consent(s, b)).toEqual({
          consent_at: await made(s, id),
          consent_source: 'booking',
          email: EMAIL,
        })
      }

      const day = await dayPage(s)
      expect(day.checkEmail).toEqual(expect.objectContaining({ id: a, number: '1033000' }))
      expect((day.chrome as unknown as { notice: string }).notice).toBe(
        how === 'change' ? 'visit_relinked' : 'visit_unlinked',
      )
      expect(day.about).toBe(how === 'change' ? id : undefined)
      const again = await dayPage(s)
      expect(again.checkEmail).toBeNull()
      expect(again.about).toBeUndefined()

      // The history names the records and no value.
      const lines = await rows(
        s.db,
        `SELECT patient_id, fields FROM audit
         WHERE action IN ('booking_relink', 'booking_unlink') ORDER BY id`,
      )
      expect(lines).toEqual(
        (how === 'change' ? [b, a] : [a]).map((patient_id) => ({ patient_id, fields: '' })),
      )
    },
  )

  it.each([
    ['another email', 'other@example.com'],
    ['no email', null],
  ] as const)('BA-143: with %s on the earlier record `checkEmail` is null', async (_, email) => {
    const { s, a, b, id } = await linked()
    await s.db.prepare('UPDATE patient SET email = ?2 WHERE id = ?1').bind(a, email).run()
    const res = await change(s, 'removal', id, a, b)
    expect(res.headers.location).toBe('/staff/day/2026-12-12/1/')
    expect((await dayPage(s)).checkEmail).toBeNull()
    expect(await consent(s, a)).toMatchObject({ consent_at: null, email })
  })

  it.each([
    ['sign_up', 0],
    ['first_sign_in', 0],
    ['booking', 1],
  ] as const)(
    'BA-143: an agreement from %s that is not this booking’s stays',
    async (source, after) => {
      const { s, a, b, id } = await linked()
      const at = (await made(s, id)) + after
      await s.db
        .prepare('UPDATE patient SET consent_at = ?2, consent_source = ?3 WHERE id = ?1')
        .bind(a, at, source)
        .run()
      expect((await change(s, 'change', id, a, b)).statusCode).toBe(303)
      expect(await consent(s, a)).toMatchObject({ consent_at: at, consent_source: source })
    },
  )

  it('a change or a removal refused by its guard (409) leaves the agreement and sets no notice', async () => {
    const { s, a, b, id } = await linked()
    await s.db
      .prepare("UPDATE booking SET visit_state = 'seen', arrived_at = 1 WHERE id = ?1")
      .bind(id)
      .run()
    await dayPage(s)
    for (const how of ['change', 'removal'] as const) {
      expect((await change(s, how, id, a, b)).statusCode, how).toBe(409)
    }
    expect(await consent(s, a)).toMatchObject({ consent_source: 'booking', email: EMAIL })
    expect(await consent(s, b)).toMatchObject({ consent_at: null, email: null })
    expect((await dayPage(s)).checkEmail).toBeNull()
  })
})

describe('cr-11-T114: a new record filled from the booking (BA-144)', () => {
  it('BA-144: names, English spelling, phone with its code, email, language and referral; the age and the typed number are shown only; no reason, no note', async () => {
    const s = await portalAs(d1(), 'assistant')
    const id = await booking(
      s,
      '2026-12-12T16:00',
      {
        first_name: 'سارا',
        last_name: 'نمونه',
        first_name_en: 'Sara',
        last_name_en: 'Sample',
        email: 'booked@example.com',
        lang: 'en',
        is_child: 1,
        age: 7,
        heard_from: 'doctor',
        referral_name: 'Dr Test',
        note: 'A sample note',
        patient_number_hint: '9999999',
      },
      '+9647700000000',
    )
    const url = `/staff/bookings/${String(id)}/new-patient/`
    expect((await s.get(url)).statusCode).toBe(200)
    const page = last(s.calls, 'staffPortal.newPatient') as StaffNewPatientVM
    expect(page.form.values).toEqual({
      first: 'سارا',
      last: 'نمونه',
      first_en: 'Sara',
      last_en: 'Sample',
      tel: '+9647700000000',
      email: 'booked@example.com',
      lang: 'en',
      source: 'doctor',
      ref_name: 'Dr Test',
      login: 'new',
    })
    expect(page.fromBooking).toEqual({ age: 7, numberHint: '9999999' })
  })
})
