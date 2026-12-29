// cr-11-T81: the message, linking and merge pages take a chosen person (openapi.yaml Q16,
// /messages/new/, /links/new/, /merge/compare/; R63, R65, R76; BA-125). Test data only.
import type {
  AdminMergeVM,
  StaffLinkLoginVM,
  StaffNewMessageVM,
  StaffThreadVM,
} from '@clinic/shared/core'
import { describe, expect, it } from 'vitest'
import { rows, run } from './helpers/forms.js'
import { insertPatient, link, portalAs } from './helpers/portal.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()
type Signed = Awaited<ReturnType<typeof portalAs>>

const last = (t: Signed, name: string): unknown => {
  const found = t.calls.filter((c) => c.name === name).at(-1)
  if (found === undefined) throw new Error(`nothing rendered with ${name}`)
  return found.vm
}
const message = (t: Signed) => last(t, 'staffPortal.newMessage') as StaffNewMessageVM
const linking = (t: Signed) => last(t, 'staffPortal.linkLogin') as StaffLinkLoginVM
const merge = (t: Signed) => last(t, 'admin.merge') as AdminMergeVM

const count = async (t: Signed, table: 'staff_message' | 'login_patient') =>
  (await rows(t.db, `SELECT 1 FROM ${table}`)).length

const patient = (t: Signed, number: string, first: string, key: string) =>
  insertPatient(t.db, { number, first, last: 'Sample', key })

describe('cr-11-T81: a new message about a chosen patient', () => {
  const NEW = '/staff/messages/new/'
  async function setUp() {
    const s = await portalAs(d1(), 'assistant')
    const doctor = await portalAs(d1(), 'doctor', s)
    const id = await patient(s, '3900011', 'Sara', 'sarasample')
    return { s, doctor, id, fields: { to: String(doctor.loginId), text: 'keep me' } }
  }

  it('GET is an empty form; `find` with one row chooses nobody and stores nothing', async () => {
    const { s, id, fields } = await setUp()
    expect((await s.get(NEW)).statusCode).toBe(200)
    expect(message(s).patient).toEqual({ q: '', chosen: null, results: null, more: false })
    expect(message(s).staff.length).toBeGreaterThan(0)
    const res = await s.post(NEW, { ...fields, patient_q: 'sara', find: 'patient' })
    expect(res.statusCode).toBe(200)
    expect(message(s).patient).toMatchObject({ chosen: null, results: [{ id }] })
    expect(message(s).form).toMatchObject({ errors: [], values: fields })
    await s.post(NEW, { ...fields, patient: String(id), patient_q: 'sara', clear: 'patient' })
    expect(message(s).patient).toEqual({ q: '', chosen: null, results: null, more: false })
    expect(await count(s, 'staff_message')).toBe(0)
  })

  it('typed and not chosen is `choose` with the rows; unknown or merged is `invalid`', async () => {
    const { s, id, fields } = await setUp()
    let res = await s.post(NEW, { ...fields, patient_q: 'sara' })
    expect(res.statusCode).toBe(422)
    expect(message(s).form.errors).toEqual([{ field: 'patient', code: 'choose' }])
    expect(message(s).patient.results).toMatchObject([{ id }])
    const gone = await patient(s, '3900012', 'Gone', 'gonesample')
    await run(s.db, `UPDATE patient SET merged_into = ${String(id)} WHERE id = ${String(gone)}`)
    for (const bad of ['999999', 'abc', String(gone)]) {
      res = await s.post(NEW, { ...fields, patient: bad })
      expect(res.statusCode, bad).toBe(422)
      expect(message(s).form.errors, bad).toEqual([{ field: 'patient', code: 'invalid' }])
    }
    res = await s.post(NEW, { patient: String(id) })
    expect(res.statusCode).toBe(422)
    expect(message(s).form.errors.map((e) => e.field)).toEqual(['to', 'text'])
    expect(message(s).patient.chosen).toMatchObject({ id })
    expect(await count(s, 'staff_message')).toBe(0)
  })

  it('sends to the thread; the message stands on the record, read only by those of BA-69', async () => {
    const { s, doctor, id, fields } = await setUp()
    const other = await portalAs(d1(), 'assistant', s)
    const res = await s.post(NEW, { ...fields, patient: String(id) })
    expect(res.statusCode).toBe(303)
    const [made] = await rows(s.db, 'SELECT id, patient_id FROM staff_message')
    expect(made).toMatchObject({ patient_id: id })
    const thread = `/staff/messages/${String((made as { id: number }).id)}/`
    expect(res.headers.location).toBe(thread)
    expect((await doctor.get(thread)).statusCode).toBe(200)
    expect((last(doctor, 'staffPortal.thread') as StaffThreadVM).messages).toHaveLength(1)
    expect((await other.get(thread)).statusCode).toBe(404)
    expect(await rows(s.db, "SELECT patient_id FROM audit WHERE action = 'message_send'")).toEqual([
      { patient_id: id },
    ])
    // Without a patient, and an addressee who is not staff.
    expect((await s.post(NEW, fields)).statusCode).toBe(303)
    expect((await s.post(NEW, { ...fields, to: '999999' })).statusCode).toBe(404)
  })

  it('the search has the plain searches’ limit', async () => {
    const { s, fields } = await setUp()
    await run(
      s.db,
      `INSERT INTO attempt (kind, subject, at)
       WITH RECURSIVE q(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM q WHERE i < 30)
       SELECT 'search', '${String(s.loginId)}', 1797064200 - 10 FROM q`,
    )
    const res = await s.post(NEW, { ...fields, patient_q: 'sara', find: 'patient' })
    expect(res.statusCode).toBe(429)
    expect(message(s).form.problem).toBe('search_limited')
    expect(message(s).patient.results).toBeNull()
  })
})

describe('cr-11-T81: linking a record to a chosen login', () => {
  async function setUp() {
    const s = await portalAs(d1(), 'assistant')
    const holder = await portalAs(d1(), 'patient', s)
    await run(s.db, `UPDATE login SET name_en = 'Parvin' WHERE id = ${String(holder.loginId)}`)
    const id = await patient(s, '3900021', 'Sara', 'sarasample')
    return { s, holder, id, path: `/staff/patients/${String(id)}/links/new/` }
  }

  it('find lists patient logins and chooses nobody; choose, invalid and required', async () => {
    const { s, holder, path } = await setUp()
    expect((await s.get(path)).statusCode).toBe(200)
    expect(linking(s).patient).toMatchObject({ number: '3900021' })
    let res = await s.post(path, { login_q: 'parvin', find: 'login', rel: 'child' })
    expect(res.statusCode).toBe(200)
    expect(linking(s).login).toMatchObject({
      chosen: null,
      results: [{ id: holder.loginId, signIn: holder.signIn }],
    })
    expect(linking(s).form.values).toEqual({ rel: 'child' })
    res = await s.post(path, { login_q: 'parvin', rel: 'child' })
    expect(res.statusCode).toBe(422)
    expect(linking(s).form.errors).toEqual([{ field: 'login', code: 'choose' }])
    expect(linking(s).login.results).toHaveLength(1)
    res = await s.post(path, { login: '9999999' })
    expect(linking(s).form.errors).toEqual([
      { field: 'login', code: 'invalid' },
      { field: 'rel', code: 'required' },
    ])
    await s.post(path, { rel: 'child' })
    expect(linking(s).form.errors).toEqual([{ field: 'login', code: 'required' }])
    expect(await count(s, 'login_patient')).toBe(0)
  })

  it('links by the rules of `add`; 409 already_linked and self_exists keep the choice', async () => {
    const { s, holder, id, path } = await setUp()
    const send = { login: holder.signIn, rel: 'self' }
    const res = await s.post(path, send)
    expect(res.statusCode).toBe(303)
    expect(res.headers.location).toBe(`/staff/patients/${String(id)}/links/`)
    expect(
      await rows(s.db, "SELECT patient_id, target_login FROM audit WHERE action = 'link_add'"),
    ).toEqual([{ patient_id: id, target_login: holder.loginId }])
    expect((await s.post(path, send)).statusCode).toBe(409)
    expect(linking(s).form.problem).toBe('already_linked')
    expect(linking(s).login.chosen).toMatchObject({ id: holder.loginId })
    const second = await patient(s, '3900022', 'Nika', 'nikasample')
    const again = await s.post(`/staff/patients/${String(second)}/links/new/`, send)
    expect(again.statusCode).toBe(409)
    expect(linking(s).form.problem).toBe('self_exists')
  })

  it('a doctor is refused; a merged record redirects to the kept one', async () => {
    const { s, holder, id, path } = await setUp()
    const doctor = await portalAs(d1(), 'doctor', s)
    expect((await doctor.post(path, { login: holder.signIn, rel: 'self' })).statusCode).toBe(403)
    const merged = await patient(s, '3900023', 'Old', 'oldsample')
    await run(s.db, `UPDATE patient SET merged_into = ${String(id)} WHERE id = ${String(merged)}`)
    const old = `/staff/patients/${String(merged)}/links/new/`
    expect((await s.get(old)).headers.location).toBe(path)
    expect((await s.post(old, { login: holder.signIn, rel: 'self' })).statusCode).toBe(404)
    await link(s.db, holder.loginId, id)
  })
})

describe('cr-11-T81: choosing the two records of a merge (R63)', () => {
  const COMPARE = '/staff/admin/merge/compare/'
  async function setUp() {
    const s = await portalAs(d1(), 'admin')
    const keep = await patient(s, '3900031', 'Sara', 'sarasample')
    const other = await patient(s, '3900032', 'Sarah', 'sarahsample')
    await run(s.db, `UPDATE patient SET archived_at = 1 WHERE id = ${String(other)}`)
    return { s, keep, other }
  }

  it('the choose step: the record of one field is not among the rows of the other, archived marked', async () => {
    const { s, keep, other } = await setUp()
    await s.get('/staff/admin/merge/')
    const empty = { q: '', chosen: null, results: null, more: false }
    expect(merge(s).pick).toEqual({ keep: empty, other: empty })
    let res = await s.post(COMPARE, { keep: '3900031', other_q: 'sara', find: 'other' })
    expect(res.statusCode).toBe(200)
    expect(merge(s)).toMatchObject({ step: 'choose', keep: null, form: { errors: [] } })
    expect(merge(s).pick?.keep.chosen).toMatchObject({ id: keep })
    expect(merge(s).pick?.other.results).toMatchObject([{ id: other, archived: true }])
    res = await s.post(COMPARE, { keep: '3900031', other_q: 'sara' })
    expect(res.statusCode).toBe(422)
    expect(merge(s).form.errors).toEqual([{ field: 'other', code: 'choose' }])
    expect(merge(s).pick?.other.results).toHaveLength(1)
    res = await s.post(COMPARE, { keep: '3900031', other: '1234567' })
    expect(res.statusCode).toBe(422)
    expect(merge(s).form.errors).toEqual([{ field: 'other', code: 'invalid' }])
    res = await s.post(COMPARE, { keep: '3900031', other: '3900032', clear: 'keep' })
    expect(merge(s).pick).toMatchObject({ keep: empty, other: { chosen: { id: other } } })
    res = await s.post(COMPARE, { keep: '3900031', other: '3900032' })
    expect(merge(s)).toMatchObject({ step: 'compare', pick: null })
  })

  it('the search limit answers 429 on the choose step', async () => {
    const { s } = await setUp()
    await run(
      s.db,
      `INSERT INTO attempt (kind, subject, at)
       WITH RECURSIVE q(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM q WHERE i < 30)
       SELECT 'search', '${String(s.loginId)}', 1797064200 - 10 FROM q`,
    )
    const res = await s.post(COMPARE, { keep_q: 'sara', find: 'keep' })
    expect(res.statusCode).toBe(429)
    expect(merge(s).form.problem).toBe('search_limited')
  })
})
