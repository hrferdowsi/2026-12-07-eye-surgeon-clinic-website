// cr-8-T39 part 1 (bug cr-8-sit7-functional-2 and its duplicates -accessibility-5, -mobile-3,
// -regression-2): POST /{plang}/portal/satisfaction/ (R96, BA-87; openapi.yaml). And bug
// cr-8-sit7-functional-5: PortalHomeVM.latestShared (DS-82, contract 1.15.0). Through the fetch
// handler on local D1. Test data only: names marked نمونه, 0912 000 00xx phones.
import { PHONES } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { row, rows } from './helpers/forms.js'
import { insertPatient, link, NOW, portalAs, vm } from './helpers/portal.js'
import { bookingRow } from './helpers/rows.js'
import { insertBooking, tehran } from './helpers/staff.js'
import { useLocalD1, type TestWorker } from './helpers/worker.js'

const d1 = useLocalD1()
const DAY = 86_400

let numbers = 0
function person(t: TestWorker, first: string) {
  numbers += 1
  return insertPatient(t.db, {
    number: String(2_710_000 + numbers),
    first,
    last: 'نمونه',
    key: `${first}نمونه`,
    mobile: PHONES.mobile,
  })
}

/** A booking of `patient`, seen `daysAgo` days before NOW. */
async function seenVisit(t: TestWorker, patient: number, slot: string, daysAgo: number) {
  const id = await insertBooking(t.db, bookingRow(tehran(slot)))
  await t.db
    .prepare(
      `UPDATE booking SET patient_id = ?1, visit_state = 'seen', arrived_at = ?2, seen_at = ?2
       WHERE id = ?3`,
    )
    .bind(patient, NOW - daysAgo * DAY, id)
    .run()
  return id
}

describe('cr-8-T39 part 1: the satisfaction answer (R96, BA-87; bug cr-8-sit7-functional-2)', () => {
  it('stores one answer with the booking’s doctor, thanks on the home, then 409 already answered', async () => {
    const s = await portalAs(d1(), 'patient')
    const a = await person(s, 'رها')
    await link(s.db, s.loginId, a)
    const b = await seenVisit(s, a, '2026-12-05T16:00', 2)

    await s.get('/en/portal/')
    expect(vm(s.calls, 'portal.home').satisfaction?.bookingId).toBe(b)

    const sent = await s.post('/en/portal/satisfaction/', {
      booking: String(b),
      answer: 'could_be_better',
      comment: '  A sample comment.\r\nSecond line.  ',
    })
    expect(sent.statusCode).toBe(303)
    expect(sent.headers.location).toBe('/en/portal/')
    expect(
      await rows(s.db, `SELECT booking_id, doctor_id, answer, comment, at FROM satisfaction`),
    ).toEqual([
      {
        booking_id: b,
        doctor_id: 1,
        answer: 'could_be_better',
        comment: 'A sample comment.\nSecond line.',
        at: NOW,
      },
    ])
    // Audited with the record, never the answer.
    expect(
      await rows(
        s.db,
        "SELECT actor, patient_id, fields FROM audit WHERE action = 'satisfaction_answer'",
      ),
    ).toEqual([{ actor: s.loginId, patient_id: a, fields: '' }])

    await s.get('/en/portal/')
    const home = vm(s.calls, 'portal.home')
    expect(home.chrome.notice).toBe('thanks')
    expect(home.satisfaction).toBeNull()

    const again = await s.post('/en/portal/satisfaction/', { booking: String(b), answer: 'good' })
    expect(again.statusCode).toBe(409)
    expect(await row(s.db, 'SELECT count(*) AS n FROM satisfaction')).toEqual({ n: 1 })
    // A GET goes to the home.
    expect((await s.get('/en/portal/satisfaction/')).headers.location).toBe('/en/portal/')
  })

  it('422 for no answer, an unknown answer or a 301-character comment; 300 is stored', async () => {
    const s = await portalAs(d1(), 'patient')
    const a = await person(s, 'نیما')
    await link(s.db, s.loginId, a)
    const b = await seenVisit(s, a, '2026-12-06T16:00', 1)
    const post = (fields: Record<string, string>) =>
      s.post('/portal/satisfaction/', { booking: String(b), ...fields })

    expect((await post({})).statusCode).toBe(422)
    expect((await post({ answer: 'great' })).statusCode).toBe(422)
    expect((await post({ answer: 'poor', comment: 'ب'.repeat(301) })).statusCode).toBe(422)
    // The home again, still asking.
    expect(vm(s.calls, 'portal.home').satisfaction?.bookingId).toBe(b)
    expect(await row(s.db, 'SELECT count(*) AS n FROM satisfaction')).toEqual({ n: 0 })
    expect((await post({ answer: 'poor', comment: 'ب'.repeat(300) })).statusCode).toBe(303)
  })

  it('404 for a visit not seen, seen over 14 days ago, of a record not linked, or with the question off', async () => {
    const s = await portalAs(d1(), 'patient')
    const a = await person(s, 'سپیده')
    const other = await person(s, 'کیان')
    await link(s.db, s.loginId, a)
    const old = await seenVisit(s, a, '2026-11-20T16:00', 15)
    const notLinked = await seenVisit(s, other, '2026-12-05T16:30', 1)
    const notSeen = await insertBooking(s.db, bookingRow(tehran('2026-12-19T16:00')))
    await s.db
      .prepare('UPDATE booking SET patient_id = ?1 WHERE id = ?2')
      .bind(a, notSeen)
      .run()
    for (const id of [String(old), String(notLinked), String(notSeen), 'x', '']) {
      const r = await s.post('/portal/satisfaction/', { booking: id, answer: 'good' })
      expect(r.statusCode, id).toBe(404)
    }
    expect(await row(s.db, 'SELECT count(*) AS n FROM satisfaction')).toEqual({ n: 0 })
  })
})

describe('bug cr-8-sit7-functional-5: the home names the latest shared entry (DS-82)', () => {
  it('latestShared is the newest shared, not withdrawn general note with its author; null when none', async () => {
    const s = await portalAs(d1(), 'patient')
    const doctor = await portalAs(d1(), 'doctor', s)
    const a = await person(s, 'آوا')
    await link(s.db, s.loginId, a)

    await s.get('/portal/')
    expect(vm(s.calls, 'portal.home').latestShared).toBeNull()

    const note = (heading: string, kind: string, sharedAt: number | null, withdrawn = false) =>
      s.db
        .prepare(
          `INSERT INTO note (patient_id, kind, heading, text, author, created_at, shared_at,
             shared_by, withdrawn_at) VALUES (?1, ?2, ?3, 'متن نمونه', ?4, ?5, ?6, ?4, ?7)`,
        )
        .bind(a, kind, heading, doctor.loginId, NOW - 10 * DAY, sharedAt, withdrawn ? NOW : null)
        .run()
    await note('visit', 'general', NOW - 3 * DAY)
    await note('eye', 'general', NOW - 2 * DAY)
    await note('history', 'general', NOW - DAY, true)
    await note('medicines', 'general', null)
    await note('allergies', 'private', null)

    await s.get('/portal/')
    const latest = vm(s.calls, 'portal.home').latestShared
    expect(latest).toMatchObject({
      heading: 'eye',
      author: { id: doctor.loginId, role: 'doctor' },
      sharedAt: new Date((NOW - 2 * DAY) * 1000).toISOString().replace('.000Z', 'Z'),
    })
    expect(JSON.stringify(latest)).not.toContain('متن نمونه')
  })
})
