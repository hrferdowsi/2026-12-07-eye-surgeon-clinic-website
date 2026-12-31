// Bugs cr-11-sit4-functional-07, -functional-05, -pen-04 and the counts of -functional-04, through
// the fetch handler on local D1 (R103, BA-104; contract Q11 (f), AdminEraseVM). Test data only:
// names marked Sample, example.com emails, 0912 000 00xx phones.
import type { AdminEraseVM } from '@clinic/shared/core'
import { describe, expect, it } from 'vitest'
import { eraseStamp, eraseStampSql } from '../src/db/sealed.js'
import { erasePatient } from '../src/records/erase.js'
import { postErase } from './helpers/erase.js'
import { row, rows } from './helpers/forms.js'
import { bookingRow } from './helpers/rows.js'
import { insertPatient, link, NOW, portalAs } from './helpers/portal.js'
import { insertBooking, staffWorker } from './helpers/staff.js'
import { useLocalD1, type Rendered, type TestWorker } from './helpers/worker.js'

const d1 = useLocalD1()

const EMAIL = 'holder.sample@example.com'
const NUMBER = '3810001'
const PHONE = '+989120000081'
const CHILD = '3810002'
const FULL = { asked_by: 'desk', checked: 'yes', patient_no: NUMBER }

const view = (calls: Rendered[]): AdminEraseVM => {
  const found = calls.filter((c) => c.name === 'admin.erase').at(-1)
  if (found === undefined) throw new Error('nothing rendered with admin.erase')
  return found.vm as AdminEraseVM
}
const erasePath = (pid: number) => `/staff/admin/patients/${String(pid)}/erase/`

interface Login {
  sign_in: string
  email: string | null
  name_fa: string
  name_en: string
  first_en: string
  password_hash: string
  status: string
}
const loginRow = (t: TestWorker, id: number) =>
  row<Login>(
    t.db,
    `SELECT sign_in, email, name_fa, name_en, first_en, password_hash, status
     FROM login WHERE id = ${String(id)}`,
  )
const linkedIds = async (t: TestWorker, login: number) =>
  (
    await rows<{ patient_id: number }>(
      t.db,
      `SELECT patient_id FROM login_patient WHERE login_id = ${String(login)} ORDER BY id`,
    )
  ).map((r) => r.patient_id)

/** A holder's record with their login (email and names on it) and a child on the same login. */
async function seed(relationship = 'self') {
  const admin = await portalAs(d1(), 'admin')
  const holder = await insertPatient(admin.db, {
    number: NUMBER,
    first: 'Sample',
    last: 'Holder',
    key: 'sampleholder',
    email: EMAIL,
  })
  const child = await insertPatient(admin.db, {
    number: CHILD,
    first: 'Sample',
    last: 'Child',
    key: 'samplechild',
  })
  const person = await portalAs(d1(), 'patient', admin)
  await link(admin.db, person.loginId, holder, relationship)
  await link(admin.db, person.loginId, child, 'child')
  await admin.db
    .prepare(
      `UPDATE login SET email = ?2, name_fa = 'نمونه آزمایشی', name_en = 'Sample Holder',
         first_en = 'Sample' WHERE id = ?1`,
    )
    .bind(person.loginId, EMAIL)
    .run()
  return { admin, person, holder, child }
}

describe('bug cr-11-sit4-functional-07: a login kept for a second record (BA-104, Q11 (f))', () => {
  it('its own record erased: the email and names go; the sign-in number, password and other link stay', async () => {
    const { admin, person, holder, child } = await seed()
    const before = await loginRow(admin, person.loginId)
    expect((await postErase(admin, erasePath(holder), FULL)).statusCode).toBe(303)
    expect(await loginRow(admin, person.loginId)).toEqual({
      sign_in: person.signIn,
      email: null,
      name_fa: '',
      name_en: '',
      first_en: '',
      password_hash: before?.password_hash,
      status: 'active',
    })
    expect(await linkedIds(admin, person.loginId)).toEqual([child])
  })

  it.each(['guardian', 'spouse'])(
    'linked as %s: the login loses the link only',
    async (relationship) => {
      const { admin, person, holder, child } = await seed(relationship)
      const before = await loginRow(admin, person.loginId)
      expect((await postErase(admin, erasePath(holder), FULL)).statusCode).toBe(303)
      expect(await loginRow(admin, person.loginId)).toEqual(before)
      expect(await linkedIds(admin, person.loginId)).toEqual([child])
    },
  )
})

describe('bugs cr-11-sit4-functional-05 and -04: what the page says (R103, DS-111)', () => {
  it('names the record a kept login still opens', async () => {
    const { admin, person, holder, child } = await seed()
    await admin.get(erasePath(holder))
    expect(view(admin.calls).goes.logins).toEqual([
      {
        signIn: person.signIn,
        deleted: false,
        own: true,
        opens: [
          {
            id: child,
            number: CHILD,
            first: 'Sample',
            last: 'Child',
            firstEn: '',
            lastEn: '',
            relationship: 'child',
          },
        ],
      },
    ])
  })

  it('counts the medical part also when it is all deleted', async () => {
    const admin = await portalAs(d1(), 'admin')
    const patient = await insertPatient(admin.db, {
      number: NUMBER,
      first: 'Sample',
      last: 'Holder',
      key: 'sampleholder',
    })
    await admin.db
      .prepare(
        `INSERT INTO note (patient_id, kind, text, author, created_at)
         VALUES (?1, 'general', 'Sample note', ?2, ?3)`,
      )
      .bind(patient, admin.loginId, NOW)
      .run()
    await admin.get(erasePath(patient))
    expect(view(admin.calls)).toMatchObject({ scope: 'sealed', stays: { notes: 1 } })
    const sealed = view(admin.calls).shown
    // The same record with the switch on.
    const on = await portalAs(
      d1(),
      'admin',
      await staffWorker(d1(), {
        keepDb: true,
        configure: (c) => ({
          ...c,
          portal: { ...c.portal, medical_records_may_be_deleted: true },
        }),
      }),
    )
    await on.get(erasePath(patient))
    expect(view(on.calls)).toMatchObject({ scope: 'all', stays: { notes: 1 } })
    expect(view(on.calls).shown).not.toBe(sealed)
  })
})

describe('bug cr-11-sit4-pen-04: a page that is out of date (R103)', () => {
  /** A record whose login holds only it: the page says the sign-in goes. */
  async function alone() {
    const s = await seed()
    await s.admin.db.prepare('DELETE FROM login_patient WHERE patient_id = ?1').bind(s.child).run()
    await s.admin.get(erasePath(s.holder))
    const shown = view(s.admin.calls).shown ?? ''
    expect(shown).toMatch(/^[0-9a-f]{64}$/)
    return { ...s, shown }
  }

  it('a person added meanwhile: 409 `changed`, nothing changes; the new page is taken', async () => {
    const { admin, person, holder, child, shown } = await alone()
    await link(admin.db, person.loginId, child, 'child')
    const refused = await admin.post(erasePath(holder), { ...FULL, shown })
    expect(refused.statusCode).toBe(409)
    const page = view(admin.calls)
    expect(page.form).toMatchObject({
      problem: 'changed',
      values: { asked_by: 'desk', patient_no: NUMBER },
    })
    expect(page.form.values).not.toHaveProperty('checked')
    expect(page.goes.logins).toMatchObject([{ deleted: false }])
    expect(await rows(admin.db, 'SELECT * FROM patient_erasure')).toEqual([])
    expect((await loginRow(admin, person.loginId))?.email).toBe(EMAIL)

    const done = await admin.post(erasePath(holder), { ...FULL, shown: page.shown ?? '' })
    expect(done.statusCode).toBe(303)
  })

  it('a ticked row that has gone meanwhile is `changed`, not 404', async () => {
    const { admin, holder, shown } = await alone()
    await admin.db.prepare('UPDATE patient SET email = NULL WHERE id = ?1').bind(holder).run()
    const answer = await admin.post(erasePath(holder), {
      ...FULL,
      shown,
      also: 'booking:999999',
    })
    expect(answer.statusCode).toBe(409)
    expect(view(admin.calls).form.problem).toBe('changed')
  })

  // (cr-11 c11-frontend-developer-3-changed-with-errors; contract 1.27.12)
  it('a page that changed is `changed` also when a field is wrong at the same time', async () => {
    const { admin, person, holder, child, shown } = await alone()
    await link(admin.db, person.loginId, child, 'child')
    const answer = await admin.post(erasePath(holder), { patient_no: NUMBER, shown })
    expect(answer.statusCode).toBe(409)
    const page = view(admin.calls)
    expect(page.form.problem).toBe('changed')
    expect(page.goes.logins).toMatchObject([{ deleted: false }])
    expect(await rows(admin.db, 'SELECT * FROM patient_erasure')).toEqual([])
  })

  it('a listed row that was ticked and has gone since: `changed`, and what was typed stays', async () => {
    const { admin, holder } = await alone()
    const at = NOW + 86_400
    const booking = await insertBooking(admin.db, { ...bookingRow(at), name: 'Sample Relative' })
    await admin.db.prepare('UPDATE booking SET phone = ?2 WHERE id = ?1').bind(booking, PHONE).run()
    await admin.db.prepare('UPDATE patient SET mobile = ?2 WHERE id = ?1').bind(holder, PHONE).run()
    await admin.get(erasePath(holder))
    const page = view(admin.calls)
    const value = `booking:${String(booking)}`
    expect(page.also.map((r) => r.value)).toContain(value)
    await admin.db.prepare('DELETE FROM booking WHERE id = ?1').bind(booking).run()
    const answer = await admin.post(erasePath(holder), {
      ...FULL,
      shown: page.shown ?? '',
      also: value,
    })
    expect(answer.statusCode).toBe(409)
    expect(view(admin.calls).form).toMatchObject({
      problem: 'changed',
      values: { asked_by: 'desk', patient_no: NUMBER, also: [value] },
    })
    expect(view(admin.calls).also).toEqual([])
    expect(await rows(admin.db, 'SELECT * FROM patient_erasure')).toEqual([])
  })

  it('the batch itself writes nothing when the change comes after the page was checked', async () => {
    const { admin, person, holder, child } = await alone()
    const sql = eraseStampSql(['email'])
    const stamp = { sql, value: await eraseStamp(admin.db, sql, holder, NOW) }
    await link(admin.db, person.loginId, child, 'child')
    const request = {
      patient: holder,
      askedBy: 'desk' as const,
      at: NOW,
      author: admin.loginId,
      mayDelete: false,
      bookings: [],
      requests: [],
    }
    const ctx = { db: admin.db, now: NOW, session: null }
    expect(await erasePatient(ctx, { ...request, stamp })).toBe('changed')
    expect(await rows(admin.db, 'SELECT * FROM patient_erasure')).toEqual([])
    expect(await rows(admin.db, "SELECT * FROM audit WHERE action = 'patient_erase'")).toEqual([])
    expect((await loginRow(admin, person.loginId))?.email).toBe(EMAIL)
    expect(await linkedIds(admin, person.loginId)).toEqual([holder, child])
    // With the stamp of the present state it goes through.
    const now = { sql, value: await eraseStamp(admin.db, sql, holder, NOW) }
    expect(await erasePatient(ctx, { ...request, stamp: now })).toBe('erased')
  })
})
