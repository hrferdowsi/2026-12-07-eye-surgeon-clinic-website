// Bug cr-11-sit6-functional-01 (cr-11-T170; R103, R64, BA-104, BA-56; contract 1.27.13 Q11 f, g):
// check-ups and the next step are part of the surgical pathway. A sealed record keeps them, with
// the doctor's words, and they are in no due list or count; a stage or a check-up alone makes a
// record medical, so it is sealed and the plain delete refuses it. FIXED_NOW is 2026-12-12 12:00
// Tehran. Test data only.
import type {
  AdminEraseVM,
  AdminSealedRecordVM,
  StaffFollowUpsVM,
  StaffRecordVM,
} from '@clinic/shared/core'
import { describe, expect, it } from 'vitest'
import { chromeCounts } from '../src/db/staff.js'
import { postErase } from './helpers/erase.js'
import { row, rows } from './helpers/forms.js'
import { insertPatient, link, NOW, portalAs } from './helpers/portal.js'
import { staffWorker } from './helpers/staff.js'
import { useLocalD1, type Rendered, type TestWorker } from './helpers/worker.js'

const d1 = useLocalD1()

const NUMBER = '3830001'
const WORDS = 'Sample next step words'
const FULL = { asked_by: 'desk', checked: 'yes', patient_no: NUMBER }
const erasePath = (pid: number) => `/staff/admin/patients/${String(pid)}/erase/`
const deletePath = (pid: number) => `/staff/admin/patients/${String(pid)}/delete/`
const sealedPath = (pid: number) => `/staff/admin/sealed/${String(pid)}/`

const model = (calls: Rendered[], name: string): unknown => {
  const found = calls.filter((c) => c.name === name).at(-1)
  if (found === undefined) throw new Error(`nothing rendered with ${name}`)
  return found.vm
}
const erasePage = (t: TestWorker) => model(t.calls, 'admin.erase') as AdminEraseVM
const locked = (t: TestWorker) => model(t.calls, 'admin.sealedRecord') as AdminSealedRecordVM

async function seed() {
  const admin = await portalAs(d1(), 'admin')
  const doctor = await portalAs(d1(), 'doctor', admin)
  const patient = await insertPatient(admin.db, {
    number: NUMBER,
    first: 'Sample',
    last: 'Checkup',
    key: 'samplecheckup',
    mobile: '+989120000083',
  })
  const checkUp = async (dueOn: string, more: { cleared?: boolean } = {}) => {
    const made = await admin.db
      .prepare(
        `INSERT INTO follow_up (patient_id, kind, due_on, note, created_at, created_by, cleared_at)
         VALUES (?1, 'requested', ?2, ?3, ?4, ?5, ?6) RETURNING id`,
      )
      .bind(patient, dueOn, WORDS, NOW, doctor.loginId, more.cleared === true ? NOW : null)
      .first<{ id: number }>()
    return made?.id ?? 0
  }
  const stage = () =>
    admin.db
      .prepare(
        `INSERT INTO pathway_event (patient_id, stage, author, at)
         VALUES (?1, 'consultation', ?2, ?3)`,
      )
      .bind(patient, doctor.loginId, NOW)
      .run()
  const held = () =>
    rows<{ due_on: string; note: string; booking_id: number | null }>(
      admin.db,
      `SELECT due_on, note, booking_id FROM follow_up WHERE patient_id = ${String(patient)}
       ORDER BY due_on`,
    )
  const due = async () =>
    (await chromeCounts(admin.db, admin.loginId, '2026-12-12', 'admin')).followUpsDue
  const withSwitch = async () => {
    const on = await staffWorker(d1(), {
      keepDb: true,
      configure: (c) => ({
        ...c,
        portal: { ...c.portal, medical_records_may_be_deleted: true },
      }),
    })
    return portalAs(d1(), 'admin', on)
  }
  return { admin, doctor, patient, checkUp, stage, held, due, withSwitch }
}

describe('cr-11-sit6-functional-01: a deletion keeps the check-ups and says so', () => {
  it('the next step the doctor set stays with the locked record, with its words', async () => {
    const s = await seed()
    const set = await s.doctor.post(`/en/staff/patients/${String(s.patient)}/path/next-step/`, {
      op: 'set',
      year: '2027',
      month: '03',
      day: '15',
      note: WORDS,
    })
    expect(set.statusCode).toBe(303)
    await s.checkUp('2026-12-01', { cleared: true })

    await s.admin.get(erasePath(s.patient))
    expect(erasePage(s.admin)).toMatchObject({ scope: 'sealed', stays: { followUps: 2 } })
    expect((await postErase(s.admin, erasePath(s.patient), FULL)).statusCode).toBe(303)
    expect((await s.held()).map((f) => f.note)).toEqual([WORDS, WORDS])

    await s.admin.get(sealedPath(s.patient))
    expect(locked(s.admin).followUps).toEqual([
      { dueOn: '2026-12-01', kind: 'requested', interval: null, note: WORDS, cleared: true },
      { dueOn: '2027-03-15', kind: 'requested', interval: null, note: WORDS, cleared: false },
    ])
  })

  it('a locked record’s check-up is in no count or due list, and nothing can be booked on it', async () => {
    const s = await seed()
    const id = await s.checkUp('2026-12-01')
    const assistant = await portalAs(d1(), 'assistant', s.admin)
    const list = async () => {
      await assistant.get('/staff/follow-ups/')
      return (model(assistant.calls, 'staffPortal.followUps') as StaffFollowUpsVM).items
    }
    expect([await s.due(), (await list()).length]).toEqual([1, 1])
    expect((await postErase(s.admin, erasePath(s.patient), FULL)).statusCode).toBe(303)
    expect([await s.due(), (await list()).length]).toEqual([0, 0])
    expect((await assistant.get(`/staff/follow-ups/${String(id)}/book/`)).statusCode).toBe(404)
    const booked = await assistant.post('/staff/bookings/new/', {
      patient: String(s.patient),
      follow_up: String(id),
      doctor: '1',
      slot: '2026-12-14T16:00',
      first: 'Sample',
      last: 'Checkup',
      tel: '09120000083',
      reason: 'eyelids',
    })
    expect(booked.statusCode).toBeGreaterThanOrEqual(400)
    expect(await rows(assistant.db, 'SELECT id FROM booking')).toEqual([])
    expect((await s.held()).map((f) => f.booking_id)).toEqual([null])
  })

  it('a check-up booked on a visit the deletion cancels is no longer booked', async () => {
    const s = await seed()
    const id = await s.checkUp('2027-01-10')
    const at = NOW + 30 * 86_400
    const booking = await s.admin.db
      .prepare(
        `INSERT INTO booking (reference, view_key, starts_at, ends_at, name, phone, is_child,
           reason, lang, source, created_at, patient_id, doctor_id)
         VALUES ('12000001', 'view-000000000000000083', ?1, ?1 + 900, 'Sample', '+989120000083', 0,
           'other', 'fa', 'web', ?2, ?3, 1) RETURNING id`,
      )
      .bind(at, NOW, s.patient)
      .first<{ id: number }>()
    await s.admin.db
      .prepare('UPDATE follow_up SET booking_id = ?2 WHERE id = ?1')
      .bind(id, booking?.id ?? 0)
      .run()
    expect((await postErase(s.admin, erasePath(s.patient), FULL)).statusCode).toBe(303)
    expect((await s.held()).map((f) => f.booking_id)).toEqual([null])
  })

  it.each(['a check-up', 'a stage of the pathway'])(
    '%s alone: the plain delete is 409 not_empty and the deletion locks the record',
    async (what) => {
      const s = await seed()
      await (what === 'a check-up' ? s.checkUp('2027-03-15') : s.stage())
      const refused = await s.admin.post(deletePath(s.patient), {
        sure: 'yes',
        reason: 'Sample mistake',
        patient_no: NUMBER,
      })
      expect(refused.statusCode).toBe(409)
      const record = model(s.admin.calls, 'staffPortal.record') as StaffRecordVM
      expect(record.body.section === 'details' && record.body.form.problem).toBe('not_empty')
      expect((await postErase(s.admin, erasePath(s.patient), FULL)).statusCode).toBe(303)
      expect(await row(s.admin.db, `SELECT scope FROM patient_erasure`)).toEqual({
        scope: 'sealed',
      })
    },
  )

  it('with the switch on they are deleted with the medical part, on the erase page', async () => {
    const s = await seed()
    await s.checkUp('2027-03-15')
    const admin = await s.withSwitch()
    expect((await postErase(admin, erasePath(s.patient), FULL)).statusCode).toBe(303)
    expect(await s.held()).toEqual([])
  })

  it('and later from the locked record', async () => {
    const s = await seed()
    await s.checkUp('2027-03-15')
    expect((await postErase(s.admin, erasePath(s.patient), FULL)).statusCode).toBe(303)
    expect(await s.held()).toHaveLength(1)
    const admin = await s.withSwitch()
    const done = await admin.post(sealedPath(s.patient), { sure: 'yes', patient_no: NUMBER })
    expect(done.statusCode).toBe(303)
    expect(await s.held()).toEqual([])
  })

  it('a check-up set after the page was shown: 409 `changed`', async () => {
    const s = await seed()
    await s.stage()
    await s.admin.get(erasePath(s.patient))
    const shown = erasePage(s.admin).shown ?? ''
    await s.checkUp('2027-03-15')
    const answer = await s.admin.post(erasePath(s.patient), { ...FULL, shown })
    expect(answer.statusCode).toBe(409)
    expect(erasePage(s.admin).form.problem).toBe('changed')
    expect(await rows(s.admin.db, 'SELECT * FROM patient_erasure')).toEqual([])
  })

  it.each([
    ['self', true],
    ['guardian', false],
  ])('Q11 (f): a login linked as %s has own %s', async (relationship, own) => {
    const s = await seed()
    const person = await portalAs(d1(), 'patient', s.admin)
    await link(s.admin.db, person.loginId, s.patient, relationship)
    await s.admin.get(erasePath(s.patient))
    expect(erasePage(s.admin).goes.logins).toEqual([{ signIn: person.signIn, deleted: true, own }])
  })
})
