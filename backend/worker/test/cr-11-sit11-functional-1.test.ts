// Bug cr-11-sit11-functional-1 (BA-167, R2b, R84): the Users filter finds a patient by the English
// spelling its English table shows, as it does by the Persian name. Test data only.
import { describe, expect, it } from 'vitest'
import { insertPatient, link, NOW, portalAs, vm } from './helpers/portal.js'
import { run } from './helpers/forms.js'
import { insertAccount } from './helpers/staff.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()
type Signed = Awaited<ReturnType<typeof portalAs>>

/** A patient login with no name of its own, linked to a record with an English spelling. */
async function spelled(
  t: Signed,
  signIn: string,
  name: { first: string; last: string; firstEn: string; lastEn: string },
  relationship = 'self',
) {
  const id = await insertAccount(t.db, signIn, undefined, { role: 'patient' })
  await run(t.db, `UPDATE login SET name_fa = '', name_en = '' WHERE id = ${String(id)}`)
  const patient = await insertPatient(t.db, {
    number: signIn,
    first: name.first,
    last: name.last,
    key: `${name.first}${name.last}`,
  })
  await t.db
    .prepare('UPDATE patient SET first_name_en = ?2, last_name_en = ?3 WHERE id = ?1')
    .bind(patient, name.firstEn, name.lastEn)
    .run()
  await link(t.db, id, patient, relationship)
  return id
}

const ARMAN = { first: 'آرمان', last: 'تستی', firstEn: 'Arman', lastEn: 'Testi' }

/** The filtered page's ids and total, and how many rows the same filter exports. */
async function find(t: Signed, q: string, prefix: '' | '/en') {
  expect((await t.post(`${prefix}/staff/admin/users/`, { q })).statusCode).toBe(200)
  const page = vm(t.calls, 'admin.users')
  const res = await t.post(`${prefix}/staff/admin/users/export/`, { q })
  expect(res.statusCode).toBe(200)
  return {
    ids: page.rows.map((r) => r.id),
    total: page.total,
    exported: res.body.split('\r\n').length - 2,
  }
}

const only = (id: number) => ({ ids: [id], total: 1, exported: 1 })
const NONE = { ids: [], total: 0, exported: 0 }

describe('cr-11-sit11-functional-1: the Users filter takes both spellings', () => {
  it.each(['', '/en'] as const)(
    '%s: each part and both, in either spelling, find the row on the page and in the export',
    async (prefix) => {
      const t = await portalAs(d1(), 'admin')
      const id = await spelled(t, '2200001', ARMAN)
      for (const q of ['Arman', 'arman', 'Testi', 'Arman Testi', 'آرمان', 'تستی', 'آرمان تستی']) {
        expect(await find(t, q, prefix), q).toEqual(only(id))
      }
    },
  )

  it('another person’s record is not found by either spelling; a removed login by neither', async () => {
    const t = await portalAs(d1(), 'admin')
    await spelled(t, '2200002', ARMAN, 'child')
    const gone = await spelled(t, '2200003', {
      first: 'نمونه',
      last: 'رفته',
      firstEn: 'Gone',
      lastEn: 'Sample',
    })
    await run(t.db, `UPDATE login SET sign_in = 'erased-00ff' WHERE id = ${String(gone)}`)
    for (const q of ['Arman', 'آرمان', 'Gone', 'Gone Sample', 'رفته']) {
      expect(await find(t, q, '/en'), q).toEqual(NONE)
    }
  })

  it('%, _ and quotes are matched as typed in the spelling', async () => {
    const t = await portalAs(d1(), 'admin')
    const id = await spelled(t, '2200004', {
      first: 'نمونه',
      last: 'نشانه',
      firstEn: "O'Brien",
      lastEn: 'Sample',
    })
    expect(await find(t, "o'brien sample", '/en')).toEqual(only(id))
    for (const q of ['%', '_', 'O%Brien', 'O_Brien', '"', "' OR 1=1 --"]) {
      expect(await find(t, q, '/en'), q).toEqual(NONE)
    }
  })

  it('the total and the pages count the rows found by the spelling', async () => {
    const t = await portalAs(d1(), 'admin')
    await t.db.batch(
      Array.from({ length: 55 }, (_, i) =>
        t.db
          .prepare(
            `INSERT INTO login (sign_in, role, name_fa, name_en, password_hash, created_at)
             VALUES (?1, 'patient', '', '', 'x', ?2)`,
          )
          .bind(String(2_300_000 + i), NOW),
      ),
    )
    await run(
      t.db,
      `INSERT INTO patient (first_name, last_name, name_key, first_name_en, last_name_en,
         created_at)
       SELECT 'نمونه', sign_in, sign_in, 'Paged', 'Sample', created_at FROM login
       WHERE sign_in GLOB '23000??'`,
    )
    await run(
      t.db,
      `INSERT INTO login_patient (login_id, patient_id, relationship, created_at)
       SELECT l.id, p.id, 'self', l.created_at FROM login l JOIN patient p ON p.last_name = l.sign_in`,
    )
    await t.post('/en/staff/admin/users/', { q: 'paged sample' })
    const first = vm(t.calls, 'admin.users')
    expect(first).toMatchObject({ total: 55, pages: 2 })
    expect(first.rows).toHaveLength(50)
    await t.post('/en/staff/admin/users/', { q: 'paged sample', page: '2' })
    expect(vm(t.calls, 'admin.users').rows).toHaveLength(5)
  })
})
