// cr-11-T175 for logins (bug cr-11-sit10-functional-3; openapi.yaml Q25, BA-167): an English page
// names a patient's login by the English spelling on its record when both parts are there. Test
// data only.
import type { PatientRowVM } from '@clinic/shared/core'
import { describe, expect, it } from 'vitest'
import { suggestionOfRow } from '../src/http/pick.js'
import { run } from './helpers/forms.js'
import { insertPatient, link, portalAs } from './helpers/portal.js'
import { insertAccount } from './helpers/staff.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()
type Signed = Awaited<ReturnType<typeof portalAs>>

interface Named {
  id: number
  name: string
  typed?: string
}
interface Model {
  users: Named[]
  items: Named[]
  chrome: { me: { name: string }; acting: { as: string } | null }
}
const drawn = (t: Signed) => t.calls.at(-1)?.vm as Model

async function patientLogin(t: Signed, signIn: string, firstEn: string, lastEn: string) {
  const id = await insertAccount(t.db, signIn, undefined, { role: 'patient' })
  await run(t.db, `UPDATE login SET name_fa = '', name_en = '' WHERE id = ${String(id)}`)
  const patient = await insertPatient(t.db, {
    number: signIn,
    first: 'نمونه',
    last: `شماره${signIn}`,
    key: `نمونهشماره${signIn}`,
  })
  await t.db
    .prepare('UPDATE patient SET first_name_en = ?2, last_name_en = ?3 WHERE id = ?1')
    .bind(patient, firstEn, lastEn)
    .run()
  await link(t.db, id, patient)
  return id
}

const typed = (signIn: string) => `نمونه شماره${signIn}`

/** A whole spelling, none, and half of one; and the name each language's pages show. */
const PEOPLE = [
  { signIn: '2100001', firstEn: 'Sample', lastEn: 'Spelled', en: 'Sample Spelled' },
  { signIn: '2100002', firstEn: '', lastEn: '', en: null },
  { signIn: '2100003', firstEn: 'Sample', lastEn: '', en: null },
] as const

async function seed(t: Signed) {
  const ids = new Map<string, number>()
  for (const p of PEOPLE) ids.set(p.signIn, await patientLogin(t, p.signIn, p.firstEn, p.lastEn))
  return (signIn: string) => ids.get(signIn) ?? 0
}

/** What the row of a person holds on a page of `lang`: `typed` only beside a spelling. */
function expected(p: (typeof PEOPLE)[number], lang: 'fa' | 'en') {
  return lang === 'en' && p.en !== null
    ? { name: p.en, typed: typed(p.signIn) }
    : { name: typed(p.signIn) }
}

const nameOnly = ({ name, typed }: Named) => (typed === undefined ? { name } : { name, typed })

describe('cr-11-T175: a login on an English page (Q25, BA-167)', () => {
  it.each(['fa', 'en'] as const)(
    '%s: the acting page and the look-ups of logins name each person',
    async (lang) => {
      const t = await portalAs(d1(), 'admin')
      const id = await seed(t)
      const prefix = lang === 'en' ? '/en' : ''

      const found = await t.post(`${prefix}/staff/admin/act/`, { q: '', role: 'patient' })
      expect(found.statusCode).toBe(200)
      const page = drawn(t).users
      for (const p of PEOPLE) {
        const row = page.find((u) => u.id === id(p.signIn))
        expect(row && nameOnly(row), p.signIn).toEqual(expected(p, lang))
      }

      // The same three by the look-up of every login and of patient logins only.
      for (const path of ['users', 'logins']) {
        const res = await t.post(`${prefix}/staff/suggest/${path}/`, { q: '2100', role: '' })
        expect(res.statusCode).toBe(200)
        const items = drawn(t).items
        for (const p of PEOPLE) {
          const row = items.find((u) => u.id === id(p.signIn))
          expect(row && nameOnly(row), `${path} ${p.signIn}`).toEqual(expected(p, lang))
        }
      }
    },
  )

  it('searching still reads the name as typed, and a login’s own name stays first', async () => {
    const t = await portalAs(d1(), 'admin')
    const id = await seed(t)
    await run(t.db, `UPDATE login SET name_en = 'Own Name' WHERE id = ${String(id('2100001'))}`)
    await t.post('/en/staff/suggest/users/', { q: 'شماره2100', role: '' })
    const items = drawn(t).items
    expect(items).toHaveLength(3)
    const own = items.find((u) => u.id === id('2100001'))
    expect(own && nameOnly(own)).toEqual({ name: 'Own Name' })
  })

  it.each(PEOPLE)('acting as $signIn: the chrome names the person on the page', async (p) => {
    const t = await portalAs(d1(), 'admin')
    const id = await seed(t)
    const reason = 'checking the page with the patient'
    const started = await t.post(`/staff/admin/act/${String(id(p.signIn))}/`, { reason })
    expect(started.statusCode).toBe(303)

    for (const [url, name] of [
      ['/en/portal/profile/', p.en ?? typed(p.signIn)],
      ['/portal/profile/', typed(p.signIn)],
    ] as const) {
      expect((await t.get(url)).statusCode, url).toBe(200)
      expect(drawn(t).chrome.me.name, url).toBe(name)
      expect(drawn(t).chrome.acting?.as, url).toBe(name)
    }
  })

  it('a record chosen from a row of the record pages keeps its spelling', () => {
    const row = {
      id: 1,
      number: '2100001',
      first: 'نمونه',
      last: 'آزمایشی',
      verified: true,
      possibleDuplicate: false,
      archived: false,
    } as PatientRowVM
    expect(suggestionOfRow({ ...row, firstEn: 'Sample', lastEn: 'Spelled' })).toMatchObject({
      firstEn: 'Sample',
      lastEn: 'Spelled',
    })
    expect(suggestionOfRow(row)).toMatchObject({ firstEn: '', lastEn: '' })
    expect(suggestionOfRow({ ...row, firstEn: 'Sample' })).toMatchObject({
      firstEn: 'Sample',
      lastEn: '',
    })
  })
})
