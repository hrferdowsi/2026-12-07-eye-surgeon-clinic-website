// cr-8-T31: staff messages, the patient conversation and questions, through the fetch handler on
// local D1 (R75 to R77; BA-69, BA-70; openapi.yaml /{plang}/staff/messages/, .../{tid}/,
// .../{mid}/{op}/, /{plang}/staff/patients/{pid}/talk/, /{plang}/staff/talk/{mid}/{op}/,
// /{plang}/portal/record/reply/; P9, P13, P14). Test data only: names marked نمونه or Sample,
// example.com emails.
import type {
  PortalRecordVM,
  StaffMessagesVM,
  StaffRecordVM,
  StaffThreadVM,
} from '@clinic/shared/core'
import { describe, expect, it } from 'vitest'
import { row, rows } from './helpers/forms.js'
import { insertPatient, link, portalAs } from './helpers/portal.js'
import { useLocalD1, type TestWorker } from './helpers/worker.js'

const d1 = useLocalD1()

type Session = Awaited<ReturnType<typeof portalAs>>

function last(t: TestWorker, name: string): unknown {
  const found = t.calls.filter((c) => c.name === name).at(-1)
  if (found === undefined) throw new Error(`nothing rendered with ${name}`)
  return found.vm
}

const unreadOf = async (t: Session): Promise<number> => {
  await t.get('/staff/messages/')
  return (last(t, 'staffPortal.messages') as StaffMessagesVM).chrome.counts?.unread ?? NaN
}

async function office() {
  const admin = await portalAs(d1(), 'admin')
  const assistant = await portalAs(d1(), 'assistant', admin)
  const doctor1 = await portalAs(d1(), 'doctor', admin)
  const doctor2 = await portalAs(d1(), 'doctor', admin)
  const p = await insertPatient(admin.db, {
    number: '2800001',
    first: 'سارا',
    last: 'نمونه',
    key: 'سارانمونه',
  })
  return { admin, assistant, doctor1, doctor2, p }
}

describe('cr-8-T31: staff messages (R76, BA-69)', () => {
  it('BA-69: a message on a record to doctor 1 is seen by the assistant, doctor 1 and the admin, not doctor 2 (404); doctor 1’s count is 1 then 0 after opening; a reply goes back', async () => {
    const { admin, assistant, doctor1, doctor2, p } = await office()
    const sent = await assistant.post('/staff/messages/', {
      to: String(doctor1.loginId),
      patient: String(p),
      text: 'Sample: please see the scan',
    })
    expect(sent.statusCode).toBe(303)
    expect(sent.headers.location).toBe(`/staff/patients/${String(p)}/messages/`)
    const tid = (await row<{ id: number }>(admin.db, 'SELECT id FROM staff_message'))?.id ?? 0

    expect(await unreadOf(doctor1)).toBe(1)
    expect((last(doctor1, 'staffPortal.messages') as StaffMessagesVM).threads).toHaveLength(1)
    expect((await doctor1.get(`/staff/messages/${String(tid)}/`)).statusCode).toBe(200)
    expect((last(doctor1, 'staffPortal.thread') as StaffThreadVM).messages[0]).toMatchObject({
      text: 'Sample: please see the scan',
      patient: { id: p },
      unread: true,
    })
    expect(await unreadOf(doctor1)).toBe(0)

    expect((await doctor2.get(`/staff/messages/${String(tid)}/`)).statusCode).toBe(404)
    await doctor2.get('/staff/messages/')
    expect((last(doctor2, 'staffPortal.messages') as StaffMessagesVM).threads).toEqual([])
    expect((await admin.get(`/staff/messages/${String(tid)}/`)).statusCode).toBe(200)
    // The record's messages section shows it to the assistant, not to doctor 2.
    await assistant.get(`/staff/patients/${String(p)}/messages/`)
    const section = (last(assistant, 'staffPortal.record') as StaffRecordVM).body
    expect(section.section === 'messages' ? section.messages.length : -1).toBe(1)
    await doctor2.get(`/staff/patients/${String(p)}/messages/`)
    const none = (last(doctor2, 'staffPortal.record') as StaffRecordVM).body
    expect(none.section === 'messages' ? none.messages.length : -1).toBe(0)

    // Doctor 1 replies in the thread: the assistant has one unread; doctor 2 cannot reply (404).
    expect(
      (await doctor1.post('/staff/messages/', { thread: String(tid), text: 'Sample reply' }))
        .statusCode,
    ).toBe(303)
    expect(await unreadOf(assistant)).toBe(1)
    expect(
      (await doctor2.post('/staff/messages/', { thread: String(tid), text: 'x' })).statusCode,
    ).toBe(404)
    // An unknown addressee is 404; no addressee is 422.
    expect((await assistant.post('/staff/messages/', { to: '99999', text: 'x' })).statusCode).toBe(
      404,
    )
    expect((await assistant.post('/staff/messages/', { text: 'x' })).statusCode).toBe(422)
  })

  it('BA-69: a message to all staff reaches every staff login; a doctor-to-doctor message with no patient works the same', async () => {
    const { admin, assistant, doctor1, doctor2 } = await office()
    expect(
      (await admin.post('/staff/messages/', { to: 'all', text: 'Sample: office closed Friday' }))
        .statusCode,
    ).toBe(303)
    for (const t of [assistant, doctor1, doctor2]) expect(await unreadOf(t)).toBe(1)
    expect(
      (
        await doctor1.post('/staff/messages/', {
          to: String(doctor2.loginId),
          text: 'Sample: lunch?',
        })
      ).statusCode,
    ).toBe(303)
    expect(await unreadOf(doctor2)).toBe(2)
    expect(await unreadOf(assistant)).toBe(1)
  })

  it('R75: only the sender or the admin edits or withdraws (403 otherwise); the earlier text is kept', async () => {
    const { admin, assistant, doctor1 } = await office()
    await assistant.post('/staff/messages/', { to: String(doctor1.loginId), text: 'Sample one' })
    const mid = (await row<{ id: number }>(admin.db, 'SELECT id FROM staff_message'))?.id ?? 0
    expect(
      (await doctor1.post(`/staff/messages/${String(mid)}/edit/`, { text: 'Changed' })).statusCode,
    ).toBe(403)
    expect(
      (await assistant.post(`/staff/messages/${String(mid)}/edit/`, { text: 'Sample two' }))
        .statusCode,
    ).toBe(303)
    expect((await admin.post(`/staff/messages/${String(mid)}/withdraw/`, {})).statusCode).toBe(303)
    expect(
      await row(admin.db, `SELECT text, withdrawn_at IS NOT NULL AS w FROM staff_message`),
    ).toEqual({ text: 'Sample two', w: 1 })
    expect(
      await rows(
        admin.db,
        "SELECT version, text FROM entry_version WHERE entry_type = 'staff_message' ORDER BY version",
      ),
    ).toEqual([
      { version: 1, text: 'Sample one' },
      { version: 2, text: 'Sample two' },
    ])
  })
})

describe('cr-8-T31: the patient conversation and questions (R77, BA-70)', () => {
  it('BA-70: a question shows “1 question waiting” on the patient’s home; a reply of 1 001 characters is refused; the reply clears it and is unread for staff until the conversation is opened', async () => {
    const { admin, assistant, doctor1, p } = await office()
    const patient = await portalAs(d1(), 'patient', admin)
    await link(admin.db, patient.loginId, p)
    expect(
      (
        await doctor1.post(`/staff/patients/${String(p)}/talk/`, {
          text: 'Sample: any pain since Monday?',
          question: 'yes',
        })
      ).statusCode,
    ).toBe(303)
    await patient.get('/portal/')
    expect((last(patient, 'portal.home') as { questionsWaiting: number }).questionsWaiting).toBe(1)
    await patient.get('/portal/record/')
    const record = last(patient, 'portal.record') as PortalRecordVM
    expect(record.messages).toMatchObject([
      {
        isQuestion: true,
        answered: false,
        fromPatient: false,
        text: 'Sample: any pain since Monday?',
      },
    ])

    const long = await patient.post('/portal/record/reply/', { text: 'a'.repeat(1001) })
    expect(long.statusCode).toBe(422)
    expect((last(patient, 'portal.record') as PortalRecordVM).form.errors).toEqual([
      { field: 'text', code: 'too_long' },
    ])
    const ok = await patient.post('/portal/record/reply/', { text: 'No pain, thank you' })
    expect(ok.statusCode).toBe(303)
    expect(ok.headers.location).toBe('/portal/record/')
    await patient.get('/portal/')
    expect((last(patient, 'portal.home') as { questionsWaiting: number }).questionsWaiting).toBe(0)

    // Every staff role sees the patient's reply as unread on the messages page.
    for (const t of [admin, assistant, doctor1]) {
      await t.get('/staff/messages/')
      expect(
        (last(t, 'staffPortal.messages') as StaffMessagesVM).patientReplies.map((r) => [
          r.text,
          r.patient.id,
        ]),
      ).toEqual([['No pain, thank you', p]])
    }
    // Opening the conversation marks it read.
    await assistant.get(`/staff/patients/${String(p)}/talk/`)
    const talk = (last(assistant, 'staffPortal.record') as StaffRecordVM).body
    expect(talk.section === 'talk' ? talk.messages.map((m) => m.answered) : []).toEqual([
      true,
      false,
    ])
    await doctor1.get('/staff/messages/')
    expect((last(doctor1, 'staffPortal.messages') as StaffMessagesVM).patientReplies).toEqual([])
  })

  it('R75: only the author or the admin edits a conversation message (403 otherwise)', async () => {
    const { admin, assistant, doctor1, p } = await office()
    await doctor1.post(`/staff/patients/${String(p)}/talk/`, { text: 'Sample message' })
    const mid = (await row<{ id: number }>(admin.db, 'SELECT id FROM patient_message'))?.id ?? 0
    expect(
      (await assistant.post(`/staff/talk/${String(mid)}/edit/`, { text: 'x' })).statusCode,
    ).toBe(403)
    expect(
      (await doctor1.post(`/staff/talk/${String(mid)}/edit/`, { text: 'Sample edited' }))
        .statusCode,
    ).toBe(303)
    expect(await row(admin.db, 'SELECT text FROM patient_message')).toEqual({
      text: 'Sample edited',
    })
    expect(
      await row(admin.db, "SELECT text FROM entry_version WHERE entry_type = 'patient_message'"),
    ).toEqual({ text: 'Sample message' })
  })
})

describe('cr-8-T31 follow-ups: versions pages, the talk section’s shared notes, unread replies in the chrome', () => {
  it('R75, BA-68: /staff/messages/{mid}/versions/ and /staff/talk/{mid}/versions/ for the author and the admin; 403 for others; 404 for a message not readable or unknown; a withdrawn one stays 403 to edit', async () => {
    const { admin, assistant, doctor1, doctor2, p } = await office()
    await assistant.post('/staff/messages/', { to: String(doctor1.loginId), text: 'Sample one' })
    const mid = (await row<{ id: number }>(admin.db, 'SELECT id FROM staff_message'))?.id ?? 0
    await assistant.post(`/staff/messages/${String(mid)}/edit/`, { text: 'Sample two' })
    const url = `/staff/messages/${String(mid)}/versions/`
    for (const t of [assistant, admin]) {
      expect((await t.get(url)).statusCode).toBe(200)
      expect(last(t, 'staffPortal.versions')).toMatchObject({
        kind: 'staff_message',
        versions: [
          { version: 1, text: 'Sample one', editor: { login: { id: assistant.loginId } } },
        ],
        back: `/staff/messages/${String(mid)}/`,
      })
    }
    expect((await doctor1.get(url)).statusCode).toBe(403)
    expect((await doctor2.get(url)).statusCode).toBe(404)
    expect((await admin.get('/staff/messages/99999/versions/')).statusCode).toBe(404)
    // Withdrawn: editing it again is 403, its versions still open.
    await assistant.post(`/staff/messages/${String(mid)}/withdraw/`, {})
    expect(
      (await assistant.post(`/staff/messages/${String(mid)}/edit/`, { text: 'Again' })).statusCode,
    ).toBe(403)
    expect((await assistant.get(url)).statusCode).toBe(200)

    await doctor1.post(`/staff/patients/${String(p)}/talk/`, { text: 'Sample talk one' })
    const tm = (await row<{ id: number }>(admin.db, 'SELECT id FROM patient_message'))?.id ?? 0
    await doctor1.post(`/staff/talk/${String(tm)}/edit/`, { text: 'Sample talk two' })
    const talkUrl = `/en/staff/talk/${String(tm)}/versions/`
    expect((await doctor1.get(talkUrl)).statusCode).toBe(200)
    expect(last(doctor1, 'staffPortal.versions')).toMatchObject({
      kind: 'patient_message',
      versions: [{ version: 1, text: 'Sample talk one' }],
      back: `/en/staff/patients/${String(p)}/talk/`,
    })
    expect((await assistant.get(talkUrl)).statusCode).toBe(403)
    expect((await admin.get(talkUrl)).statusCode).toBe(200)
    // Reading the versions of a message on a record is audited (`open`).
    expect(
      await row(
        admin.db,
        `SELECT count(*) AS n FROM audit WHERE action = 'open' AND patient_id = ${String(p)}`,
      ),
    ).toEqual({ n: 2 })
  })

  it('R78: the talk section holds the notes shared with the patient (not private, not withdrawn)', async () => {
    const { admin, doctor1, p } = await office()
    const note = (kind: string, heading: string, shared: boolean) =>
      admin.db
        .prepare(
          `INSERT INTO note (patient_id, kind, heading, text, author, created_at, shared_at, shared_by)
           VALUES (?1, ?2, ?3, 'Sample text', ?4, 1000, ?5, ?6)`,
        )
        .bind(
          p,
          kind,
          heading,
          doctor1.loginId,
          shared ? 2000 : null,
          shared ? doctor1.loginId : null,
        )
        .run()
    await note('general', 'visit', true)
    await note('general', 'eye', false)
    await note('private', 'other-topic', false)
    await doctor1.get(`/staff/patients/${String(p)}/talk/`)
    const body = (last(doctor1, 'staffPortal.record') as StaffRecordVM).body
    expect(
      body.section === 'talk' ? body.shared.map((n) => [n.heading, n.author.id]) : null,
    ).toEqual([['visit', doctor1.loginId]])
  })

  it('R77: a patient’s unread reply counts in chrome.counts.unread for every staff role until the conversation is opened', async () => {
    const { admin, assistant, doctor1, p } = await office()
    const patient = await portalAs(d1(), 'patient', admin)
    await link(admin.db, patient.loginId, p)
    for (const t of [admin, assistant, doctor1]) expect(await unreadOf(t)).toBe(0)
    await patient.post('/portal/record/reply/', { text: 'Sample reply' })
    for (const t of [admin, assistant, doctor1]) expect(await unreadOf(t)).toBe(1)
    await assistant.get(`/staff/patients/${String(p)}/talk/`)
    for (const t of [admin, assistant, doctor1]) expect(await unreadOf(t)).toBe(0)
  })
})

describe('change request record-section-counts (DS-76) and bug cr-8-sit8-performance-3', () => {
  it('the record’s section counts: talk counts the patient’s unread replies on this record, messages the staff messages on it unread by the session; a staff line is read by staff when written', async () => {
    const { admin, assistant, doctor1, doctor2, p } = await office()
    const patient = await portalAs(d1(), 'patient', admin)
    await link(admin.db, patient.loginId, p)
    await doctor1.post(`/staff/patients/${String(p)}/talk/`, { text: 'Sample: how are you?' })
    expect(
      await rows(admin.db, 'SELECT staff_read_at IS NOT NULL AS read FROM patient_message'),
    ).toEqual([{ read: 1 }])
    await patient.post('/portal/record/reply/', { text: 'Sample: fine' })
    await assistant.post('/staff/messages/', {
      to: String(doctor1.loginId),
      patient: String(p),
      text: 'Sample: please see the scan',
    })
    const countsOf = async (t: Session) => {
      await t.get(`/staff/patients/${String(p)}/details/`)
      return (last(t, 'staffPortal.record') as StaffRecordVM).counts
    }
    expect(await countsOf(doctor1)).toEqual({ talk: 1, messages: 1 })
    expect(await countsOf(doctor2)).toEqual({ talk: 1, messages: 0 })
    expect(await countsOf(assistant)).toEqual({ talk: 1, messages: 0 })
    await doctor1.get(`/staff/patients/${String(p)}/talk/`)
    expect(await countsOf(doctor1)).toEqual({ talk: 0, messages: 1 })
  })
})

describe('bugs cr-8-sit9-accessibility-1, -mobile-1 and -accessibility-2 (contract 1.17.0)', () => {
  it('a refused send from a record answers that record’s messages section with the fields as sent and the errors; nothing is sent', async () => {
    const { assistant, doctor1, p } = await office()
    const cases: [Record<string, string>, { field: string; code: string }[]][] = [
      [
        { patient: String(p), text: 'Sample: please see the scan' },
        [{ field: 'to', code: 'required' }],
      ],
      [{ patient: String(p), to: String(doctor1.loginId) }, [{ field: 'text', code: 'required' }]],
      [
        { patient: String(p) },
        [
          { field: 'to', code: 'required' },
          { field: 'text', code: 'required' },
        ],
      ],
    ]
    for (const [sent, errors] of cases) {
      const res = await assistant.post('/en/staff/messages/', sent)
      expect(res.statusCode).toBe(422)
      const vm = last(assistant, 'staffPortal.record') as StaffRecordVM
      expect(vm.patient.id).toBe(p)
      expect(vm.body.section).toBe('messages')
      if (vm.body.section !== 'messages') continue
      expect(vm.body.form.values).toEqual(sent)
      expect(vm.body.form.errors).toEqual(errors)
      expect(vm.body.staff.length).toBeGreaterThan(0)
    }
    expect(await rows(assistant.db, 'SELECT id FROM staff_message')).toEqual([])
  })

  it('without `patient` a refused send stays on the messages page with the fields as sent', async () => {
    const { assistant } = await office()
    const res = await assistant.post('/staff/messages/', { text: 'Sample text' })
    expect(res.statusCode).toBe(422)
    const vm = last(assistant, 'staffPortal.messages') as StaffMessagesVM
    expect(vm.form.values).toEqual({ text: 'Sample text' })
    expect(vm.form.errors).toEqual([{ field: 'to', code: 'required' }])
  })

  it('a talk edit with only spaces or over 4 000 is 422 on the talk section with `edit` and the text; never a silent 303; nothing changes', async () => {
    const { admin, doctor1, p } = await office()
    await doctor1.post(`/staff/patients/${String(p)}/talk/`, { text: 'Sample message' })
    const mid = (await row<{ id: number }>(admin.db, 'SELECT id FROM patient_message'))?.id ?? 0
    const cases: [string, string, string][] = [
      ['   ', 'required', ''],
      ['a'.repeat(4001), 'too_long', 'a'.repeat(4001)],
    ]
    for (const [text, code, kept] of cases) {
      const res = await doctor1.post(`/staff/talk/${String(mid)}/edit/`, { text })
      expect(res.statusCode).toBe(422)
      const vm = last(doctor1, 'staffPortal.record') as StaffRecordVM
      expect(vm.patient.id).toBe(p)
      expect(vm.body.section).toBe('talk')
      if (vm.body.section !== 'talk') continue
      expect(vm.body.form.values).toEqual({ edit: String(mid), text: kept })
      expect(vm.body.form.errors).toEqual([{ field: 'text', code }])
    }
    expect(await row(admin.db, 'SELECT text, edited_at FROM patient_message')).toEqual({
      text: 'Sample message',
      edited_at: null,
    })
    expect(await rows(admin.db, 'SELECT id FROM entry_version')).toEqual([])
  })
})

describe('R88, BA-79: every message sent leaves one line (bug cr-11-sit3-pen-04)', () => {
  it('to all staff as to one person, the first of a thread and a reply', async () => {
    const { admin, assistant, doctor1, p } = await office()
    const lines = async () =>
      (await rows(admin.db, `SELECT id FROM audit WHERE action = 'message_send'`)).length
    await doctor1.post('/staff/messages/', { to: 'all', text: 'Sample to all' })
    expect(await lines()).toBe(1)
    await doctor1.post('/staff/messages/', { to: 'all', patient: String(p), text: 'Sample record' })
    expect(await lines()).toBe(2)
    await doctor1.post('/staff/messages/', { to: String(assistant.loginId), text: 'Sample one' })
    expect(await lines()).toBe(3)
    await assistant.post('/staff/messages/', { thread: '1', text: 'Sample reply to all' })
    expect(await lines()).toBe(4)
    // Everyone but the writer still has it to read.
    const others = await row<{ n: number }>(
      admin.db,
      `SELECT count(*) AS n FROM login WHERE role <> 'patient' AND id <> ${String(doctor1.loginId)}`,
    )
    expect(
      await row(admin.db, 'SELECT count(*) AS n FROM staff_unread WHERE message_id = 1'),
    ).toEqual(others)
  })
})
