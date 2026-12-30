// Bug cr-11-sit1-pen-01 (BA-111, BA-48, R58): the history holds the end of every act, whichever
// way the admin's acting ends. One test for each place that ends it without the 30 minutes, "Stop"
// or the acted-as login's own disabling (acting.test.ts). Test data only: example.com emails.
import { describe, expect, it } from 'vitest'
import { erasePatient } from '../src/records/erase.js'
import { encode, rows } from './helpers/forms.js'
import { insertPatient, link, NOW, PORTAL_PASS, portalAs } from './helpers/portal.js'
import { FORM, signedIn, type StaffTest } from './helpers/staff.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()
const HOUR = 3600

type Acting = Awaited<ReturnType<typeof acting>>

/** An admin signed in and acting as a new login of `role`. */
async function acting(role: 'assistant' | 'patient' = 'assistant') {
  const admin = await portalAs(d1(), 'admin')
  const other = await portalAs(d1(), role, admin)
  const res = await admin.post(`/staff/admin/act/${String(other.loginId)}/`, {
    reason: 'end line test',
  })
  expect(res.statusCode).toBe(303)
  return { admin, other }
}

/** The history's lines that end an act. */
const ends = (t: StaffTest) =>
  rows(t.db, "SELECT actor, acting_admin, target_login FROM audit WHERE action = 'act_end'")

/** Exactly one line, in the admin's name, about the login acted as; and no session still acts. */
async function expectOneEnd({ admin, other }: Acting): Promise<void> {
  expect(await ends(admin)).toEqual([
    { actor: admin.loginId, acting_admin: null, target_login: other.loginId },
  ])
  expect(await rows(admin.db, 'SELECT id FROM session WHERE acting_as IS NOT NULL')).toEqual([])
}

const age = (t: StaffTest, column: 'last_seen_at' | 'created_at', seconds: number) =>
  t.db
    .prepare(
      `UPDATE session SET ${column} = ${column} - ?1, acting_since = acting_since - ?1
       WHERE acting_as IS NOT NULL`,
    )
    .bind(seconds)
    .run()

const disable = (t: StaffTest, id: number) =>
  t.db.prepare("UPDATE login SET status = 'disabled' WHERE id = ?1").bind(id).run()

describe('cr-11-sit1-pen-01: every way the act ends writes its act_end line (BA-111)', () => {
  it('signing in again in the same browser', async () => {
    const a = await acting()
    const res = await a.admin.app.inject({
      method: 'POST',
      url: '/sign-in/',
      headers: { ...a.admin.headers, 'content-type': FORM },
      payload: encode({ user: a.other.signIn, pass: PORTAL_PASS }),
    })
    expect(res.statusCode).toBe(303)
    await expectOneEnd(a)
  })

  it.each([
    ['left idle for two hours', 'last_seen_at', 2 * HOUR],
    ['past twelve hours', 'created_at', 12 * HOUR],
  ] as const)('the next request of a session %s', async (_, column, seconds) => {
    const a = await acting()
    await age(a.admin, column, seconds)
    await a.admin.get('/staff/day/')
    await a.admin.get('/staff/day/')
    await expectOneEnd(a)
  })

  it('the nightly clean-up, when it comes first', async () => {
    const a = await acting()
    await age(a.admin, 'last_seen_at', 2 * HOUR)
    await a.admin.scheduled()
    await a.admin.scheduled()
    await expectOneEnd(a)
  })

  it('the clean-up writes nothing for a live act', async () => {
    const { admin } = await acting()
    await admin.scheduled()
    expect(await ends(admin)).toEqual([])
    expect(await rows(admin.db, 'SELECT id FROM session WHERE acting_as IS NOT NULL')).toHaveLength(
      1,
    )
  })

  it('the next request after the admin’s own login was disabled', async () => {
    const a = await acting()
    await disable(a.admin, a.admin.loginId)
    await a.admin.get('/staff/day/')
    await expectOneEnd(a)
  })

  it('another admin disabling this admin', async () => {
    const a = await acting()
    const second = await portalAs(d1(), 'admin', a.admin)
    const res = await second.post(`/staff/admin/users/${String(a.admin.loginId)}/disable/`)
    expect(res.statusCode).toBe(303)
    await expectOneEnd(a)
  })

  it('a one-time password issued for this admin', async () => {
    const a = await acting()
    const second = await portalAs(d1(), 'admin', a.admin)
    const res = await second.post(`/staff/logins/${String(a.admin.loginId)}/password/`, {
      checked: 'yes',
      form_token: 'act-end-reset-token1',
    })
    expect(res.statusCode).toBe(200)
    await expectOneEnd(a)
  })

  it('the admin changing their password in another browser', async () => {
    const a = await acting()
    const elsewhere = await signedIn(a.admin, a.admin.signIn, PORTAL_PASS)
    const res = await elsewhere.post('/password/', {
      current: PORTAL_PASS,
      new: 'quiet-river-basket-91',
      again: 'quiet-river-basket-91',
      agree: 'on',
    })
    expect(res.statusCode).toBe(303)
    await expectOneEnd(a)
  })

  it('the record of the patient acted as being deleted', async () => {
    const a = await acting('patient')
    const patient = await insertPatient(a.admin.db, {
      number: '2500009',
      first: 'Sample',
      last: 'Erased',
      key: 'sampleerased',
    })
    await link(a.admin.db, a.other.loginId, patient)
    const done = await erasePatient(
      { db: a.admin.db, now: NOW, session: null },
      {
        patient,
        askedBy: 'desk',
        at: NOW,
        author: a.admin.loginId,
        mayDelete: true,
        bookings: [],
        requests: [],
      },
    )
    expect(done).toBe('erased')
    await expectOneEnd(a)
  })

  it('sign-out still writes one line', async () => {
    const a = await acting()
    expect((await a.admin.post('/sign-out/')).statusCode).toBe(303)
    await expectOneEnd(a)
  })
})
