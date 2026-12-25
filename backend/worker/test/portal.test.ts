// cr-8-T23: the patient portal's pages on the server: home, visits, cancel, details and the change
// request, through the fetch handler on local D1 (R72, R82, R86, R95, R96; BA-47, BA-65, BA-75,
// BA-78; openapi.yaml /{plang}/portal/..., P9, P12; DS-78, DS-87). web renders these through its
// placeholder until cr-8-T27, so the view models and statuses are what is tested. Test data only:
// names marked نمونه or Sample, example.com emails, 0912 000 00xx phones.
import { FIXED_NOW, PHONES } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { row, rows } from './helpers/forms.js'
import { insertPatient, link, NOW, portalAs, vm } from './helpers/portal.js'
import { bookingRow } from './helpers/rows.js'
import { insertBooking, tehran } from './helpers/staff.js'
import { useLocalD1, type TestWorker } from './helpers/worker.js'

const d1 = useLocalD1()
const START = Date.parse(FIXED_NOW)

let numbers = 0
/** A record of its own number. */
function person(t: TestWorker, first: string, over: Record<string, string> = {}) {
  numbers += 1
  return insertPatient(t.db, {
    number: String(2_700_000 + numbers),
    first,
    last: 'نمونه',
    key: `${first}نمونه`,
    mobile: PHONES.mobile,
    ...over,
  })
}

/** A booking of `patient` at a Tehran time, with any visit columns set. */
async function visit(
  t: TestWorker,
  patient: number,
  slot: string,
  set: { visit_state?: string; status?: string } = {},
): Promise<number> {
  const id = await insertBooking(t.db, bookingRow(tehran(slot)))
  await t.db
    .prepare(
      'UPDATE booking SET patient_id = ?1, visit_state = ?2, status = ?3, arrived_at = ?4 WHERE id = ?5',
    )
    .bind(
      patient,
      set.visit_state ?? null,
      set.status ?? 'booked',
      set.visit_state === undefined ? null : NOW,
      id,
    )
    .run()
  return id
}

describe('cr-8-T23: one login, its records and nothing else (BA-47, P9)', () => {
  it('BA-47: a login linked to A and B sees both and nothing of C (404 for C’s ids in any body field)', async () => {
    const s = await portalAs(d1(), 'patient')
    const a = await person(s, 'آرش')
    const b = await person(s, 'بهار')
    const c = await person(s, 'کاوه')
    await link(s.db, s.loginId, a)
    await link(s.db, s.loginId, b, 'mother')
    const aVisit = await visit(s, a, '2026-12-19T16:00')
    const bVisit = await visit(s, b, '2026-12-19T16:15')
    const cVisit = await visit(s, c, '2026-12-19T16:30')

    expect((await s.get('/portal/')).statusCode).toBe(200)
    const home = vm(s.calls, 'portal.home')
    expect(home.people.map((p) => p.id)).toEqual([a, b])
    expect(home.open?.id).toBe(a)
    expect(home.next?.bookingId).toBe(aVisit)

    // The visits page shows the open record only.
    expect((await s.get('/portal/visits/')).statusCode).toBe(200)
    expect(vm(s.calls, 'portal.visits').upcoming.map((v) => v.bookingId)).toEqual([aVisit])
    expect(
      (await s.post('/portal/switch/', { patient: String(b), back: 'visits' })).headers.location,
    ).toBe('/portal/visits/')
    await s.get('/portal/visits/')
    expect(vm(s.calls, 'portal.visits').upcoming.map((v) => v.bookingId)).toEqual([bVisit])

    // C's ids, in every body field that names one: 404, and nothing changes.
    expect((await s.post('/portal/switch/', { patient: String(c) })).statusCode).toBe(404)
    expect((await s.post('/portal/visits/cancel/', { booking: String(cVisit) })).statusCode).toBe(
      404,
    )
    expect(
      (await s.post('/portal/visits/cancel/', { booking: String(cVisit), confirm: 'yes' }))
        .statusCode,
    ).toBe(404)
    expect((await s.post('/portal/visits/cancel/', { booking: 'x' })).statusCode).toBe(404)
    expect(await row(s.db, `SELECT status FROM booking WHERE id = ${String(cVisit)}`)).toEqual({
      status: 'booked',
    })
    // A's booking is cancelled from B's page too: it is linked to the login.
    expect(
      (await s.post('/portal/visits/cancel/', { booking: String(aVisit), confirm: 'yes' }))
        .statusCode,
    ).toBe(303)
  })
})

describe('cr-8-T23: visits and the cancel (R86/BA-78, R72/BA-65, DS-87)', () => {
  it('R86/BA-78: past visits hold only checked-in ones; cancel works until 2 hours before, then 409 too_late (FAKE_NOW)', async () => {
    const s = await portalAs(d1(), 'patient')
    const a = await person(s, 'سارا')
    await link(s.db, s.loginId, a)
    // The past: seen, in examination, arrived; a no-show, a cancelled one, and one never checked in.
    const seen = await visit(s, a, '2026-12-05T16:00', { visit_state: 'seen' })
    const inExam = await visit(s, a, '2026-12-06T16:00', { visit_state: 'in_exam' })
    const arrived = await visit(s, a, '2026-12-07T16:00', { visit_state: 'arrived' })
    await visit(s, a, '2026-12-08T16:00', { visit_state: 'no_show' })
    await visit(s, a, '2026-12-09T16:00', { status: 'cancelled' })
    await visit(s, a, '2026-12-10T16:00')
    // Upcoming: today at 14:15 Tehran (FIXED_NOW is 12:00 Tehran) and next week.
    const soon = await visit(s, a, '2026-12-12T14:15')
    const later = await visit(s, a, '2026-12-19T16:00')

    await s.get('/en/portal/visits/')
    const page = vm(s.calls, 'portal.visits')
    expect(page.past.map((v) => [v.bookingId, v.status])).toEqual([
      [arrived, 'arrived'],
      [inExam, 'in_exam'],
      [seen, 'seen'],
    ])
    expect(page.upcoming.map((v) => [v.bookingId, v.status, v.cancellable])).toEqual([
      [soon, 'booked', true],
      [later, 'booked', true],
    ])
    expect(page.chrome.lang).toBe('en')

    // Without confirm: the question page; with it, cancelled by the patient, notice `cancelled`.
    const ask = await s.post('/portal/visits/cancel/', { booking: String(later) })
    expect(ask.statusCode).toBe(200)
    expect(vm(s.calls, 'portal.cancel')).toMatchObject({
      visit: { bookingId: later },
      problem: null,
    })
    const done = await s.post('/portal/visits/cancel/', { booking: String(later), confirm: 'yes' })
    expect(done.statusCode).toBe(303)
    expect(done.headers.location).toBe('/portal/visits/')
    expect(
      await row(s.db, `SELECT status, cancelled_by FROM booking WHERE id = ${String(later)}`),
    ).toEqual({ status: 'cancelled', cancelled_by: 'patient' })
    await s.get('/portal/visits/')
    expect(vm(s.calls, 'portal.visits').chrome.notice).toBe('cancelled')
    expect(
      await rows(s.db, "SELECT patient_id FROM audit WHERE action = 'booking_cancel'"),
    ).toEqual([{ patient_id: a }])
    // Again: no longer a booked booking (404).
    expect(
      (await s.post('/portal/visits/cancel/', { booking: String(later), confirm: 'yes' }))
        .statusCode,
    ).toBe(404)

    // `soon` starts at 14:15: at 12:14 (2 hours and 1 minute before) it may still be cancelled
    // (asked only); at 12:16, 409 too_late and nothing changes. (Steps under the 30-minute idle.)
    s.setNow(START + 14 * 60_000)
    expect((await s.post('/portal/visits/cancel/', { booking: String(soon) })).statusCode).toBe(200)
    s.setNow(START + 16 * 60_000)
    const late = await s.post('/portal/visits/cancel/', { booking: String(soon), confirm: 'yes' })
    expect(late.statusCode).toBe(409)
    expect(vm(s.calls, 'portal.cancel').problem).toBe('too_late')
    expect(await row(s.db, `SELECT status FROM booking WHERE id = ${String(soon)}`)).toEqual({
      status: 'booked',
    })
    await s.get('/portal/visits/')
    expect(vm(s.calls, 'portal.visits').upcoming.map((v) => v.cancellable)).toEqual([false])
    s.setNow(START)
  })
})

describe('cr-8-T23: details and the change request (R82/BA-75, DS-78)', () => {
  it('R82/BA-75: a change of landline and insurer creates one request holding those two fields; the details page shows waiting with the old values; the patient number and notes cannot be part of it', async () => {
    const s = await portalAs(d1(), 'patient')
    const a = await person(s, 'مریم')
    await link(s.db, s.loginId, a)
    await s.db
      .prepare("UPDATE patient SET landline = ?1, insurer = 'social-security' WHERE id = ?2")
      .bind(PHONES.landline, a)
      .run()

    expect((await s.get('/portal/details/change/')).statusCode).toBe(200)
    expect(vm(s.calls, 'portal.change').details.insurer).toBe('social-security')

    // Only the two fields are sent, with fields that are not the patient's to change.
    const sent = await s.post('/en/portal/details/change/', {
      landline: '021 0000 0012',
      insurer: 'iran-health',
      number: '2999999',
      note: 'a note',
      notes: 'notes',
      lang: 'en',
      source: 'doctor',
    })
    expect(sent.statusCode).toBe(303)
    expect(sent.headers.location).toBe('/en/portal/details/')
    const requests = await rows<{
      kind: string
      patient_id: number
      proposed: string
      raised_by: number
    }>(s.db, 'SELECT kind, patient_id, proposed, raised_by FROM admin_request')
    expect(requests).toHaveLength(1)
    expect(requests[0]).toMatchObject({
      kind: 'detail_change',
      patient_id: a,
      raised_by: s.loginId,
    })
    expect(JSON.parse(requests[0]?.proposed ?? '[]')).toEqual([
      { field: 'landline', old: PHONES.landline, new: '+982100000012' },
      { field: 'insurer', old: 'social-security', new: 'iran-health' },
    ])
    expect(
      await rows(s.db, "SELECT patient_id, fields FROM audit WHERE action = 'change_request'"),
    ).toEqual([{ patient_id: a, fields: 'landline,insurer' }])

    // The details page: the record unchanged, the request waiting with the old values.
    expect((await s.get('/en/portal/details/')).statusCode).toBe(200)
    const details = vm(s.calls, 'portal.details')
    expect(details.details.landline).toBe(PHONES.landline)
    expect(details.details.insurer).toBe('social-security')
    expect(details.waiting?.rows.map((r) => [r.field, r.old])).toEqual([
      ['landline', PHONES.landline],
      ['insurer', 'social-security'],
    ])
    expect(details.chrome.notice).toBe('change_sent')
    expect(
      await row(s.db, `SELECT landline, insurer FROM patient WHERE id = ${String(a)}`),
    ).toEqual({
      landline: PHONES.landline,
      insurer: 'social-security',
    })

    // One open request per record; a form that changes nothing; a field that breaks its rule.
    expect((await s.post('/portal/details/change/', { city: 'تهران' })).statusCode).toBe(409)
    expect(vm(s.calls, 'portal.change').form.problem).toBe('already_waiting')
    await s.db.prepare("UPDATE admin_request SET status = 'declined', reply = 'Sample reply'").run()
    expect(
      (await s.post('/portal/details/change/', { insurer: 'social-security' })).statusCode,
    ).toBe(409)
    expect(vm(s.calls, 'portal.change').form.problem).toBe('nothing_changed')
    expect((await s.post('/portal/details/change/', { postal: '12' })).statusCode).toBe(422)
    expect(vm(s.calls, 'portal.change').form.errors).toEqual([{ field: 'postal', code: 'invalid' }])
    await s.get('/portal/details/')
    expect(vm(s.calls, 'portal.details')).toMatchObject({
      waiting: null,
      declined: { reply: 'Sample reply' },
    })
  })
})

describe('bug cr-8-sit8-functional-2: a change request keeps a mobile number or an email (R60)', () => {
  it('a record with a mobile number may not ask to clear both (422 on tel, nothing stored); clearing the mobile while adding an email is sent; a record that never had either may still send a change', async () => {
    const s = await portalAs(d1(), 'patient')
    const a = await person(s, 'مهسا')
    await link(s.db, s.loginId, a)
    const both = await s.post('/en/portal/details/change/', { tel: '', email: '' })
    expect(both.statusCode).toBe(422)
    expect(vm(s.calls, 'portal.change').form.errors).toEqual([{ field: 'tel', code: 'required' }])
    expect(await rows(s.db, 'SELECT id FROM admin_request')).toEqual([])

    const swap = await s.post('/en/portal/details/change/', {
      tel: '',
      email: 'sample@example.com',
    })
    expect(swap.statusCode).toBe(303)
    expect(await rows(s.db, 'SELECT id FROM admin_request')).toHaveLength(1)

    // A child added with "add a person": neither, before and after.
    const g = await portalAs(d1(), 'patient', s)
    const child = await person(g, 'نیما', { mobile: '' })
    await g.db.prepare('UPDATE patient SET mobile = NULL WHERE id = ?1').bind(child).run()
    await link(g.db, g.loginId, child)
    expect((await g.post('/en/portal/details/change/', { city: 'Sample' })).statusCode).toBe(303)
  })
})

describe('cr-8-T23: what a portal answer never holds (view models)', () => {
  it('no portal answer holds a payment, a private note or a staff message', async () => {
    const s = await portalAs(d1(), 'patient')
    const a = await person(s, 'نگار')
    await link(s.db, s.loginId, a)
    const staff = await portalAs(d1(), 'assistant', s)
    const past = await visit(s, a, '2026-12-05T16:00', { visit_state: 'seen' })
    await s.db
      .prepare('UPDATE booking SET seen_at = ?1 WHERE id = ?2')
      .bind(NOW - 86_400, past)
      .run()
    const upcoming = await visit(s, a, '2026-12-19T16:00')
    const [receipt, paymentNote, privateNote, staffMessage] = [
      'SECRET-RECEIPT-7',
      'secret payment note',
      'secret private note',
      'secret staff message',
    ]
    for (const id of [past, upcoming]) {
      await s.db
        .prepare(
          `INSERT INTO payment (booking_id, state, amount, method, receipt, note, author, created_at)
           VALUES (?1, 'paid', 987654321, 'cash', ?2, ?3, ?4, ?5)`,
        )
        .bind(id, receipt, paymentNote, staff.loginId, NOW)
        .run()
    }
    await s.db
      .prepare(
        `INSERT INTO note (patient_id, kind, heading, text, author, created_at)
         VALUES (?1, 'private', '', ?2, ?3, ?4)`,
      )
      .bind(a, privateNote, staff.loginId, NOW)
      .run()
    await s.db
      .prepare(
        'INSERT INTO staff_message (patient_id, sender, text, created_at) VALUES (?1, ?2, ?3, ?4)',
      )
      .bind(a, staff.loginId, staffMessage, NOW)
      .run()

    const answers = [
      await s.get('/portal/'),
      await s.get('/portal/visits/'),
      await s.post('/portal/visits/cancel/', { booking: String(upcoming) }),
      await s.get('/portal/details/'),
      await s.get('/portal/details/change/'),
      await s.post('/portal/details/change/', { city: 'تهران' }),
      await s.get('/portal/details/'),
    ]
    expect(answers.map((r) => r.statusCode)).toEqual([200, 200, 200, 200, 200, 303, 200])
    const models = s.calls.filter((c) => c.name.startsWith('portal.'))
    expect(models.map((c) => c.name)).toEqual([
      'portal.home',
      'portal.visits',
      'portal.cancel',
      'portal.details',
      'portal.change',
      'portal.details',
    ])
    expect(vm(s.calls, 'portal.home').satisfaction?.bookingId).toBe(past)
    for (const model of models) {
      const text = JSON.stringify(model.vm)
      for (const secret of [receipt, paymentNote, privateNote, staffMessage, '987654321'])
        expect(text, model.name).not.toContain(secret)
      expect(text, model.name).not.toMatch(/"(payment|fee|notes|messages|private)"\s*:/)
    }
  })
})
