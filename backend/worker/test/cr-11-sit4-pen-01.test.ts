// Bug cr-11-sit4-pen-01 (BA-104, R103; contract 1.27.11, Q11 d and e): a write that passed its
// checks while the record was live, and reaches the database after the record was deleted. Each
// test deletes the record between the route's reads and its write batch, so the order is certain.
// Test data only.
import { describe, expect, it } from 'vitest'
import type { D1Database, D1PreparedStatement } from '../src/bindings.js'
import { postErase } from './helpers/erase.js'
import { row, rows } from './helpers/forms.js'
import { insertPatient, link, portalAs } from './helpers/portal.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()

/** The test database, with one thing that runs before the next `batch()`. */
function deletionBeside() {
  const real = d1()
  let next: (() => Promise<unknown>) | null = null
  const db = {
    prepare: (sql: string) => real.db.prepare(sql),
    batch: async (statements: D1PreparedStatement[]) => {
      const run = next
      next = null
      if (run !== null) await run()
      return real.db.batch(statements)
    },
  } as unknown as D1Database
  return {
    d1: { ...real, db },
    beforeNextBatch: (run: () => Promise<unknown>) => {
      next = run
    },
    /** The hook ran: the deletion came before the write. */
    ran: () => next === null,
  }
}

let numbers = 5_400_000

async function setUp() {
  const beside = deletionBeside()
  const admin = await portalAs(beside.d1, 'admin')
  const assistant = await portalAs(beside.d1, 'assistant', admin)
  const db = admin.db
  const record = async () => {
    numbers += 1
    const number = String(numbers)
    const id = await insertPatient(db, {
      number,
      first: 'Sample',
      last: 'Beside',
      key: `samplebeside${number}`,
      email: `beside${number}@example.com`,
    })
    return { id, number }
  }
  const erase = async (p: { id: number; number: string }) => {
    const res = await postErase(admin, `/staff/admin/patients/${String(p.id)}/erase/`, {
      asked_by: 'phone',
      checked: 'yes',
      patient_no: p.number,
    })
    expect(res.statusCode, 'the deletion itself').toBe(303)
  }
  /** A patient signed in, linked to a new record. */
  const patient = async (rel = 'self') => {
    const person = await portalAs(beside.d1, 'patient', admin)
    const p = await record()
    await link(db, person.loginId, p.id, rel)
    return { person, p }
  }
  const count = async (sql: string) =>
    (await row<{ n: number }>(db, `SELECT count(*) AS n FROM ${sql}`))?.n
  const lines = (action: string) => count(`audit WHERE action = '${action}'`)
  const notices = async (notice: string) =>
    (await count(`staff_notice WHERE notice = '${notice}'`)) ?? 0
  const passwords = () => admin.calls.filter((c) => c.name.endsWith('oneTimePassword')).length
  return {
    ...beside,
    admin,
    assistant,
    db,
    record,
    erase,
    patient,
    count,
    lines,
    notices,
    passwords,
  }
}

describe('bug cr-11-sit4-pen-01: staff writes beside a deletion', () => {
  it.each(['own_login', 'new_login'])('%s: 404, no login, no password, no line', async (op) => {
    const s = await setUp()
    const p = await s.record()
    s.beforeNextBatch(() => s.erase(p))
    const res = await s.assistant.post(`/staff/patients/${String(p.id)}/links/`, { op })
    expect(s.ran()).toBe(true)
    expect(res.statusCode).toBe(404)
    expect(await s.count(`login WHERE sign_in = '${p.number}'`)).toBe(0)
    expect(await s.count(`login WHERE email = 'beside${p.number}@example.com'`)).toBe(0)
    expect(await s.count('login_patient')).toBe(0)
    expect(await s.lines('login_create')).toBe(0)
    expect(await s.lines('link_add')).toBe(0)
    expect(s.passwords()).toBe(0)
  })

  const forms = [
    { name: 'the links section', path: 'links/', body: { op: 'add' } },
    { name: 'the page with the look-up', path: 'links/new/', body: {} },
  ]
  for (const form of forms) {
    it(`a link (${form.name}), the record deleted: 404, no link, no line, no notice`, async () => {
      const s = await setUp()
      const p = await s.record()
      const guardian = await portalAs(s.d1, 'patient', s.admin)
      s.beforeNextBatch(() => s.erase(p))
      const res = await s.assistant.post(`/staff/patients/${String(p.id)}/${form.path}`, {
        ...form.body,
        login: guardian.signIn,
        rel: 'father',
      })
      expect(s.ran()).toBe(true)
      expect(res.statusCode).toBe(404)
      expect(await s.count(`login_patient WHERE patient_id = ${String(p.id)}`)).toBe(0)
      expect(await s.lines('link_add')).toBe(0)
      expect(await s.notices('account_linked')).toBe(0)
    })

    it(`a link (${form.name}), the login removed: the live record gets no link`, async () => {
      const s = await setUp()
      const { person, p: theirs } = await s.patient()
      const other = await s.record()
      s.beforeNextBatch(() => s.erase(theirs))
      const res = await s.assistant.post(`/staff/patients/${String(other.id)}/${form.path}`, {
        ...form.body,
        login: person.signIn,
        rel: 'mother',
      })
      expect(res.statusCode).toBe(404)
      expect(await s.count(`login_patient WHERE patient_id = ${String(other.id)}`)).toBe(0)
      expect(await s.lines('link_add')).toBe(0)
      expect(await s.notices('account_linked')).toBe(0)
    })
  }

  it('a link removed by the deletion first: 404, no line, no notice', async () => {
    const s = await setUp()
    const { person, p } = await s.patient()
    s.beforeNextBatch(() => s.erase(p))
    const res = await s.assistant.post(`/staff/patients/${String(p.id)}/links/`, {
      op: 'remove',
      login: String(person.loginId),
    })
    expect(res.statusCode).toBe(404)
    expect(await s.lines('link_remove')).toBe(0)
    expect(await s.notices('unlinked')).toBe(0)
  })

  it('a one-time password: 404, the removed login takes none, no line, none shown', async () => {
    const s = await setUp()
    const { person, p } = await s.patient()
    s.beforeNextBatch(() => s.erase(p))
    const token = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    const res = await s.assistant.post(`/staff/logins/${String(person.loginId)}/password/`, {
      checked: 'yes',
      form_token: token,
    })
    expect(s.ran()).toBe(true)
    expect(res.statusCode).toBe(404)
    const left = await row<{ password_hash: string; must_change: number }>(
      s.db,
      `SELECT password_hash, must_change FROM login WHERE id = ${String(person.loginId)}`,
    )
    expect(left).toEqual({ password_hash: '', must_change: 0 })
    expect(await s.lines('otp_issue')).toBe(0)
    expect(s.passwords()).toBe(0)
  })

  it('Q11 e: every address of a removed login’s password is 404 afterwards too', async () => {
    const s = await setUp()
    const { person, p } = await s.patient()
    await s.erase(p)
    const path = `/staff/logins/${String(person.loginId)}/password/`
    expect((await s.assistant.get(path)).statusCode).toBe(404)
    expect((await s.admin.post(path, { checked: 'yes' })).statusCode).toBe(404)
  })

  it('a new record with a guardian whose login was removed: 404 and nothing is left', async () => {
    const s = await setUp()
    const { person, p } = await s.patient()
    const before = await s.count('issued_number')
    s.beforeNextBatch(() => s.erase(p))
    const res = await s.assistant.post('/staff/patients/new/', {
      first: 'Child',
      last: 'Beside',
      tel: '09120000077',
      lang: 'en',
      login: 'guardian',
      guardian: person.signIn,
      rel: 'mother',
      anyway: 'yes',
    })
    expect(s.ran()).toBe(true)
    expect(res.statusCode).toBe(404)
    expect(await s.count('issued_number')).toBe(before)
    expect(await s.count("patient WHERE first_name = 'Child'")).toBe(0)
    expect(await s.lines('patient_create')).toBe(0)
    expect(await s.lines('link_add')).toBe(0)
  })

  it('a message to the patient: 404, nothing stored, no line, no notice', async () => {
    const s = await setUp()
    const p = await s.record()
    s.beforeNextBatch(() => s.erase(p))
    const res = await s.assistant.post(`/staff/patients/${String(p.id)}/talk/`, {
      text: 'Sample message',
    })
    expect(s.ran()).toBe(true)
    expect(res.statusCode).toBe(404)
    expect(await s.count('patient_message')).toBe(0)
    expect(await s.lines('talk_write')).toBe(0)
    expect(await s.notices('sent')).toBe(0)
  })

  it('a new colleague message about the patient, and a reply: 404, no text, no notice', async () => {
    const s = await setUp()
    const p = await s.record()
    s.beforeNextBatch(() => s.erase(p))
    const made = await s.assistant.post('/staff/messages/', {
      to: 'all',
      patient: String(p.id),
      text: 'Sample about the patient',
    })
    expect(s.ran()).toBe(true)
    expect(made.statusCode).toBe(404)
    expect(await s.count('staff_message')).toBe(0)
    expect(await s.notices('sent')).toBe(0)

    const q = await s.record()
    await s.assistant.post('/staff/messages/', { to: 'all', patient: String(q.id), text: 'First' })
    const thread = await row<{ id: number }>(s.db, 'SELECT max(id) AS id FROM staff_message')
    const sentBefore = await s.lines('message_send')
    await s.db.prepare('DELETE FROM staff_notice').run()
    s.beforeNextBatch(() => s.erase(q))
    const reply = await s.assistant.post('/staff/messages/', {
      thread: String(thread?.id),
      text: 'Sample reply',
    })
    expect(s.ran()).toBe(true)
    expect(reply.statusCode).toBe(404)
    expect(await s.count("staff_message WHERE text = 'Sample reply'")).toBe(0)
    expect(await s.lines('message_send')).toBe(sentBefore)
    expect(await s.notices('sent')).toBe(0)
  })

  it('the details form and "verify": 404, no line, no notice', async () => {
    const s = await setUp()
    for (const [path, body, action, notice] of [
      [
        'details/',
        { first: 'Sample', last: 'New', tel: '09120000078', sex: '', lang: 'en' },
        'patient_edit',
        'saved',
      ],
      ['details/verify/', {}, 'patient_verify', 'verified'],
    ] as const) {
      const p = await s.record()
      s.beforeNextBatch(() => s.erase(p))
      const res = await s.assistant.post(`/staff/patients/${String(p.id)}/${path}`, body)
      expect(s.ran(), path).toBe(true)
      expect(res.statusCode, path).toBe(404)
      expect(await s.lines(action), path).toBe(0)
      expect(await s.notices(notice), path).toBe(0)
    }
  })
})

describe('bug cr-11-sit4-pen-01: the patient’s writes beside a deletion', () => {
  const person = {
    first: 'Added',
    last: 'Beside',
    birth_year: '1960',
    birth_month: '3',
    birth_day: '4',
    rel: 'mother',
  }

  it.each(['mother', 'self'])(
    'a person added (%s) by a login that the deletion removes: 404, no record, number or line',
    async (rel) => {
      const s = await setUp()
      const { person: login, p } = await s.patient(rel === 'self' ? 'mother' : 'self')
      const before = await s.count('issued_number')
      s.beforeNextBatch(() => s.erase(p))
      const res = await login.post('/en/portal/people/new/', { ...person, rel })
      expect(s.ran()).toBe(true)
      expect(res.statusCode).toBe(404)
      expect(await s.count('issued_number')).toBe(before)
      expect(await s.count("patient WHERE first_name = 'Added'")).toBe(0)
      expect(await s.count('login_patient')).toBe(0)
      expect(await s.lines('patient_create')).toBe(0)
      expect(await s.lines('link_add')).toBe(0)
    },
  )

  it('a person added by an admin acting as the patient: 404 and nothing is left', async () => {
    const s = await setUp()
    const { person: login, p } = await s.patient()
    const second = await portalAs(s.d1, 'admin', s.admin)
    const acting = await second.post(`/staff/admin/act/${String(login.loginId)}/`, {
      reason: 'Sample reason for the test',
    })
    expect(acting.statusCode).toBe(303)
    const before = await s.count('issued_number')
    s.beforeNextBatch(() => s.erase(p))
    const res = await second.post('/en/portal/people/new/', person)
    expect(s.ran()).toBe(true)
    expect(res.statusCode).toBe(404)
    expect(await s.count('issued_number')).toBe(before)
    expect(await s.count("patient WHERE first_name = 'Added'")).toBe(0)
    expect(await s.lines('patient_create')).toBe(0)
  })

  it('two adds of oneself at once: one record, the other 409 self_exists, never 500', async () => {
    const s = await setUp()
    const login = await portalAs(s.d1, 'patient', s.admin)
    const before = (await s.count('issued_number')) ?? 0
    const send = () => login.post('/en/portal/people/new/', { ...person, rel: 'self' })
    const results = await Promise.all([send(), send()])
    expect(results.map((r) => r.statusCode).sort()).toEqual([303, 409])
    expect(await s.count('issued_number')).toBe(before + 1)
  })

  const writes = [
    {
      name: 'a message',
      path: '/portal/record/reply/',
      body: { text: 'Sample reply from the patient' },
      table: 'patient_message',
      action: 'talk_write',
      notice: 'sent',
    },
    {
      name: 'a change request',
      path: '/portal/details/change/',
      body: { city: 'Sample city' },
      table: 'admin_request',
      action: 'change_request',
      notice: 'change_sent',
    },
    {
      name: 'an erase request',
      path: '/portal/erase/',
      body: { sure: 'yes' },
      table: 'admin_request',
      action: 'admin_request_raise',
      notice: 'erase_asked',
    },
  ]
  it.each(writes)('$name: 404, nothing stored, no line, no notice', async (w) => {
    const s = await setUp()
    const { person: login, p } = await s.patient()
    s.beforeNextBatch(() => s.erase(p))
    const res = await login.post(w.path, w.body)
    expect(s.ran()).toBe(true)
    expect(res.statusCode).toBe(404)
    expect(await s.count(w.table)).toBe(0)
    expect(await s.lines(w.action)).toBe(0)
    expect(await s.notices(w.notice)).toBe(0)
    expect(await rows(s.db, 'SELECT id FROM login_patient')).toHaveLength(0)
  })
})

describe('bug cr-11-sit4-pen-01: the other writes that name a record', () => {
  it('a message edited or withdrawn while its record is deleted: 404, the text is not kept', async () => {
    for (const op of ['edit', 'withdraw']) {
      const s = await setUp()
      const p = await s.record()
      await s.assistant.post(`/staff/patients/${String(p.id)}/talk/`, { text: 'First text' })
      const made = await row<{ id: number }>(s.db, 'SELECT max(id) AS id FROM patient_message')
      s.beforeNextBatch(() => s.erase(p))
      const res = await s.assistant.post(`/staff/talk/${String(made?.id)}/${op}/`, {
        text: 'Second text',
      })
      expect(s.ran(), op).toBe(true)
      expect(res.statusCode, op).toBe(404)
      expect(await s.count("patient_message WHERE text = 'Second text'"), op).toBe(0)
      expect(await s.lines(`message_${op}`), op).toBe(0)
    }
  })

  it('"add this email" on a record deleted meanwhile: 404, no email written', async () => {
    const s = await setUp()
    const p = await s.record()
    await s.db.prepare(`UPDATE patient SET email = NULL WHERE id = ${String(p.id)}`).run()
    s.beforeNextBatch(() => s.erase(p))
    const res = await s.assistant.post(`/staff/patients/${String(p.id)}/details/email/`, {
      op: 'add',
      email: 'late.sample@example.com',
    })
    expect(s.ran()).toBe(true)
    expect(res.statusCode).toBe(404)
    expect(await s.count("patient WHERE email = 'late.sample@example.com'")).toBe(0)
    expect(await s.lines('patient_edit')).toBe(0)
  })

  it('a person opened on the portal, deleted meanwhile: 404 and it is not kept as open', async () => {
    const s = await setUp()
    const { person: login } = await s.patient()
    const other = await s.record()
    await link(s.db, login.loginId, other.id, 'mother')
    s.beforeNextBatch(() => s.erase(other))
    const res = await login.post('/portal/switch/', { patient: String(other.id) })
    expect(s.ran()).toBe(true)
    expect(res.statusCode).toBe(404)
    expect(await s.count(`session WHERE current_patient = ${String(other.id)}`)).toBe(0)
  })
})
