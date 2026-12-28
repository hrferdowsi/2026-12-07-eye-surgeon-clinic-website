// cr-11-T15: the new fields on records, sign-up, "add a person" and change requests, search by
// either spelling and the merge, sent straight to the Worker's handlers. Test data only.
import { PHONES } from '@clinic/shared/fixtures'
import { describe, expect, it } from 'vitest'
import { encode, row, rows, run } from './helpers/forms.js'
import { insertPatient, link, portalAs, vm } from './helpers/portal.js'
import { FORM, SAME, staffVm, staffWorker } from './helpers/staff.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()

const NAME = { first: 'سارا', last: 'نمونه', first_en: 'Sara', last_en: 'Nemooneh' }
const IRAN = { tel: '0912 000 0011', tel_country: 'IR', tel_cc: '98', tel_was: 'IR' }
// The new-record form asks the agreement tick until cr-11-T24.
const CONSENT = { consent: 'on' }
const EM = {
  em_first: 'علی',
  em_last: 'نمونه',
  em_tel: '9000 0011',
  em_tel_country: 'OM',
  em_tel_cc: '968',
  em_tel_was: 'IR',
}

interface Stored {
  id: number
  first_name: string
  last_name: string
  first_name_en: string
  name_key_en: string
  em_name: string
  em_first: string
  em_last: string
  mobile: string | null
  mobile_cc: string | null
  em_tel: string | null
  em_tel_cc: string | null
  name_check: number
}
const record = (db: Parameters<typeof row>[0], id: number) =>
  row<Stored>(db, `SELECT * FROM patient WHERE id = ${String(id)}`)

const newest = (db: Parameters<typeof row>[0]) =>
  row<Stored>(db, 'SELECT * FROM patient ORDER BY id DESC LIMIT 1')

describe('cr-11-T15: staff records', () => {
  it('BA-91, BA-93, BA-95, BA-107: a new record keeps the English pair, the codes and the split contact; both spellings find it', async () => {
    const s = await portalAs(d1(), 'assistant')
    const res = await s.post('/staff/patients/new/', { ...NAME, ...IRAN, ...EM, ...CONSENT })
    expect(res.statusCode).toBe(303)
    const made = await newest(s.db)
    expect(made).toMatchObject({
      first_name: 'سارا',
      first_name_en: 'Sara',
      name_key_en: 'saranemooneh',
      em_name: 'علی نمونه',
      em_first: 'علی',
      em_last: 'نمونه',
      mobile: PHONES.mobile,
      mobile_cc: '98',
      em_tel: PHONES.foreign,
      em_tel_cc: '968',
      name_check: 0,
    })
    await s.get(`/staff/patients/${String(made?.id)}/details/`)
    const page = vm(s.calls, 'staffPortal.record')
    expect(page.body.section === 'details' && page.body.details).toMatchObject({
      firstEn: 'Sara',
      lastEn: 'Nemooneh',
      emFirst: 'علی',
      emLast: 'نمونه',
      telCc: '98',
      emTelCc: '968',
      nameCheck: false,
    })
    await s.post('/staff/find/', { q: 'nemooneh' })
    expect(staffVm(s.calls, 'staff.find').patients?.map((p) => p.id)).toEqual([made?.id])
  })

  it('a row written before cr-11 is shown with its contact name, split; an old body keeps the old rule', async () => {
    const s = await portalAs(d1(), 'assistant')
    const id = await insertPatient(s.db, {
      number: '2800001',
      first: 'سارا',
      last: 'نمونه',
      key: 'سارانمونه',
      mobile: PHONES.mobile,
    })
    await run(s.db, `UPDATE patient SET em_name = 'علی نمونه' WHERE id = ${String(id)}`)
    await s.get(`/staff/patients/${String(id)}/details/`)
    const page = vm(s.calls, 'staffPortal.record')
    expect(page.body.section === 'details' && page.body.details).toMatchObject({
      emFirst: 'علی',
      emLast: 'نمونه',
      telCc: '98',
    })
    const res = await s.post(`/staff/patients/${String(id)}/details/`, {
      first: 'سارا',
      last: 'نمونه',
      tel: '+968 9000 0011',
      em_name: 'مریم',
    })
    expect(res.statusCode).toBe(303)
    expect(await record(s.db, id)).toMatchObject({
      em_name: 'مریم',
      em_first: '',
      em_last: '',
      mobile_cc: '968',
    })
  })

  it('BA-116: «امینه الطایی» finds «أم\u064Aنة الطائ\u064A», and the same name with another phone is listed as similar', async () => {
    const s = await portalAs(d1(), 'assistant')
    const first = { first: 'أم\u064Aنة', last: 'الطائ\u064A', ...IRAN, ...CONSENT }
    expect((await s.post('/staff/patients/new/', first)).statusCode).toBe(303)
    await s.post('/staff/find/', { q: 'امینه الطایی' })
    expect(staffVm(s.calls, 'staff.find').patients).toHaveLength(1)
    const second = { first: 'امینه', last: 'الطایی', ...IRAN, ...CONSENT, tel: '0912 000 0012' }
    expect((await s.post('/staff/patients/new/', second)).statusCode).toBe(200)
    expect(vm(s.calls, 'staffPortal.similar').similar[0]?.matched).toEqual(['name'])
  })

  it('an English name equal to a stored one is listed as similar', async () => {
    const s = await portalAs(d1(), 'assistant')
    await s.post('/staff/patients/new/', { ...NAME, ...IRAN, ...CONSENT })
    const other = { first: 'Sara', last: 'Nemooneh', ...IRAN, ...CONSENT, tel: '0912 000 0012' }
    expect((await s.post('/staff/patients/new/', other)).statusCode).toBe(200)
    expect(vm(s.calls, 'staffPortal.similar').similar[0]?.matched).toEqual(['name'])
  })
})

describe('cr-11-T15: sign-up and add a person', () => {
  it('BA-91, BA-95: sign-up stores the English pair and the code; a code nobody uses is refused', async () => {
    const t = await staffWorker(d1())
    const signUp = (body: Record<string, string>) =>
      t.app.inject({
        method: 'POST',
        url: '/sign-up/',
        headers: { 'content-type': FORM, ...SAME },
        payload: encode(body),
      })
    const bad = await signUp({
      ...NAME,
      ...IRAN,
      tel_country: 'other',
      tel_cc: '999',
      consent: 'on',
    })
    expect(bad.statusCode).toBe(422)
    expect((await signUp({ ...NAME, ...IRAN, consent: 'on' })).statusCode).toBe(200)
    expect(await newest(t.db)).toMatchObject({
      first_name_en: 'Sara',
      mobile_cc: '98',
      em_first: '',
    })
  })

  it('a person added in the portal keeps the English pair', async () => {
    const s = await portalAs(d1(), 'patient')
    const res = await s.post('/en/portal/people/new/', {
      ...NAME,
      rel: 'child',
      birth_year: '2020',
      birth_month: '3',
      birth_day: '4',
    })
    expect(res.statusCode).toBe(303)
    expect(await newest(s.db)).toMatchObject({ first_name_en: 'Sara', name_key_en: 'saranemooneh' })
  })
})

describe('cr-11-T15: change requests', () => {
  async function patient() {
    const s = await portalAs(d1(), 'patient')
    const id = await insertPatient(s.db, {
      number: '2800002',
      first: 'سارا',
      last: 'نمونه',
      key: 'سارانمونه',
      mobile: PHONES.mobile,
    })
    await link(s.db, s.loginId, id)
    return { s, id }
  }
  const proposed = async (s: Awaited<ReturnType<typeof patient>>['s']) =>
    (await rows<{ proposed: string }>(s.db, 'SELECT proposed FROM admin_request')).map(
      (r) => JSON.parse(r.proposed) as { field: string; old: string; new: string }[],
    )
  async function approve(db: Awaited<ReturnType<typeof patient>>['s']) {
    const admin = await portalAs(d1(), 'admin', db)
    const rid = (await row<{ id: number }>(admin.db, 'SELECT id FROM admin_request'))?.id
    return admin.post(`/staff/admin-requests/${String(rid)}/decide/`, { decision: 'done' })
  }

  it('the English pair, the contact pair and a foreign number are asked and applied with what follows', async () => {
    const { s, id } = await patient()
    const res = await s.post('/portal/details/change/', {
      first_en: 'Sara',
      last_en: 'Nemooneh',
      ...EM,
      tel: '9000 0012',
      tel_country: 'OM',
      tel_cc: '968',
      tel_was: 'IR',
    })
    expect(res.statusCode).toBe(303)
    expect((await proposed(s))[0]?.map((r) => r.field)).toEqual([
      'tel',
      'em_tel',
      'first_en',
      'last_en',
      'em_first',
      'em_last',
    ])
    expect((await approve(s)).statusCode).toBe(303)
    expect(await record(s.db, id)).toMatchObject({
      mobile: PHONES.foreign2,
      mobile_cc: '968',
      em_tel_cc: '968',
      first_name_en: 'Sara',
      name_key_en: 'saranemooneh',
      em_name: 'علی نمونه',
      em_first: 'علی',
    })
  })

  it('a page from before cr-11 asks by em_name: one row, and the old split is emptied', async () => {
    const { s, id } = await patient()
    await run(
      s.db,
      `UPDATE patient SET em_name = 'علی نمونه', em_first = 'علی', em_last = 'نمونه'
       WHERE id = ${String(id)}`,
    )
    expect((await s.post('/portal/details/change/', { em_name: 'مریم' })).statusCode).toBe(303)
    expect((await proposed(s))[0]).toEqual([{ field: 'em_name', old: 'علی نمونه', new: 'مریم' }])
    expect((await approve(s)).statusCode).toBe(303)
    expect(await record(s.db, id)).toMatchObject({ em_name: 'مریم', em_first: '', em_last: '' })
  })

  it('nothing changed stays nothing changed for a record with a contact pair', async () => {
    const { s, id } = await patient()
    await run(
      s.db,
      `UPDATE patient SET em_name = 'علی نمونه', em_first = 'علی', em_last = 'نمونه'
       WHERE id = ${String(id)}`,
    )
    expect((await s.post('/portal/details/change/', { city: '' })).statusCode).toBe(409)
    expect(vm(s.calls, 'portal.change').form.problem).toBe('nothing_changed')
  })
})

describe('cr-11-T15: merge', () => {
  it('compares the English pair and moves the picked columns with what goes with them', async () => {
    const s = await portalAs(d1(), 'admin')
    await s.post('/staff/patients/new/', { ...NAME, ...IRAN, ...CONSENT })
    const keep = (await newest(s.db))?.id ?? 0
    const second = {
      first: 'مریم',
      last: 'نمونه',
      first_en: 'Maryam',
      last_en: 'Nemooneh',
      tel: '+968 9000 0011',
      ...EM,
      ...CONSENT,
      anyway: 'yes',
    }
    expect((await s.post('/staff/patients/new/', second)).statusCode).toBe(303)
    const other = (await newest(s.db))?.id ?? 0
    const res = await s.post('/staff/admin/merge/confirm/', {
      keep: String(keep),
      other: String(other),
      sure: 'yes',
      pick_first_en: 'other',
      pick_tel: 'other',
      pick_em_name: 'other',
    })
    expect(res.statusCode).toBe(303)
    expect(await record(s.db, keep)).toMatchObject({
      first_name: 'سارا',
      first_name_en: 'Maryam',
      name_key_en: 'maryamnemooneh',
      mobile: PHONES.foreign,
      mobile_cc: '968',
      em_first: 'علی',
      em_last: 'نمونه',
    })
  })
})
