// Bug cr-11-sit9-pen-02 (R104, BA-104; contract 1.27.17 Q11 (f) as the architect corrected it):
// a login made for the deleted record and since made the own login of another living record lost
// that person's email. It now keeps it, when that record holds the same one or the login has
// none; any other email may be the deleted person's, goes, and the page says so. Test data only.
import type { AdminEraseVM } from '@clinic/shared/core'
import { describe, expect, it } from 'vitest'
import { postErase } from './helpers/erase.js'
import { row, rows } from './helpers/forms.js'
import { insertPatient, link, PORTAL_HASH, portalAs } from './helpers/portal.js'
import { insertAccount } from './helpers/staff.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()

const NUMBER = '3870201'
const OTHER = '3870202'
const GONE = 'gone.sample@example.com'
const KEPT = 'kept.sample@example.com'
const FULL = { asked_by: 'desk', checked: 'yes', patient_no: NUMBER }
const erasePath = (pid: number) => `/staff/admin/patients/${String(pid)}/erase/`

/** Record A, deleted here, and record B; the login signs in with A's number. */
async function seed(o: { login: string | null; other: string | null; rel?: string }) {
  const admin = await portalAs(d1(), 'admin')
  const patient = await insertPatient(admin.db, {
    number: NUMBER,
    first: 'Sample',
    last: 'Gone',
    key: 'samplegone',
    email: GONE,
  })
  const other = await insertPatient(admin.db, {
    number: OTHER,
    first: 'Sample',
    last: 'Kept',
    key: 'samplekept',
    email: o.other,
  })
  const login = await insertAccount(admin.db, NUMBER, PORTAL_HASH, {
    role: 'patient',
    email: o.login,
  })
  await link(admin.db, login, other, o.rel ?? 'self')
  return { admin, patient, other, login }
}

type Seeded = Awaited<ReturnType<typeof seed>>

async function page(s: Seeded): Promise<AdminEraseVM> {
  await s.admin.get(erasePath(s.patient))
  const found = s.admin.calls.filter((c) => c.name === 'admin.erase').at(-1)
  return found?.vm as AdminEraseVM
}

const loginRow = (s: Seeded) =>
  row<{ sign_in: string; email: string | null; status: string }>(
    s.admin.db,
    `SELECT sign_in, email, status FROM login WHERE id = ${String(s.login)}`,
  )

describe('cr-11-sit9-pen-02: the login made for the record, now another record’s own', () => {
  it.each([
    ['holds that record’s email', KEPT, KEPT, KEPT],
    ['has no email, the record has one', null, KEPT, null],
    ['has no email, nor has the record', null, null, null],
  ])('%s: keeps its email, and the page does not say it goes', async (_, login, other, after) => {
    const s = await seed({ login, other })
    expect((await page(s)).goes.logins).toMatchObject([
      { signIn: NUMBER, deleted: false, own: false, opens: [{ id: s.other }] },
    ])
    expect((await postErase(s.admin, erasePath(s.patient), FULL)).statusCode).toBe(303)
    expect(await loginRow(s)).toEqual({ sign_in: NUMBER, email: after, status: 'active' })
    expect(await rows(s.admin.db, 'SELECT patient_id FROM login_patient')).toEqual([
      { patient_id: s.other },
    ])
  })

  it.each([
    ['still holds the deleted person’s email while the record has its own', GONE, KEPT, 'self'],
    ['holds an email and the record has none', GONE, null, 'self'],
    ['is linked to the other record as a parent only', KEPT, KEPT, 'mother'],
  ])('%s: the email goes, and the page says so', async (_, login, other, rel) => {
    const s = await seed({ login, other, rel })
    expect((await page(s)).goes.logins).toMatchObject([
      { signIn: NUMBER, deleted: false, own: true },
    ])
    expect((await postErase(s.admin, erasePath(s.patient), FULL)).statusCode).toBe(303)
    expect(await loginRow(s)).toEqual({ sign_in: NUMBER, email: null, status: 'active' })
    expect(
      await row(s.admin.db, `SELECT email FROM patient WHERE id = ${String(s.other)}`),
    ).toEqual({ email: other })
  })

  it('the login linked to the erased record as its own still loses the email', async () => {
    const s = await seed({ login: GONE, other: KEPT, rel: 'mother' })
    await link(s.admin.db, s.login, s.patient)
    expect((await page(s)).goes.logins).toMatchObject([{ own: true, deleted: false }])
    expect((await postErase(s.admin, erasePath(s.patient), FULL)).statusCode).toBe(303)
    expect((await loginRow(s))?.email).toBeNull()
  })

  it('an email changed between the page and the button is refused as changed', async () => {
    const s = await seed({ login: KEPT, other: KEPT })
    const shown = (await page(s)).shown ?? ''
    await s.admin.db
      .prepare('UPDATE patient SET email = ?2 WHERE id = ?1')
      .bind(s.other, 'new.sample@example.com')
      .run()
    const res = await s.admin.post(erasePath(s.patient), { ...FULL, shown })
    expect(res.statusCode).toBe(409)
    expect((await loginRow(s))?.email).toBe(KEPT)
  })
})
