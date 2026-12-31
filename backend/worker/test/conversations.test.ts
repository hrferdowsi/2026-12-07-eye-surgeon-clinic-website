// cr-11-T36: the one conversation list (R102, BA-109, BA-69; openapi.yaml /staff/messages/).
// Test data only.
import type { PortalChromeVM, StaffMessagesVM, StaffThreadVM } from '@clinic/shared/core'
import { describe, expect, it } from 'vitest'
import { row, rows, run } from './helpers/forms.js'
import { insertPatient, portalAs } from './helpers/portal.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()

type Signed = Awaited<ReturnType<typeof portalAs>>

const last = (t: Signed, name: string): unknown => {
  const found = t.calls.filter((c) => c.name === name).at(-1)
  if (found === undefined) throw new Error(`nothing rendered with ${name}`)
  return found.vm
}
const listOf = (vm: unknown) => {
  const list = (vm as StaffMessagesVM).conversations
  if (list === undefined) throw new Error('no list')
  return list
}
const inbox = async (t: Signed, url = '/staff/messages/') => {
  expect((await t.get(url)).statusCode, url).toBe(200)
  return listOf(last(t, 'staffPortal.messages'))
}
const shown = (t: { kind: string; id: number }) => `${t.kind}:${String(t.id)}`

async function office() {
  const assistant = await portalAs(d1(), 'assistant')
  const doctor = await portalAs(d1(), 'doctor', assistant)
  const other = await portalAs(d1(), 'doctor', assistant)
  const p = await insertPatient(assistant.db, {
    number: '3600013',
    first: 'Sample',
    last: 'Talker',
    key: 'sampletalker',
  })
  return { assistant, doctor, other, p }
}

/** A thread's first message, written straight into the table. */
const thread = async (t: Signed, id: number, from: number, to: number | null, at: number) =>
  run(
    t.db,
    `INSERT INTO staff_message (id, sender, addressee, text, created_at)
     VALUES (${String(id)}, ${String(from)}, ${to === null ? 'NULL' : String(to)},
       'Sample text ${String(id)}', ${String(at)})`,
  )
const talk = async (t: Signed, patient: number, author: number, at: number, text: string) =>
  run(
    t.db,
    `INSERT INTO patient_message (patient_id, author, text, created_at)
     VALUES (${String(patient)}, ${String(author)}, '${text}', ${String(at)})`,
  )

describe('cr-11-T36: one list of colleagues and patients (BA-109)', () => {
  it('newest first, with the last words, who with and unread; filtered by kind', async () => {
    const { assistant, doctor, p } = await office()
    await thread(assistant, 1, doctor.loginId, assistant.loginId, 1000)
    await run(
      assistant.db,
      `INSERT INTO staff_unread (login_id, message_id) VALUES (${String(assistant.loginId)}, 1)`,
    )
    await talk(assistant, p, assistant.loginId, 2000, 'x'.repeat(100))
    await thread(assistant, 2, assistant.loginId, null, 3000)

    const all = await inbox(assistant)
    expect(all.items.map(shown)).toEqual(['colleague:2', `patient:${String(p)}`, 'colleague:1'])
    expect(all.items[0]).toMatchObject({ everyone: true, mine: true, with: [], unread: false })
    expect(all.items[1]).toMatchObject({
      preview: 'x'.repeat(80),
      mine: true,
      with: { id: p, number: '3600013', first: 'Sample' },
    })
    expect(all.items[2]).toMatchObject({
      mine: false,
      unread: true,
      with: [{ id: doctor.loginId }],
      preview: 'Sample text 1',
    })
    const chrome = (last(assistant, 'staffPortal.messages') as { chrome: PortalChromeVM }).chrome
    expect(all.unread.colleagues + all.unread.patients).toBe(chrome.counts?.unread)
    expect(all.earlier).toBeNull()

    expect((await inbox(assistant, '/staff/messages/colleagues/')).items.map(shown)).toEqual([
      'colleague:2',
      'colleague:1',
    ])
    const patients = await inbox(assistant, '/en/staff/messages/patients/')
    expect([patients.list, patients.items.map(shown)]).toEqual([
      'patients',
      [`patient:${String(p)}`],
    ])
  })

  it('a withdrawn last message shows no words', async () => {
    const { assistant, doctor } = await office()
    await thread(assistant, 1, doctor.loginId, assistant.loginId, 1000)
    await run(assistant.db, 'UPDATE staff_message SET withdrawn_at = 1100 WHERE id = 1')
    expect((await inbox(assistant)).items[0]).toMatchObject({ preview: '', withdrawn: true })
  })

  it('BA-69: nobody’s list holds a thread closed to them (table test)', async () => {
    const { assistant, doctor, other } = await office()
    const threads: [id: number, from: Signed, to: Signed | null][] = [
      [1, assistant, doctor],
      [2, doctor, assistant],
      [3, doctor, other],
      [4, other, null],
      [5, doctor, doctor],
    ]
    for (const [id, from, to] of threads) {
      await thread(assistant, id, from.loginId, to?.loginId ?? null, 1000 + id)
    }
    for (const who of [assistant, doctor, other]) {
      const readable = threads
        .filter(([, from, to]) => to === null || from === who || to === who)
        .map(([id]) => `colleague:${String(id)}`)
        .reverse()
      expect((await inbox(who)).items.map(shown)).toEqual(readable)
      expect((await inbox(who, '/staff/messages/colleagues/')).items.map(shown)).toEqual(readable)
    }
  })

  it('pages by time and key: each conversation once, a tie of both kinds at the edge included', async () => {
    const { assistant, doctor } = await office()
    const want = new Set<string>()
    // 30 threads and 30 conversations, two of each at every time.
    for (let i = 1; i <= 30; i += 1) {
      const at = 1000 + Math.ceil(i / 2)
      await thread(assistant, i, doctor.loginId, assistant.loginId, at)
      const p = await insertPatient(assistant.db, {
        number: String(3_700_000 + i),
        first: 'Sample',
        last: 'Many',
        key: `samplemany${String(i)}`,
      })
      await talk(assistant, p, assistant.loginId, at, 'Sample')
      want.add(`colleague:${String(i)}`).add(`patient:${String(p)}`)
    }
    const got: string[] = []
    let url: string | null = '/staff/messages/'
    let pages = 0
    while (url !== null) {
      const page = await inbox(assistant, url)
      got.push(...page.items.map(shown))
      url = page.earlier
      pages += 1
    }
    expect(pages).toBe(2)
    expect(got).toHaveLength(want.size)
    expect(new Set(got)).toEqual(want)
    expect((await assistant.get('/staff/messages/before/x-1/')).statusCode).toBe(404)
  })
})

describe('cr-11-T36: the patient’s conversation beside the list (R102)', () => {
  it('opens with its audit line, marks the replies read, and a reply sent there returns there', async () => {
    const { assistant, p } = await office()
    const patient = await portalAs(d1(), 'patient', assistant)
    await talk(assistant, p, patient.loginId, 1000, 'Sample reply')
    expect((await inbox(assistant)).unread.patients).toBe(1)

    expect((await assistant.get(`/staff/messages/patient/${String(p)}/`)).statusCode).toBe(200)
    const page = last(assistant, 'staffPortal.thread') as StaffThreadVM
    expect(page.patient).toMatchObject({ person: { id: p }, earlier: null })
    expect(page.patient?.messages.map((m) => m.text)).toEqual(['Sample reply'])
    expect(page.conversations?.items).toHaveLength(1)
    expect(await rows(assistant.db, "SELECT patient_id FROM audit WHERE action = 'open'")).toEqual([
      { patient_id: p },
    ])
    expect((await inbox(assistant)).unread.patients).toBe(0)

    const talkPath = `/staff/patients/${String(p)}/talk/`
    const refused = await assistant.post(talkPath, { text: '', from: 'messages' })
    expect(refused.statusCode).toBe(422)
    expect((last(assistant, 'staffPortal.thread') as StaffThreadVM).form.errors).toEqual([
      { field: 'text', code: 'required' },
    ])
    const sent = await assistant.post(talkPath, { text: 'Sample answer', from: 'messages' })
    expect([sent.statusCode, sent.headers.location]).toEqual([
      303,
      `/staff/messages/patient/${String(p)}/`,
    ])
    expect(
      await row(assistant.db, `SELECT last_message_at FROM patient WHERE id = ${String(p)}`),
    ).toMatchObject({ last_message_at: expect.any(Number) as number })
    expect((await inbox(assistant)).items[0]).toMatchObject({ preview: 'Sample answer' })
    expect((await assistant.get('/staff/messages/patient/999999/')).statusCode).toBe(404)
  })

  it('a merged record’s conversation moves to the kept one', async () => {
    const { assistant, p } = await office()
    const keep = await insertPatient(assistant.db, {
      number: '3600021',
      first: 'Sample',
      last: 'Kept',
      key: 'samplekept',
    })
    await talk(assistant, p, assistant.loginId, 1000, 'Sample')
    await run(assistant.db, `UPDATE patient_message SET patient_id = ${String(keep)}`)
    await run(
      assistant.db,
      `UPDATE patient SET merged_into = ${String(keep)}, last_message_at = NULL WHERE id = ${String(p)}`,
    )
    expect((await inbox(assistant)).items.map(shown)).toEqual([`patient:${String(keep)}`])
  })
})

describe('cr-11: what a row of the list says (contract 1.27.7)', () => {
  it('today in Tehran, the patient a colleagues’ thread is about, the patient’s language', async () => {
    const { assistant, doctor, p } = await office()
    await thread(assistant, 1, doctor.loginId, assistant.loginId, 1000)
    await run(assistant.db, `UPDATE staff_message SET patient_id = ${String(p)} WHERE id = 1`)
    await thread(assistant, 2, doctor.loginId, assistant.loginId, 900)
    await talk(assistant, p, assistant.loginId, 2000, 'Sample')
    await run(assistant.db, `UPDATE patient SET lang = 'en' WHERE id = ${String(p)}`)

    const list = await inbox(assistant)
    expect(list.today).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    const [patient, about, plain] = list.items
    expect(patient).toMatchObject({ kind: 'patient', lang: 'en' })
    expect(about?.about).toMatchObject({ id: p, number: '3600013', first: 'Sample' })
    expect(plain?.about).toBeNull()

    // A language the portal does not speak is not said; a deleted record's conversations, its own
    // and the colleagues' about it, are out of the list (Q11).
    await run(assistant.db, `UPDATE patient SET lang = 'ar' WHERE id = ${String(p)}`)
    expect((await inbox(assistant)).items[0]?.lang).toBeNull()
    await run(assistant.db, `UPDATE patient SET deleted_at = 1 WHERE id = ${String(p)}`)
    expect((await inbox(assistant)).items.map((i) => i.about ?? null)).toEqual([null])
  })

  it('an edit or withdrawal sent from the messages page answers there', async () => {
    const { assistant, p } = await office()
    await talk(assistant, p, assistant.loginId, 1000, 'Sample')
    const [{ id } = { id: 0 }] = await rows<{ id: number }>(
      assistant.db,
      'SELECT id FROM patient_message',
    )
    const page = `/staff/messages/patient/${String(p)}/`
    const op = (name: string, body: Record<string, string>) =>
      assistant.post(`/staff/talk/${String(id)}/${name}/`, body)

    const refused = await op('edit', { text: ' ', from: 'messages' })
    expect(refused.statusCode).toBe(422)
    const vm = last(assistant, 'staffPortal.thread') as StaffThreadVM
    expect(vm.form).toMatchObject({
      values: { edit: String(id) },
      errors: [{ field: 'text', code: 'required' }],
    })
    expect(vm.patient?.person.id).toBe(p)
    for (const [name, body] of [
      ['edit', { text: 'Sample changed', from: 'messages' }],
      ['withdraw', { from: 'messages' }],
    ] as const) {
      const res = await op(name, body)
      // (bug cr-11-sit8-accessibility-1) The edit's 303 ends at #done.
      const answer = name === 'edit' ? `${page}#done` : page
      expect([res.statusCode, res.headers.location], name).toEqual([303, answer])
    }
  })
})

describe('cr-11-T164: the same list for every role (BA-69), read from the stored latest time', () => {
  it('matches the latest message of each readable thread, page after page', async () => {
    const { assistant, doctor, other } = await office()
    const ids = [assistant.loginId, doctor.loginId, other.loginId]
    // 120 threads between the three, some to all, with replies and equal times.
    for (let i = 1; i <= 120; i++) {
      const from = ids[i % 3] ?? 0
      const to = i % 4 === 0 ? null : (ids[(i + 1) % 3] ?? 0)
      await thread(assistant, i, from, to, 1000 + (i % 10))
      if (i % 3 === 0) {
        await run(
          assistant.db,
          `INSERT INTO staff_message (id, thread_id, sender, addressee, text, created_at)
           VALUES (${String(1000 + i)}, ${String(i)}, ${String(from)}, ${to === null ? 'NULL' : String(to)},
             'Sample reply', ${String(2000 - (i % 7))})`,
        )
      }
    }
    for (const who of [assistant, doctor, other]) {
      const expected = await rows<{ id: number }>(
        who.db,
        `SELECT r.id FROM staff_message r WHERE r.thread_id IS NULL
           AND (r.sender = ${String(who.loginId)} OR r.addressee = ${String(who.loginId)}
             OR r.addressee IS NULL)
         ORDER BY (SELECT max(m.created_at) FROM staff_message m
           WHERE coalesce(m.thread_id, m.id) = +r.id) DESC, r.id DESC`,
      )
      const found: number[] = []
      let url: string | null = '/staff/messages/colleagues/'
      while (url !== null) {
        const page: ReturnType<typeof listOf> = await inbox(who, url)
        found.push(...page.items.map((t) => t.id))
        url = page.earlier
      }
      expect(found).toEqual(expected.map((r) => r.id))
    }
  })
})
