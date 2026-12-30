// Bugs cr-11-sit2-pen-01 (two links saved at once) and cr-11-sit2-functional-3-03 (the patient's
// forms after another record was opened in a second tab; contract 1.27.9). Test data only.
import type { PortalChangeVM, PortalDetailsVM, PortalRecordVM } from '@clinic/shared/core'
import { describe, expect, it } from 'vitest'
import { rows } from './helpers/forms.js'
import { insertPatient, link, portalAs, vm } from './helpers/portal.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()

let numbers = 5_100_000
async function record(db: Parameters<typeof insertPatient>[0], first = 'Sample') {
  numbers += 1
  return insertPatient(db, {
    number: String(numbers),
    first,
    last: 'Sample',
    key: `${first.toLowerCase()}sample`,
  })
}

describe('bug cr-11-sit2-pen-01: two links saved at the same moment (409 self_exists)', () => {
  async function setUp() {
    const assistant = await portalAs(d1(), 'assistant')
    const admin = await portalAs(d1(), 'admin', assistant)
    const one = await portalAs(d1(), 'patient', assistant)
    const two = await portalAs(d1(), 'patient', assistant)
    return { assistant, admin, one, two, db: assistant.db }
  }
  const linksOf = (db: Parameters<typeof rows>[0], patient: number) =>
    rows<{ login_id: number; relationship: string }>(
      db,
      `SELECT login_id, relationship FROM login_patient WHERE patient_id = ${String(patient)}`,
    )
  const added = (db: Parameters<typeof rows>[0], patient: number) =>
    rows(db, `SELECT id FROM audit WHERE action = 'link_add' AND patient_id = ${String(patient)}`)

  const forms = [
    { name: 'the links section', path: 'links/', body: { op: 'add' } },
    { name: 'the page with the look-up', path: 'links/new/', body: {} },
  ]

  for (const form of forms) {
    it(`${form.name}: two logins as self give one self link and one 409`, async () => {
      const { assistant, admin, one, two, db } = await setUp()
      for (let round = 0; round < 5; round += 1) {
        const id = await record(db)
        const path = `/staff/patients/${String(id)}/${form.path}`
        // Each login may hold one self link only: a fresh pair of logins for every round.
        const logins = round === 0 ? [one, two] : [await more(assistant), await more(assistant)]
        const results = await Promise.all(
          [assistant, admin].map((staff, i) =>
            staff.post(path, { ...form.body, login: logins[i]?.signIn ?? '', rel: 'self' }),
          ),
        )
        expect(results.map((r) => r.statusCode).sort(), `round ${String(round)}`).toEqual([
          303, 409,
        ])
        expect(await linksOf(db, id)).toHaveLength(1)
        expect(await added(db, id)).toHaveLength(1)
      }
    })

    it(`${form.name}: the same link twice gives one link and one 409, not 500`, async () => {
      const { assistant, admin, one, db } = await setUp()
      for (const rel of ['self', 'father']) {
        const id = await record(db)
        const path = `/staff/patients/${String(id)}/${form.path}`
        const results = await Promise.all(
          [assistant, admin].map((staff) =>
            staff.post(path, { ...form.body, login: one.signIn, rel }),
          ),
        )
        expect(results.map((r) => r.statusCode).sort(), rel).toEqual([303, 409])
        expect(await linksOf(db, id)).toHaveLength(1)
        expect(await added(db, id)).toHaveLength(1)
        await db.prepare('DELETE FROM login_patient').run()
      }
    })
  }

  for (const op of ['own_login', 'new_login']) {
    it(`${op} twice: one login, one self link, one 409 and no password on it`, async () => {
      const { assistant, admin, db } = await setUp()
      const id = await record(db)
      const path = `/staff/patients/${String(id)}/links/`
      const results = await Promise.all([assistant.post(path, { op }), admin.post(path, { op })])
      expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409])
      expect(await linksOf(db, id)).toHaveLength(1)
      expect(await added(db, id)).toHaveLength(1)
      expect(await rows(db, "SELECT id FROM audit WHERE action = 'login_create'")).toHaveLength(1)
      // Both sessions are on one Worker, so one list holds every render.
      const shown = assistant.calls.filter((c) => c.name === 'staffPortal.oneTimePassword')
      expect(shown).toHaveLength(1)
    })
  }

  it('own_login at the same moment as another self link: one self link and no login without it', async () => {
    const { assistant, admin, one, db } = await setUp()
    for (let round = 0; round < 5; round += 1) {
      const id = await record(db)
      const path = `/staff/patients/${String(id)}/links/`
      const login = round === 0 ? one : await more(assistant)
      const logins = async () => (await rows(db, 'SELECT id FROM login')).length
      const before = await logins()
      const [own, add] = await Promise.all([
        assistant.post(path, { op: 'own_login' }),
        admin.post(path, { op: 'add', login: login.signIn, rel: 'self' }),
      ])
      expect([own.statusCode, add.statusCode].filter((s) => s === 409)).toHaveLength(1)
      expect(await linksOf(db, id)).toHaveLength(1)
      // A login is made only together with its link.
      expect(await logins()).toBe(before + (own.statusCode === 200 ? 1 : 0))
    }
  })

  const more = (on: Awaited<ReturnType<typeof portalAs>>) => portalAs(d1(), 'patient', on)
})

describe('bug cr-11-sit2-functional-3-03: another record was opened in a second tab', () => {
  async function setUp() {
    const mother = await portalAs(d1(), 'patient')
    const self = await record(mother.db, 'Mina')
    const son = await record(mother.db, 'Omid')
    const stranger = await record(mother.db, 'Other')
    await link(mother.db, mother.loginId, self)
    await link(mother.db, mother.loginId, son, 'mother')
    // Tab A is drawn for her own record, tab B then opens the son's.
    expect((await mother.post('/en/portal/switch/', { patient: String(son) })).statusCode).toBe(303)
    return { mother, self, son, stranger, db: mother.db }
  }
  const messages = (db: Parameters<typeof rows>[0]) =>
    rows(db, 'SELECT patient_id, text FROM patient_message')
  const requests = (db: Parameters<typeof rows>[0]) =>
    rows(db, 'SELECT kind, patient_id FROM admin_request')
  /** Not the open record, another person's, one that does not exist, and what is no number. */
  const bad = (self: number, stranger: number) => [
    String(self),
    String(stranger),
    '999999',
    '',
    'abc',
    '-1',
    '1.5',
  ]

  it('reply: 409 `other_record`, nothing written, the text kept; the open record stays', async () => {
    const { mother, self, son, stranger, db } = await setUp()
    for (const sent of bad(self, stranger)) {
      const res = await mother.post('/en/portal/record/reply/', {
        record: sent,
        text: 'Sample words',
      })
      expect(res.statusCode, sent).toBe(409)
      const page: PortalRecordVM = vm(mother.calls, 'portal.record')
      expect(page.open?.id, sent).toBe(son)
      expect(page.form, sent).toMatchObject({
        problem: 'other_record',
        errors: [],
        values: { text: 'Sample words' },
      })
    }
    // An empty text of another record's page is answered the same way.
    const empty = await mother.post('/en/portal/record/reply/', { record: String(self), text: '' })
    expect(empty.statusCode).toBe(409)
    expect(await messages(db)).toEqual([])
    expect(await rows(db, "SELECT id FROM audit WHERE action = 'talk_write'")).toEqual([])
  })

  it('reply: the open record, or no `record` at all, is written as before', async () => {
    const { mother, son, db } = await setUp()
    const named = { record: String(son), text: 'First' }
    expect((await mother.post('/en/portal/record/reply/', named)).statusCode).toBe(303)
    expect((await mother.post('/en/portal/record/reply/', { text: 'Second' })).statusCode).toBe(303)
    expect(await messages(db)).toEqual([
      { patient_id: son, text: 'First' },
      { patient_id: son, text: 'Second' },
    ])
  })

  it('change: 409 `other_record`, nothing written, nothing of the other form comes back', async () => {
    const { mother, self, son, stranger, db } = await setUp()
    for (const sent of bad(self, stranger)) {
      const res = await mother.post('/en/portal/details/change/', {
        record: sent,
        city: 'Sampletown',
        email: 'not an address',
      })
      expect(res.statusCode, sent).toBe(409)
      const page: PortalChangeVM = vm(mother.calls, 'portal.change')
      expect(page.open?.id, sent).toBe(son)
      expect(page.form, sent).toMatchObject({ problem: 'other_record', errors: [], values: {} })
      expect(JSON.stringify({ ...page, chrome: null }), sent).not.toContain('Sampletown')
    }
    expect(await requests(db)).toEqual([])
    const ok = await mother.post('/en/portal/details/change/', {
      record: String(son),
      city: 'Sampletown',
    })
    expect(ok.statusCode).toBe(303)
    expect(await requests(db)).toEqual([{ kind: 'detail_change', patient_id: son }])
  })

  it('erase: 409 `other_record` with the details of the open record, nothing written', async () => {
    const { mother, self, son, stranger, db } = await setUp()
    for (const sent of bad(self, stranger)) {
      // With and without the button's `sure`, another record's page is answered the same way.
      for (const body of [{ record: sent, sure: 'yes' }, { record: sent }]) {
        const res = await mother.post('/en/portal/erase/', body)
        expect(res.statusCode, sent).toBe(409)
        const page: PortalDetailsVM = vm(mother.calls, 'portal.details')
        expect(page.open?.id, sent).toBe(son)
        expect(page.problem, sent).toBe('other_record')
        expect(page.eraseWaiting, sent).toBe(false)
      }
    }
    // Without `sure` the open record's own page is still 422, with no problem.
    const unsure = await mother.post('/en/portal/erase/', { record: String(son) })
    expect(unsure.statusCode).toBe(422)
    const again: PortalDetailsVM = vm(mother.calls, 'portal.details')
    expect(again.problem).toBeUndefined()
    expect(await requests(db)).toEqual([])
    const ok = await mother.post('/en/portal/erase/', { record: String(son), sure: 'yes' })
    expect(ok.statusCode).toBe(303)
    expect(await requests(db)).toEqual([{ kind: 'delete', patient_id: son }])
  })
})
