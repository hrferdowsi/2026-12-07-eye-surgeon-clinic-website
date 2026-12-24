// cr-8-T26: general and private notes, their versions, withdrawal and sharing, through the fetch
// handler on local D1 (R73 to R75, R78; BA-66, BA-67, BA-68, BA-71; R58; openapi.yaml
// /{plang}/staff/patients/{pid}/care/, .../private/, /{plang}/staff/notes/{nid}/{op}/,
// .../versions/, /{plang}/portal/record/; P9, P13, P14). Test data only: names marked نمونه or
// Sample, example.com emails.
import type { EntryVM, PortalRecordVM, StaffRecordVM, StaffVersionsVM } from '@clinic/shared/core'
import { describe, expect, it } from 'vitest'
import { noteForm, noteTextForm } from '../src/notes/index.js'
import { row, rows } from './helpers/forms.js'
import { insertPatient, link, portalAs, vm } from './helpers/portal.js'
import { useLocalD1, type Rendered, type TestWorker } from './helpers/worker.js'

const d1 = useLocalD1()

let made = 0

async function record(t: TestWorker): Promise<number> {
  made += 1
  return insertPatient(t.db, {
    number: String(2_700_100 + made),
    first: 'Sample',
    last: `Notes${String(made)}`,
    key: `samplenotes${String(made)}`,
  })
}

const entriesOf = (r: StaffRecordVM): EntryVM[] =>
  r.body.section === 'care' || r.body.section === 'private' ? r.body.entries : []

/** The model of the last render `name`, for views helpers/portal.ts does not list. */
function last(calls: Rendered[], name: string): unknown {
  const found = calls.filter((c) => c.name === name).at(-1)
  if (found === undefined) throw new Error(`nothing rendered with ${name}`)
  return found.vm
}

const recordVm = (calls: Rendered[]) => last(calls, 'portal.record') as PortalRecordVM

const newestNote = async (t: TestWorker): Promise<number> =>
  (await row<{ id: number }>(t.db, 'SELECT max(id) AS id FROM note'))?.id ?? 0

interface Line {
  action: string
  actor: number | null
  acting_admin: number | null
  fields: string
}

const noteLines = (t: TestWorker) =>
  rows<Line>(
    t.db,
    "SELECT action, actor, acting_admin, fields FROM audit WHERE action LIKE 'note_%' ORDER BY id",
  )

describe('cr-8-T26: the note form (BA-66)', () => {
  it('BA-66: text required, at most 4 000 code points; a heading is empty or a configured key', () => {
    const headings = ['allergies', 'history']
    expect(noteForm({ text: 'ن'.repeat(4000) }, headings).ok).toBe(true)
    expect(noteForm({ text: 'ن'.repeat(4001) }, headings)).toMatchObject({
      ok: false,
      errors: [{ field: 'text', code: 'too_long' }],
    })
    expect(noteForm({ text: '  ' }, headings)).toMatchObject({
      ok: false,
      errors: [{ field: 'text', code: 'required' }],
    })
    expect(noteForm({ text: 'Sample', heading: 'gossip' }, headings)).toMatchObject({
      ok: false,
      errors: [{ field: 'heading', code: 'invalid' }],
    })
    expect(noteForm({ text: 'Sample\r\nline two', heading: 'allergies' }, headings)).toMatchObject({
      ok: true,
      heading: 'allergies',
      text: 'Sample\nline two',
    })
  })

  it('rule 6 (bug cr-8-sit6-pen-01): NUL, ESC, U+0085 and U+2028 are removed before the checks and from what is stored; 4 000 letters plus a NUL is accepted', () => {
    expect(noteForm({ text: 'a\u0000b\u001bc\u0085d\u2028e\nf' }, [])).toMatchObject({
      ok: true,
      text: 'abcde\nf',
    })
    expect(noteTextForm({ text: 'edit\u0000x' })).toEqual({ ok: true, text: 'editx' })
    expect(noteForm({ text: `${'a'.repeat(4000)}\u0000` }, [])).toMatchObject({
      ok: true,
      text: 'a'.repeat(4000),
    })
    expect(noteForm({ text: '\u0000\u2029' }, [])).toMatchObject({
      ok: false,
      errors: [{ field: 'text', code: 'required' }],
    })
  })
})

describe('cr-8-T26: general notes (R73, BA-66)', () => {
  it('BA-66: a doctor, an assistant and the admin each write a general note and all three see all three; the patient sees none; a 4,001-character note is 422, not 413', async () => {
    const doctor = await portalAs(d1(), 'doctor')
    const assistant = await portalAs(d1(), 'assistant', doctor)
    const admin = await portalAs(d1(), 'admin', doctor)
    const patient = await portalAs(d1(), 'patient', doctor)
    const pid = await record(doctor)
    await link(doctor.db, patient.loginId, pid)
    const care = `/staff/patients/${String(pid)}/care/`

    for (const [who, text] of [
      [doctor, 'Sample note by the doctor'],
      [assistant, 'Sample note by the assistant'],
      [admin, 'Sample note by the admin'],
    ] as const) {
      const res = await who.post(care, { text })
      expect(res.statusCode, text).toBe(303)
      expect(res.headers.location).toBe(care)
    }
    for (const who of [doctor, assistant, admin]) {
      expect((await who.get(care)).statusCode).toBe(200)
      const page = vm(who.calls, 'staffPortal.record')
      expect(page.sections).toEqual(expect.arrayContaining(['care', 'private']))
      expect(entriesOf(page).map((e) => e.text)).toEqual([
        'Sample note by the admin',
        'Sample note by the assistant',
        'Sample note by the doctor',
      ])
    }
    // The doctor's own entry has its controls; another's has none.
    await doctor.get(care)
    const mine = entriesOf(vm(doctor.calls, 'staffPortal.record'))
    expect(mine[2]?.can).toEqual({ edit: true, withdraw: true, share: true, versions: false })
    expect(mine[1]?.can).toEqual({ edit: false, withdraw: false, share: false, versions: false })
    expect(mine[2]?.author.login).toMatchObject({ id: doctor.loginId, role: 'doctor' })

    expect((await patient.get('/portal/record/')).statusCode).toBe(200)
    expect(recordVm(patient.calls).shared).toEqual([])
    expect(JSON.stringify(recordVm(patient.calls))).not.toContain('Sample note by')

    const long = await doctor.post(care, { text: 'ن'.repeat(4001) })
    expect(long.statusCode).toBe(422)
    const again = vm(doctor.calls, 'staffPortal.record')
    expect(again.body.section).toBe('care')
    expect(again.body.form.errors).toEqual([{ field: 'text', code: 'too_long' }])
    expect((await doctor.post(care, { text: 'ن'.repeat(4000) })).statusCode).toBe(303)
    expect(await row(doctor.db, 'SELECT count(*) AS n FROM note')).toEqual({ n: 4 })

    // R73: a note headed "allergies" sets the allergy mark in the record's head.
    await doctor.post(care, { heading: 'allergies', text: 'Sample allergy' })
    await doctor.get(care)
    expect(vm(doctor.calls, 'staffPortal.record').patient.allergy).toBe(true)
    expect((await doctor.post(`/staff/patients/999999/care/`, { text: 'Sample' })).statusCode).toBe(
      404,
    )
  })
})

describe('cr-8-T26: private notes (R74, BA-67)', () => {
  it('BA-67: doctor 1’s private note: doctor 1 and the admin see it; doctor 2 and the assistant get no entry, 404 on its versions and its controls, and search does not find it', async () => {
    const one = await portalAs(d1(), 'doctor')
    const two = await portalAs(d1(), 'doctor', one)
    const assistant = await portalAs(d1(), 'assistant', one)
    const admin = await portalAs(d1(), 'admin', one)
    const pid = await record(one)
    const secret = 'Sample private Zanjabil'
    const priv = `/staff/patients/${String(pid)}/private/`
    expect((await one.post(priv, { text: secret, heading: 'allergies' })).statusCode).toBe(303)
    const nid = await newestNote(one)
    // A private note keeps no heading, so it sets no mark that others could see.
    expect(await row(one.db, 'SELECT kind, heading FROM note')).toEqual({
      kind: 'private',
      heading: '',
    })

    for (const who of [one, admin]) {
      await who.get(priv)
      expect(entriesOf(vm(who.calls, 'staffPortal.record')).map((e) => e.text)).toEqual([secret])
    }
    for (const who of [two, assistant]) {
      expect((await who.get(priv)).statusCode).toBe(200)
      expect(entriesOf(vm(who.calls, 'staffPortal.record'))).toEqual([])
      await who.get(`/staff/patients/${String(pid)}/care/`)
      expect(vm(who.calls, 'staffPortal.record').patient.allergy).toBe(false)
      expect((await who.get(`/staff/notes/${String(nid)}/versions/`)).statusCode).toBe(404)
      for (const op of ['edit', 'withdraw', 'share', 'unshare']) {
        const res = await who.post(`/staff/notes/${String(nid)}/${op}/`, { text: 'Sample' })
        // The assistant may not share at all (403 at the guard); otherwise the note is unknown.
        const expected = who === assistant && (op === 'share' || op === 'unshare') ? 403 : 404
        expect(res.statusCode, op).toBe(expected)
      }
      await who.post('/staff/find/', { q: 'Zanjabil' })
      const found = who.calls.at(-1)?.vm as { patients: unknown[]; bookings: unknown[] }
      expect([found.patients, found.bookings]).toEqual([[], []])
    }
    expect(await row(one.db, 'SELECT text, withdrawn_at, shared_at FROM note')).toEqual({
      text: secret,
      withdrawn_at: null,
      shared_at: null,
    })
    // (1.13.0, change request note-409-problem) A withdrawn private note: 409 on the private
    // section with problem `withdrawn`, for its author.
    expect((await one.post(`/staff/notes/${String(nid)}/withdraw/`)).statusCode).toBe(303)
    expect(
      (await one.post(`/staff/notes/${String(nid)}/edit/`, { text: 'Sample' })).statusCode,
    ).toBe(409)
    const refused = vm(one.calls, 'staffPortal.record')
    expect([refused.body.section, refused.body.form.problem]).toEqual(['private', 'withdrawn'])
  })
})

describe('cr-8-T26: edits, versions and withdrawal (R75, BA-68)', () => {
  it('BA-68: doctor 2 cannot edit doctor 1’s note (403); doctor 1 edits, it shows edited, and the earlier version is readable by doctor 1 and the admin; withdrawn stays visible as withdrawn; no delete path exists', async () => {
    const one = await portalAs(d1(), 'doctor')
    const two = await portalAs(d1(), 'doctor', one)
    const admin = await portalAs(d1(), 'admin', one)
    const pid = await record(one)
    const care = `/staff/patients/${String(pid)}/care/`
    await one.post(care, { text: 'Sample first text' })
    const nid = await newestNote(one)
    const note = (op: string) => `/staff/notes/${String(nid)}/${op}/`

    for (const op of ['edit', 'withdraw']) {
      expect((await two.post(note(op), { text: 'Sample by two' })).statusCode, op).toBe(403)
    }
    expect((await one.post(note('edit'), { text: '' })).statusCode).toBe(422)
    const edited = await one.post(note('edit'), { text: 'Sample second text' })
    expect(edited.statusCode).toBe(303)
    expect(edited.headers.location).toBe(care)
    await two.get(care)
    expect(entriesOf(vm(two.calls, 'staffPortal.record'))[0]).toMatchObject({
      text: 'Sample second text',
      edited: true,
      can: { versions: false },
    })

    for (const who of [one, admin]) {
      expect((await who.get(note('versions'))).statusCode).toBe(200)
      const v = last(who.calls, 'staffPortal.versions') as StaffVersionsVM
      expect(v).toMatchObject({ kind: 'note', back: care })
      expect(v.versions).toHaveLength(1)
      expect(v.versions[0]).toMatchObject({
        version: 1,
        text: 'Sample first text',
        editor: { login: { id: one.loginId } },
      })
    }
    expect((await two.get(note('versions'))).statusCode).toBe(403)

    expect((await one.post(note('withdraw'))).statusCode).toBe(303)
    await two.get(care)
    expect(entriesOf(vm(two.calls, 'staffPortal.record'))[0]).toMatchObject({
      text: 'Sample second text',
      withdrawn: true,
    })
    // A withdrawn entry cannot be edited, withdrawn again or shared: 409, nothing changes.
    for (const op of ['edit', 'withdraw', 'share']) {
      expect((await one.post(note(op), { text: 'Sample' })).statusCode, op).toBe(409)
      // (1.13.0, change request note-409-problem) The care section names the problem.
      const page = vm(one.calls, 'staffPortal.record')
      expect(page.body.section, op).toBe('care')
      expect(page.body.form.problem, op).toBe('withdrawn')
    }
    expect(await rows(one.db, 'SELECT version, text FROM entry_version ORDER BY version')).toEqual([
      { version: 1, text: 'Sample first text' },
      { version: 2, text: 'Sample second text' },
    ])

    // No delete path: an unknown op is not a route, and other methods are refused.
    expect((await admin.post(note('delete'))).statusCode).toBe(404)
    const del = await admin.app.inject({
      method: 'DELETE',
      url: note('edit'),
      headers: admin.headers,
    })
    expect(del.statusCode).toBe(405)
    expect(await row(one.db, 'SELECT count(*) AS n FROM note')).toEqual({ n: 1 })
    expect((await noteLines(one)).map((l) => l.action)).toEqual([
      'note_create',
      'note_edit',
      'note_withdraw',
    ])
  })

  it('R58, P13: acting as the assistant, the admin writes and edits a note: the note, its version and the audit lines name both', async () => {
    const admin = await portalAs(d1(), 'admin')
    const assistant = await portalAs(d1(), 'assistant', admin)
    const pid = await record(admin)
    expect(
      (
        await admin.post('/staff/admin/act/', {
          login: String(assistant.loginId),
          reason: 'Checking the desk notes',
        })
      ).statusCode,
    ).toBe(303)
    await admin.post(`/staff/patients/${String(pid)}/care/`, { text: 'Sample by the desk' })
    const nid = await newestNote(admin)
    expect(
      (await admin.post(`/staff/notes/${String(nid)}/edit/`, { text: 'Sample corrected' }))
        .statusCode,
    ).toBe(303)
    expect(await row(admin.db, 'SELECT author, acting_admin FROM note')).toEqual({
      author: assistant.loginId,
      acting_admin: admin.loginId,
    })
    expect(await row(admin.db, 'SELECT editor, acting_admin FROM entry_version')).toEqual({
      editor: assistant.loginId,
      acting_admin: admin.loginId,
    })
    const who = { actor: assistant.loginId, acting_admin: admin.loginId }
    expect(await noteLines(admin)).toEqual([
      { action: 'note_create', ...who, fields: 'text' },
      { action: 'note_edit', ...who, fields: 'text' },
    ])
  })
})

describe('cr-8-T26: sharing with the patient (R78, BA-71)', () => {
  it('BA-71: a doctor shares their own general note and the patient and the guardian see it under my records; unshare removes it; sharing another doctor’s note is 403, the admin may', async () => {
    const one = await portalAs(d1(), 'doctor')
    const two = await portalAs(d1(), 'doctor', one)
    const assistant = await portalAs(d1(), 'assistant', one)
    const admin = await portalAs(d1(), 'admin', one)
    const patient = await portalAs(d1(), 'patient', one)
    const guardian = await portalAs(d1(), 'patient', one)
    const pid = await record(one)
    await link(one.db, patient.loginId, pid)
    await link(one.db, guardian.loginId, pid, 'guardian')
    const care = `/staff/patients/${String(pid)}/care/`
    await one.post(care, { text: 'Sample advice for home' })
    const nid = await newestNote(one)
    await one.post(`/staff/patients/${String(pid)}/private/`, { text: 'Sample private' })
    const privateId = await newestNote(one)
    const note = (id: number, op: string) => `/staff/notes/${String(id)}/${op}/`
    const sharedFor = async (who: typeof patient) => {
      expect((await who.get('/portal/record/')).statusCode).toBe(200)
      return recordVm(who.calls).shared
    }

    expect((await one.post(note(nid, 'share'))).statusCode).toBe(303)
    for (const who of [patient, guardian]) {
      expect(await sharedFor(who)).toEqual([
        expect.objectContaining({
          id: nid,
          text: 'Sample advice for home',
          author: expect.objectContaining({ id: one.loginId, role: 'doctor' }) as unknown,
        }),
      ])
    }
    await one.get(care)
    expect(entriesOf(vm(one.calls, 'staffPortal.record'))[0]?.shared).toBe(true)
    await patient.get('/portal/record/')
    expect(JSON.stringify(recordVm(patient.calls))).not.toContain('Sample private')

    expect((await one.post(note(nid, 'unshare'))).statusCode).toBe(303)
    expect(await sharedFor(patient)).toEqual([])

    expect((await two.post(note(nid, 'share'))).statusCode).toBe(403)
    expect((await assistant.post(note(nid, 'share'))).statusCode).toBe(403)
    expect((await one.post(note(privateId, 'share'))).statusCode).toBe(403)
    expect(await sharedFor(guardian)).toEqual([])
    expect((await admin.post(note(nid, 'share'))).statusCode).toBe(303)
    expect((await sharedFor(guardian)).map((s) => s.id)).toEqual([nid])

    // A shared note that is withdrawn is no longer the patient's to read.
    expect((await one.post(note(nid, 'withdraw'))).statusCode).toBe(303)
    expect(await sharedFor(patient)).toEqual([])
    expect((await noteLines(one)).map((l) => l.action)).toEqual([
      'note_create',
      'note_create',
      'note_share',
      'note_unshare',
      'note_share',
      'note_withdraw',
    ])
  })
})

describe('bug cr-8-sit9-accessibility-2: a refused note edit names the entry (contract 1.17.0)', () => {
  it('only spaces or over 4 000 on /staff/notes/{nid}/edit/: 422, the note’s section, form.values { edit, text }, the error on text; nothing changes', async () => {
    const doctor = await portalAs(d1(), 'doctor')
    const sections: ['care' | 'private', 'care' | 'private'][] = [
      ['care', 'care'],
      ['private', 'private'],
    ]
    for (const [path, section] of sections) {
      const p = await record(doctor)
      await doctor.post(`/staff/patients/${String(p)}/${path}/`, { text: 'Sample note' })
      const nid = await newestNote(doctor)
      const cases: [string, string, string][] = [
        ['   ', 'required', ''],
        ['ن'.repeat(4001), 'too_long', 'ن'.repeat(4001)],
      ]
      for (const [text, code, kept] of cases) {
        const res = await doctor.post(`/staff/notes/${String(nid)}/edit/`, { text })
        expect(res.statusCode).toBe(422)
        const page = vm(doctor.calls, 'staffPortal.record')
        expect(page.body.section).toBe(section)
        if (page.body.section !== 'care' && page.body.section !== 'private') continue
        expect(page.body.form.values).toEqual({ edit: String(nid), text: kept })
        expect(page.body.form.errors).toEqual([{ field: 'text', code }])
      }
      expect(
        await row(doctor.db, `SELECT text, edited_at FROM note WHERE id = ${String(nid)}`),
      ).toEqual({ text: 'Sample note', edited_at: null })
    }
    expect(await rows(doctor.db, 'SELECT id FROM entry_version')).toEqual([])
  })
})
