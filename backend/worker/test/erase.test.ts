// cr-11-T44: the deletion batch (R103, BA-104; architecture 3.10, D51). A marker is planted in
// every text column that belongs to a record; after a deletion none is found anywhere, except in
// what a sealed record keeps. A text column this file does not know fails the first test, so a
// later column cannot be forgotten. Test data only: every value is a made-up marker.
import { describe, expect, it } from 'vitest'
import type { PortalSession } from '../src/auth/sessions.js'
import type { D1Database } from '../src/bindings.js'
import { unlinkedRows } from '../src/db/erase.js'
import { eraseMedical, erasePatient, type EraseRequest } from '../src/records/erase.js'
import { row, rows, run } from './helpers/forms.js'
import { NOW, portalAs } from './helpers/portal.js'
import { useLocalD1 } from './helpers/worker.js'

const d1 = useLocalD1()

/** Columns a sealed record keeps (R103: who it was, past visits, notes, messages, pathway,
 *  payments). Everything else planted must be gone from it too. */
const KEPT = [
  'patient.first_name',
  'patient.last_name',
  'patient.name_key',
  'patient.father_name',
  'patient.birth_date',
  'patient.first_name_en',
  'patient.last_name_en',
  'patient.name_key_en',
  'booking.note',
  'note.heading',
  'note.text',
  'patient_message.text',
  'staff_message.text',
  'entry_version.text',
  'pathway_event.surgery_date',
  'pathway_event.place_key',
  'pathway_event.procedure',
  // (Q11 g) Check-ups and the next step stay with the pathway.
  'follow_up.due_on',
  'follow_up.note',
  'payment.receipt',
  'payment.note',
  'fee_adjustment.reason',
]

/** Columns that hold something about a person and go in every deletion. */
const GOES = [
  'patient.national_code',
  'patient.passport_no',
  'patient.nationality',
  'patient.mobile',
  'patient.landline',
  'patient.email',
  'patient.province',
  'patient.city',
  'patient.address',
  'patient.postal_code',
  'patient.em_name',
  'patient.em_first',
  'patient.em_last',
  'patient.em_rel',
  'patient.em_tel',
  'patient.insurer',
  'patient.insurance_no',
  'patient.supp_insurer',
  'patient.supp_no',
  'patient.referral_source',
  'patient.referral_name',
  'booking.name',
  'booking.first_name',
  'booking.last_name',
  'booking.first_name_en',
  'booking.last_name_en',
  'booking.phone',
  'booking.email',
  'booking.patient_number_hint',
  'booking.referral_name',
  'request.name',
  'request.first_name',
  'request.last_name',
  'request.first_name_en',
  'request.last_name_en',
  'request.phone',
  'request.email',
  'request.country',
  'request.country_other',
  'request.preferred_days',
  'request.note',
  'admin_request.reason',
  'admin_request.proposed',
  'admin_request.reply',
  'login.sign_in',
  'login.password_hash',
  'login.email',
  'login.name_fa',
  'login.name_en',
  'login.first_fa',
  'login.last_fa',
  'login.first_en',
  'login.last_en',
  'session.acting_reason',
  'record_action.reason',
  'satisfaction.comment',
]

/** Text columns that hold nothing about a person, and why. */
const NOT_PERSONAL = [
  // Digits of the phone's calling code; emptied with the phone (asserted below).
  'patient.mobile_cc',
  'patient.landline_cc',
  'patient.em_tel_cc',
  'booking.phone_cc',
  'request.phone_cc',
  // One of a fixed list, by a check or by the form that writes it.
  'patient.sex',
  'patient.lang',
  'patient.pathway_stage',
  'patient.consent_source',
  'booking.status',
  'booking.cancelled_by',
  'booking.reason',
  'booking.heard_from',
  'booking.lang',
  'booking.source',
  'booking.visit_state',
  'booking.surgery_hint',
  'request.kind',
  'request.status',
  'request.cause',
  'request.reach_by',
  'request.reason',
  'request.lang',
  'request.whom',
  'admin_request.kind',
  'admin_request.status',
  'admin_request_event.action',
  'login.role',
  'login.status',
  'login_patient.relationship',
  'note.kind',
  'entry_version.entry_type',
  'payment.state',
  'payment.method',
  'fee_adjustment.kind',
  'follow_up.kind',
  'pathway_event.stage',
  'record_action.action',
  'satisfaction.answer',
  'patient_erasure.scope',
  'patient_erasure.asked_by',
  // Random keys and hashes; a number is never used again, so it stays issued (R59).
  'booking.reference',
  'booking.view_key',
  'booking.form_token',
  'request.reference',
  'request.view_key',
  'request.form_token',
  'issued_number.number',
  'session.token_hash',
  'session.csrf',
  'attempt.kind',
  'attempt.subject',
  // Not about one record: days, staff, the site. act_reason is what an admin wrote about acting
  // as a login and is append-only by trigger (D37).
  'closure.note',
  'opening.date',
  'opening.opens',
  'opening.closes',
  'opening.note',
  'doctor.title',
  'doctor.name_fa',
  'doctor.name_en',
  'doctor.first_fa',
  'doctor.last_fa',
  'doctor.first_en',
  'doctor.last_en',
  'doctor_hours.weekday',
  'doctor_hours.opens',
  'doctor_hours.closes',
  'site_switch.feature',
  'site_switch.place',
  'site_switch.lang',
  'staff_notice.notice',
  'audit.action',
  'audit.fields',
  'act_reason.reason',
]

/** A value for `column` that names the column and the row (`who`). Columns with a shape of their
 *  own get one that nothing else has. */
function mark(column: string, who: string): string {
  if (column === 'patient.national_code') return who === 'kept' ? '7310000001' : '7310000002'
  if (column === 'patient.birth_date') return who === 'kept' ? '1913-01-03' : '1913-01-04'
  if (column === 'follow_up.due_on') return '1913-02-05'
  if (column === 'pathway_event.surgery_date') return '1913-02-06'
  return `zz~${column}~${who}`
}

/** Inserts a row; `text` names the columns to plant, for the person `who`. */
async function plant(
  db: D1Database,
  table: string,
  who: string,
  fixed: Record<string, string | number | null>,
  text: readonly string[] = [],
): Promise<number> {
  const values: Record<string, string | number | null> = { ...fixed }
  for (const column of text) values[column] = mark(`${table}.${column}`, who)
  const columns = Object.keys(values)
  // Table and column names are this file's own literals; every value is bound.
  const made = await db
    .prepare(
      `INSERT INTO ${table} (${columns.join(', ')})
       VALUES (${columns.map((_, i) => `?${String(i + 1)}`).join(', ')})`,
    )
    .bind(...Object.values(values))
    .run()
  return made.meta.last_row_id
}

const textOf = (table: string): string[] =>
  [...KEPT, ...GOES].filter((c) => c.startsWith(`${table}.`)).map((c) => c.slice(table.length + 1))

const DAY = 86_400
let keys = 0
const key = (): string => `key-${String((keys += 1)).padStart(18, '0')}`

/** A record with a merged one, its logins, visits and everything else that can name it, and a
 *  relative's unlinked booking with the same phone. `medical` false: no checked-in visit, note,
 *  message or payment. */
async function world(medical: boolean) {
  const s = await portalAs(d1(), 'admin')
  const db = s.db
  const staff = s.loginId
  const patient = await plant(db, 'patient', 'kept', { created_at: NOW }, textOf('patient'))
  await plant(
    db,
    'patient',
    'merged',
    { created_at: NOW, merged_into: patient, archived_at: NOW },
    textOf('patient'),
  )
  const otherPatient = await plant(db, 'patient', 'other', {
    created_at: NOW,
    first_name: 'Sample',
    last_name: 'Other',
    name_key: 'sampleother',
  })
  await plant(db, 'issued_number', 'kept', {
    number: '3700001',
    patient_id: patient,
    issued_at: NOW,
  })
  const login = (who: string) =>
    plant(db, 'login', who, { created_at: NOW, role: 'patient' }, textOf('login'))
  const own = await login('own')
  const guardian = await login('guardian')
  const link = (l: number, p: number, relationship: string) =>
    plant(db, 'login_patient', '', {
      login_id: l,
      patient_id: p,
      relationship,
      created_at: NOW,
    })
  await link(own, patient, 'self')
  await link(guardian, patient, 'mother')
  await link(guardian, otherPatient, 'mother')
  const session = (account: number, more: Record<string, number | string>) =>
    plant(db, 'session', '', {
      token_hash: key(),
      account_id: account,
      csrf: key(),
      created_at: NOW,
      last_seen_at: NOW,
      ...more,
    })
  await session(own, {})
  await session(guardian, { current_patient: patient })
  await session(staff, {
    acting_as: own,
    acting_since: NOW,
    acting_reason: mark('session.acting_reason', 'admin'),
  })

  const visit = (who: string, at: number, more: Record<string, string | number | null>) =>
    plant(
      db,
      'booking',
      who,
      {
        reference: String(31_000_000 + (keys += 1)),
        view_key: key(),
        starts_at: at,
        ends_at: at + 900,
        is_child: 1,
        age: 9,
        reason: 'eyelids',
        lang: 'fa',
        source: 'web',
        created_at: NOW,
        doctor_id: 1,
        ...more,
      },
      textOf('booking'),
    )
  const past = await visit('past', NOW - 30 * DAY, {
    patient_id: patient,
    ...(medical ? { visit_state: 'seen', arrived_at: NOW - 30 * DAY } : {}),
  })
  const upcoming = await visit('upcoming', NOW + 3 * DAY, { patient_id: patient })
  // Unlinked, with the record's phone: one the admin ticks and a relative's that stays unticked.
  const unlinked = async (who: string, at: number) => {
    const id = await visit(who, at, { patient_id: null })
    await run(
      db,
      `UPDATE booking SET phone = '${mark('patient.mobile', 'kept')}' WHERE id = ${String(id)}`,
    )
    return id
  }
  const ticked = await unlinked('ticked', NOW + 4 * DAY)
  const relative = await unlinked('relative', NOW + 5 * DAY)
  const request = (who: string, more: Record<string, string | number | null>) =>
    plant(
      db,
      'request',
      who,
      {
        reference: String(52_000_000 + (keys += 1)),
        view_key: key(),
        kind: 'call',
        cause: 'chosen',
        reason: 'eyelids',
        lang: 'fa',
        created_at: NOW,
        ...more,
      },
      textOf('request'),
    )
  await request('of-a-visit', { booking_id: past })
  const byPhone = await request('by-phone', {})
  await run(
    db,
    `UPDATE request SET phone = '${mark('patient.mobile', 'kept')}' WHERE id = ${String(byPhone)}`,
  )
  const admin = (who: string, more: Record<string, string | number>) =>
    plant(
      db,
      'admin_request',
      who,
      { raised_by: staff, created_at: NOW, ...more },
      textOf('admin_request'),
    )
  const asked = await admin('asked', { kind: 'delete', erase: 1, patient_id: patient })
  const change = await admin('change', { kind: 'detail_change', patient_id: patient })
  const mergeAsk = await admin('merge', {
    kind: 'merge',
    patient_id: otherPatient,
    other_patient_id: patient,
  })
  await plant(
    db,
    'record_action',
    'kept',
    { patient_id: patient, action: 'archive', author: staff, at: NOW },
    textOf('record_action'),
  )
  await plant(
    db,
    'satisfaction',
    'kept',
    { booking_id: past, doctor_id: 1, answer: 'good', at: NOW },
    textOf('satisfaction'),
  )
  await plant(db, 'fee_adjustment', 'kept', {
    booking_id: upcoming,
    kind: 'free',
    author: staff,
    created_at: NOW,
    reason: mark('fee_adjustment.reason', 'kept'),
  })
  if (medical) {
    await plant(
      db,
      'follow_up',
      'kept',
      { patient_id: patient, kind: 'requested', created_by: staff, created_at: NOW },
      textOf('follow_up'),
    )
    await plant(
      db,
      'pathway_event',
      'kept',
      { patient_id: patient, stage: 'operated', author: staff, at: NOW },
      textOf('pathway_event'),
    )
    const note = await plant(
      db,
      'note',
      'kept',
      { patient_id: patient, kind: 'general', author: staff, created_at: NOW },
      textOf('note'),
    )
    const message = await plant(
      db,
      'patient_message',
      'kept',
      { patient_id: patient, author: own, created_at: NOW },
      textOf('patient_message'),
    )
    const thread = await plant(
      db,
      'staff_message',
      'kept',
      { patient_id: patient, sender: staff, addressee: staff, created_at: NOW },
      textOf('staff_message'),
    )
    // A reply names no record of its own: it goes with the message it answers.
    const reply = await plant(
      db,
      'staff_message',
      'reply',
      { thread_id: thread, sender: staff, addressee: staff, created_at: NOW },
      textOf('staff_message'),
    )
    await plant(db, 'message_read', '', { message_id: thread, login_id: staff, read_at: NOW })
    await plant(db, 'staff_unread', '', { login_id: staff, message_id: reply })
    const payment = await plant(
      db,
      'payment',
      'kept',
      { booking_id: past, state: 'paid', amount: 100, author: staff, created_at: NOW },
      textOf('payment'),
    )
    for (const [type, id] of [
      ['note', note],
      ['patient_message', message],
      ['staff_message', reply],
      ['payment', payment],
    ] as const) {
      await plant(
        db,
        'entry_version',
        type,
        { entry_type: type, entry_id: id, version: 1, editor: staff, edited_at: NOW },
        textOf('entry_version'),
      )
    }
  }

  const session0: PortalSession = {
    id: 1,
    loginId: staff,
    role: 'admin',
    signIn: s.signIn,
    email: s.signIn,
    nameFa: '',
    nameEn: '',
    csrf: s.csrf,
    mustChange: false,
    createdAt: NOW,
    actingAs: null,
    actingSince: null,
    admin: null,
  }
  const ctx = { db, now: NOW + 60, session: session0 }
  const erase = (over: Partial<EraseRequest> = {}) =>
    erasePatient(ctx, {
      patient,
      askedBy: 'desk',
      at: ctx.now,
      author: staff,
      mayDelete: false,
      bookings: [ticked],
      requests: [byPhone],
      ...over,
    })
  return {
    ...{ db, ctx, erase, staff, patient, otherPatient, own, guardian },
    ...{ past, upcoming, ticked, relative, byPhone, asked, change, mergeAsk },
  }
}

/** Every text column of every table. */
async function textColumns(db: D1Database): Promise<string[]> {
  const tables = await rows<{ name: string }>(
    db,
    `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
     AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%' ORDER BY name`,
  )
  const found: string[] = []
  for (const { name } of tables) {
    for (const c of await rows<{ name: string; type: string }>(db, `PRAGMA table_info(${name})`)) {
      if (c.type === 'TEXT') found.push(`${name}.${c.name}`)
    }
  }
  return found
}

/** The columns where a planted value still stands. A marker copied into another column is reported
 *  under the column it is found in. The guardian has a second record and keeps their own login:
 *  what is marked as theirs is not the deleted person's. */
async function remaining(db: D1Database): Promise<string[]> {
  const planted = /^(zz~|731000000|1913-0)/
  const found = new Set<string>()
  for (const column of await textColumns(db)) {
    const [table = '', name = ''] = column.split('.')
    for (const r of await rows<{ v: string }>(
      db,
      `SELECT "${name}" AS v FROM ${table} WHERE "${name}" IS NOT NULL`,
    )) {
      if (planted.test(r.v) && !r.v.endsWith('~guardian')) found.add(column)
    }
  }
  return [...found].sort()
}

/** `remaining` without the relative's own booking. */
async function left(t: Awaited<ReturnType<typeof world>>): Promise<string[]> {
  await run(t.db, `DELETE FROM booking WHERE id = ${String(t.relative)}`)
  return remaining(t.db)
}

const booking = (db: D1Database, id: number) =>
  row<Record<string, unknown>>(db, `SELECT * FROM booking WHERE id = ${String(id)}`)

const scope = (db: D1Database) =>
  rows(db, 'SELECT patient_id, scope, asked_by, author FROM patient_erasure')

describe('cr-11-T44: the deletion batch (R103, BA-104)', () => {
  it('every text column of the schema is known: it goes, a sealed record keeps it, or it names nobody', async () => {
    const t = await world(true)
    const known = new Set([...KEPT, ...GOES, ...NOT_PERSONAL])
    expect((await textColumns(t.db)).filter((c) => !known.has(c))).toEqual([])
    // And each of the first two lists was planted, so the tests below can find them.
    const there = await remaining(t.db)
    expect([...KEPT, ...GOES].filter((c) => !there.includes(c))).toEqual([])
  })

  it('a record with a medical part is sealed: nothing planted is left but what it keeps', async () => {
    const t = await world(true)
    expect(await t.erase()).toBe('erased')
    expect(await left(t)).toEqual([...KEPT].sort())
    expect(await scope(t.db)).toEqual([
      { patient_id: t.patient, scope: 'sealed', asked_by: 'desk', author: t.staff },
    ])
    expect(
      await row(
        t.db,
        `SELECT deleted_at, sealed_at, mobile_cc FROM patient WHERE id = ${String(t.patient)}`,
      ),
    ).toEqual({ deleted_at: t.ctx.now, sealed_at: t.ctx.now, mobile_cc: null })
    // The merged record keeps no name.
    expect(
      await row(t.db, `SELECT first_name FROM patient WHERE merged_into = ${String(t.patient)}`),
    ).toEqual({ first_name: '' })
  })

  it.each([
    ['holds no medical content', false, false],
    ['holds some and medical records may be deleted', true, true],
  ])('a record that %s: nothing planted is left anywhere', async (_, medical, mayDelete) => {
    const t = await world(medical)
    expect(await t.erase({ mayDelete })).toBe('erased')
    expect(await left(t)).toEqual([])
    expect(await scope(t.db)).toMatchObject([{ scope: 'all' }])
    expect(await rows(t.db, 'SELECT id FROM note UNION ALL SELECT id FROM staff_message')).toEqual(
      [],
    )
    expect(await rows(t.db, 'SELECT id FROM entry_version')).toEqual([])
    expect(
      await row(t.db, `SELECT sealed_at FROM patient WHERE id = ${String(t.patient)}`),
    ).toEqual({ sealed_at: null })
    // Visits and payments stay as rows with no person, so totals do not change.
    expect(await booking(t.db, t.past)).toMatchObject({ name: '', age: null })
    expect(await rows(t.db, 'SELECT amount FROM payment')).toEqual(medical ? [{ amount: 100 }] : [])
  })

  it('upcoming visits are cancelled and their times freed; the ticked booking with them, a relative’s is left', async () => {
    const t = await world(true)
    expect((await unlinkedRows(t.db, t.patient)).map((r) => `${r.kind}:${String(r.id)}`)).toEqual(
      expect.arrayContaining([
        `booking:${String(t.ticked)}`,
        `booking:${String(t.relative)}`,
        `request:${String(t.byPhone)}`,
      ]),
    )
    await t.erase()
    for (const id of [t.upcoming, t.ticked]) {
      expect(await booking(t.db, id)).toMatchObject({
        status: 'cancelled',
        cancelled_by: 'staff',
        name: '',
        phone: '',
        note: '',
      })
    }
    expect(await booking(t.db, t.past)).toMatchObject({ status: 'booked', name: '' })
    expect(await booking(t.db, t.relative)).toMatchObject({
      status: 'booked',
      name: mark('booking.name', 'relative'),
    })
  })

  it('an id ticked for a booking or request that carries neither the phone nor the email changes nothing', async () => {
    const t = await world(true)
    await run(
      t.db,
      `UPDATE booking SET phone = '+989120000099', email = NULL WHERE id = ${String(t.relative)}`,
    )
    await t.erase({ bookings: [t.relative], requests: [999] })
    expect(await booking(t.db, t.relative)).toMatchObject({ status: 'booked' })
  })

  it('a login with this record only is disabled and emptied; one with a second record loses only the link', async () => {
    const t = await world(true)
    await t.erase()
    const login = (id: number) =>
      row<{ sign_in: string; email: string | null; status: string; password_hash: string }>(
        t.db,
        `SELECT sign_in, email, status, password_hash FROM login WHERE id = ${String(id)}`,
      )
    expect(await login(t.own)).toMatchObject({ email: null, status: 'disabled', password_hash: '' })
    expect((await login(t.own))?.sign_in).toMatch(/^erased-[0-9a-f]{32}$/)
    expect(await login(t.guardian)).toMatchObject({
      sign_in: mark('login.sign_in', 'guardian'),
      status: 'active',
    })
    expect(await rows(t.db, 'SELECT login_id, patient_id FROM login_patient')).toEqual([
      { login_id: t.guardian, patient_id: t.otherPatient },
    ])
    expect(await rows(t.db, `SELECT id FROM session WHERE account_id = ${String(t.own)}`)).toEqual(
      [],
    )
    expect(
      await rows(
        t.db,
        'SELECT id FROM session WHERE current_patient IS NOT NULL OR acting_as IS NOT NULL',
      ),
    ).toEqual([])
  })

  it('the request answered is done, the others about the record are declined, and one line names no value', async () => {
    const t = await world(true)
    await t.erase()
    expect(
      await rows(t.db, 'SELECT id, status, reason, proposed, reply FROM admin_request ORDER BY id'),
    ).toEqual(
      [
        [t.asked, 'done'],
        [t.change, 'declined'],
        [t.mergeAsk, 'declined'],
      ].map(([request, status]) => ({ id: request, status, reason: '', proposed: '', reply: '' })),
    )
    expect(
      await rows(t.db, 'SELECT request_id, action FROM admin_request_event ORDER BY request_id'),
    ).toHaveLength(3)
    expect(
      await rows(
        t.db,
        "SELECT actor, patient_id, fields FROM audit WHERE action = 'patient_erase'",
      ),
    ).toEqual([{ actor: t.staff, patient_id: t.patient, fields: '' }])
    expect(await rows(t.db, 'SELECT number FROM issued_number')).toEqual([{ number: '3700001' }])
  })

  it('a batch that loses its guard changes nothing: erased already, or merged meanwhile (409)', async () => {
    const t = await world(true)
    await t.erase()
    const state = async () =>
      JSON.stringify(
        await Promise.all(
          ['patient', 'booking', 'login', 'audit', 'patient_erasure', 'admin_request'].map((name) =>
            rows(t.db, `SELECT * FROM ${name}`),
          ),
        ),
      )
    const before = await state()
    // The same second and admin, with the switch now on: still nothing.
    expect(await t.erase({ mayDelete: true, bookings: [t.relative] })).toBe('already')
    expect(await state()).toBe(before)

    const merged = await world(true)
    await run(
      merged.db,
      `UPDATE patient SET merged_into = ${String(merged.otherPatient)} WHERE id = ${String(merged.patient)}`,
    )
    expect(await merged.erase()).toBe('already')
    expect(await rows(merged.db, 'SELECT patient_id FROM patient_erasure')).toEqual([])
    expect(await booking(merged.db, merged.upcoming)).toMatchObject({ status: 'booked' })
  })

  it('a sealed record’s medical part can be deleted later; then nothing planted is left', async () => {
    const t = await world(true)
    await t.erase()
    expect(await eraseMedical(t.ctx, t.otherPatient)).toBe(false)
    expect(await eraseMedical(t.ctx, t.patient)).toBe(true)
    expect(await left(t)).toEqual([])
    expect(await scope(t.db)).toMatchObject([{ scope: 'all' }])
    expect(await rows(t.db, 'SELECT id FROM entry_version')).toEqual([])
    expect(await eraseMedical(t.ctx, t.patient)).toBe(false)
  })
})
