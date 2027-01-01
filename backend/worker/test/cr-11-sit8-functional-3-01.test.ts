// Bug cr-11-sit8-functional-3-01 (BA-130, BA-111): on the acting page, Search shows every login
// that the suggestions show for the same text. Test data only.
import { describe, expect, it } from 'vitest'
import { run } from './helpers/forms.js'
import { insertPatient, portalAs } from './helpers/portal.js'
import { insertAccount } from './helpers/staff.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()
type Signed = Awaited<ReturnType<typeof portalAs>>
type Role = 'patient' | 'doctor' | 'assistant'

interface Names {
  nameFa?: string
  nameEn?: string
  firstEn?: string
  lastEn?: string
}
interface Model {
  items: { id: number }[]
  users: { id: number }[]
}
const drawn = (t: Signed) => t.calls.at(-1)?.vm as Model

async function login(t: Signed, signIn: string, role: Role, names: Names = {}): Promise<number> {
  const id = await insertAccount(t.db, signIn, undefined, {
    role,
    email: signIn.includes('@') ? signIn : null,
  })
  await t.db
    .prepare(
      `UPDATE login SET name_fa = ?2, name_en = ?3, first_en = ?4, last_en = ?5 WHERE id = ?1`,
    )
    .bind(id, names.nameFa ?? '', names.nameEn ?? '', names.firstEn ?? '', names.lastEn ?? '')
    .run()
  return id
}

async function ownRecord(t: Signed, id: number, number: string, last: string, key: string) {
  const patient = await insertPatient(t.db, {
    number,
    first: 'نمونه',
    last,
    key,
    mobile: '+989120000021',
  })
  await run(
    t.db,
    `INSERT INTO login_patient (login_id, patient_id, relationship, created_at)
     VALUES (${String(id)}, ${String(patient)}, 'self', 1)`,
  )
}

async function seed(t: Signed) {
  // A name the login holds itself in English; its record has a Persian name only. (The test
  // worker has an admin of its own, named maryam, who is found too.)
  const own = await login(t, '2000011', 'patient', { firstEn: 'Maryam', lastEn: 'Sample' })
  await ownRecord(t, own, '2000011', 'آزمایشی', 'نمونهازمایشی')
  const recorded = await login(t, '2000012', 'patient')
  await ownRecord(t, recorded, '2000012', 'دومی', 'نمونهدومی')
  await login(t, '9100001', 'patient', { nameEn: 'Sample Alone', nameFa: 'تنها نمونه' })
  await login(t, 'sample.doctor@example.com', 'doctor', {
    nameEn: 'Sample Doctor',
    nameFa: 'پزشک نمونه',
  })
  await login(t, 'sample.desk@example.com', 'assistant', { nameEn: 'Sample Desk' })
}

/** Typed text, the role chosen, and how many logins the suggestions show. */
const TYPED: readonly (readonly [string, string, number])[] = [
  ['maryam', '', 2],
  ['Sample', 'patient', 2],
  ['Maryam Sample', '', 1],
  ['mary', 'patient', 1],
  ['مریم', '', 0],
  ['نمونه', 'patient', 3],
  ['آزمایش', '', 1],
  ['نمونه دومی', '', 1],
  ['تنها', '', 1],
  ['sample desk', 'assistant', 1],
  ['Sample', 'doctor', 1],
  ['پزشک', '', 1],
  ['sample.doctor@example.com', '', 1],
  ['SAMPLE.DESK@example.com', '', 1],
  ['2000', '', 2],
  ['۲۰۰۰', '', 2],
  ['200 0', 'patient', 2],
  ['20000', '', 2],
  ['2000011', '', 1],
  ['9100', '', 1],
  ['910000', '', 1],
  ['+2000', '', 0],
  ['+200001', '', 0],
  ['002000', '', 0],
  ['09120000021', '', 0],
  ['+989120000021', '', 0],
  ['۰۹۱۲۰۰۰۰۰۲۱', '', 0],
  ['doctor', '', 1],
  ['2000', 'doctor', 0],
]

describe('cr-11-sit8-functional-3-01: acting-page Search finds what is suggested (BA-130)', () => {
  it('shows every suggested login in its results, for every typed text', async () => {
    const t = await portalAs(d1(), 'admin')
    await seed(t)
    for (const [q, role, count] of TYPED) {
      // Q15 and Q17 count per minute; the table is longer than one minute's searches.
      await run(t.db, 'DELETE FROM attempt')
      const label = `${q} (${role})`
      expect((await t.post('/staff/suggest/users/', { q, role })).statusCode, label).toBe(200)
      const offered = drawn(t).items.map((u) => u.id)
      expect(offered.length, `${label}: suggestions`).toBe(count)

      const res = await t.post('/staff/admin/act/', { q, role })
      // One result goes to its profile (DS-121).
      const one = /\/staff\/admin\/act\/(\d+)\/$/.exec(res.headers.location ?? '')
      expect([200, 303], label).toContain(res.statusCode)
      const found = res.statusCode === 303 ? [Number(one?.[1])] : drawn(t).users.map((u) => u.id)
      expect(found, label).toEqual(expect.arrayContaining(offered))
    }
  })
})
