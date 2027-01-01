// Migration 0015 on local D1 (cr-11-T3; R2b, R20b, BA-93, BA-114 h; openapi.yaml Q1, Q8, Q15,
// Q17): a database at 0014 with records as they are stored today, then the migration. The stored
// name key and phone code are compared with nameKey and splitPhone of @clinic/shared themselves.
// Test data only.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { nameKey } from '@clinic/shared/core'
import { PHONES, portalScenario } from '@clinic/shared/fixtures'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { callingCodeInUse, splitPhone } from '../../../shared/src/calling-codes-server.js'
import type { D1Database, D1Value } from '../src/bindings.js'
import { MIGRATIONS, localD1, statementsOf, type LocalD1 } from './helpers/d1.js'
import { rows } from './helpers/forms.js'

const FILE = '0015_names_phones_email.sql'
const STATEMENTS = statementsOf(readFileSync(join(MIGRATIONS, FILE), 'utf8'))

/** A key as a 0014 database holds it: the folds there were before cr-11 (Arabic yeh, alef maksura
 *  and yeh with hamza, Arabic kaf, vowel marks, spaces, case) and none of the ones cr-11 added. */
const oldKey = (name: string) =>
  name
    .replace(/[\u064A\u0649\u0626]/g, '\u06CC')
    .replace(/\u0643/g, '\u06A9')
    .replace(/[\u064B-\u0652\u0640\s\u200C]/g, '')
    .toLowerCase()

const NAMES: readonly (readonly [string, string])[] = [
  ...portalScenario.patients.map((p) => [p.first, p.last] as const),
  ['آرمان', 'مؤمنی'],
  // The Arabic pair (standards 13h): hamza under alef, hamza on yeh, teh marbuta.
  ['\u0625\u064A\u0645\u0627\u0646', 'الحمزة'],
  ['أم\u064Aنة', 'الطائ\u064A'],
  // The superscript alef.
  ['رحم\u0670ن', 'نمونه'],
]

const PHONE_LIST: readonly string[] = [
  ...portalScenario.patients.flatMap((p) => (p.tel === null ? [] : [p.tel])),
  ...Object.values(PHONES)
    .flat()
    .filter((p) => p.startsWith('+')),
  // One made-up number for every code in use, built here so none is written down.
  ...Array.from({ length: 999 }, (_, i) => String(i + 1))
    .filter(callingCodeInUse)
    .map((cc) => `+${cc}${'0'.repeat(8)}`),
  // A code nobody uses.
  `+999${'0'.repeat(8)}`,
]

let d1: LocalD1
let db: D1Database
let id = 0

const run = (sql: string, ...values: D1Value[]) =>
  db
    .prepare(sql)
    .bind(...values)
    .run()

async function login(email: string | null, role = 'patient'): Promise<number> {
  id += 1
  await run(
    `INSERT INTO login (id, sign_in, email, role, name_fa, name_en, password_hash, created_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'x', 0)`,
    1000 + id,
    `sample${String(id)}`,
    email,
    role,
    role === 'patient' ? '' : 'سید علی رضایی',
    role === 'patient' ? '' : 'Sample',
  )
  return 1000 + id
}

async function patient(
  first: string,
  last: string,
  more: Record<string, D1Value> = {},
): Promise<number> {
  id += 1
  const row = {
    id: 2000 + id,
    first_name: first,
    last_name: last,
    name_key: oldKey(`${first}${last}`),
    created_at: 0,
    ...more,
  }
  const columns = Object.keys(row)
  await run(
    `INSERT INTO patient (${columns.join(', ')})
     VALUES (${columns.map((_, i) => `?${String(i + 1)}`).join(', ')})`,
    ...Object.values(row),
  )
  return row.id
}

const link = (loginId: number, patientId: number, relationship = 'self') =>
  run(
    `INSERT INTO login_patient (login_id, patient_id, relationship, created_at) VALUES (?1, ?2, ?3, 0)`,
    loginId,
    patientId,
    relationship,
  )

async function booking(n: number, name: string, phone: string): Promise<void> {
  await run(
    `INSERT INTO booking (id, reference, view_key, starts_at, ends_at, name, phone, is_child, reason,
       lang, source, created_at)
     VALUES (?1, ?2, ?3, ?4, ?4 + 900, ?5, ?6, 0, 'other', 'fa', 'web', 0)`,
    3000 + n,
    String(70_000_000 + n),
    `view-${String(n)}`,
    n * 1000,
    name,
    phone,
  )
}

async function request(n: number, name: string, phone: string | null): Promise<void> {
  await run(
    `INSERT INTO request (id, reference, view_key, kind, cause, name, phone, email, reason, lang,
       created_at)
     VALUES (?1, ?2, ?3, 'call', 'chosen', ?4, ?5, 'sample@example.com', 'other', 'fa', 0)`,
    5000 + n,
    String(80_000_000 + n),
    `request-${String(n)}`,
    name,
    phone,
  )
}

const email: Record<string, number> = {}

beforeAll(async () => {
  d1 = await localD1({ upTo: '0014_account_linked_notice.sql' })
  db = d1.db
  for (const [first, last] of NAMES) await patient(first, last)
  for (const [i, phone] of PHONE_LIST.entries()) {
    await booking(i + 1, 'سید علی رضایی', phone)
    await request(i + 1, 'رضا', phone)
    await patient('Sample', 'Phone', { mobile: phone, landline: phone, em_tel: phone })
  }
  await booking(900, '  Sample   Two  Spaces ', PHONE_LIST[0] ?? '')
  await booking(901, 'علی\u200Cرضا', PHONE_LIST[0] ?? '')
  await request(900, 'Sample Person', null)
  await login(null, 'assistant')

  // BA-114 h.
  email.filled = await patient('Sample', 'Filled')
  await link(await login('filled@example.com'), email.filled)
  email.differs = await patient('Sample', 'Differs', { email: 'record@example.com' })
  await link(await login('account@example.com'), email.differs)
  email.guardian = await patient('Sample', 'Ward')
  await link(await login('guardian@example.com'), email.guardian, 'mother')
  email.none = await patient('Sample', 'None')
  await link(await login(null), email.none)
  email.deleted = await patient('', '', { deleted_at: 5 })
  await link(await login('deleted@example.com'), email.deleted)

  await patient('Sample', 'Kin', { em_name: 'سید علی رضایی', consent_at: 7 })
  await run("INSERT INTO attempt (kind, subject, at) VALUES ('add-person', 'kept', 1)")
  const author = await login(null)
  await run(
    `INSERT INTO patient_message (patient_id, author, text, created_at)
     VALUES (?1, ?2, 'Sample', 40), (?1, ?2, 'Sample', 90)`,
    email.filled,
    author,
  )

  await db.batch(STATEMENTS.map((s) => db.prepare(s)))
})

afterAll(async () => {
  await d1.dispose()
})

describe('cr-11-T3: names (BA-93, BA-116)', () => {
  it('every stored name_key equals nameKey of the name, after one run and after a second', async () => {
    const check = async () => {
      const stored = await rows<{ first_name: string; last_name: string; name_key: string }>(
        db,
        'SELECT first_name, last_name, name_key FROM patient',
      )
      expect(stored.length).toBeGreaterThan(NAMES.length)
      for (const p of stored) expect(p.name_key).toBe(nameKey(`${p.first_name}${p.last_name}`))
    }
    await check()
    const folding = STATEMENTS.filter((s) => s.startsWith('UPDATE patient SET name_key'))
    expect(folding).toHaveLength(1)
    await db.batch(folding.map((s) => db.prepare(s)))
    await check()
  })

  it('one text is split at the last space, one word is a first name, and both are marked', async () => {
    const split = (table: string, n: number) =>
      rows(
        db,
        `SELECT name, first_name, last_name, name_check, first_name_en FROM ${table} WHERE id = ${String(n)}`,
      )
    expect(await split('booking', 3001)).toEqual([
      {
        name: 'سید علی رضایی',
        first_name: 'سید علی',
        last_name: 'رضایی',
        name_check: 1,
        first_name_en: '',
      },
    ])
    expect(await split('request', 5001)).toMatchObject([
      { first_name: 'رضا', last_name: '', name_check: 1 },
    ])
    expect(await split('booking', 3900)).toMatchObject([
      { first_name: 'Sample Two', last_name: 'Spaces' },
    ])
    // A half-space is not a split point.
    expect(await split('booking', 3901)).toMatchObject([
      { first_name: 'علی\u200Cرضا', last_name: '' },
    ])
  })

  it('staff names and the emergency contact are split; a patient login and a plain record are not marked', async () => {
    expect(
      await rows(
        db,
        "SELECT name_fa, first_fa, last_fa, first_en, last_en, name_check FROM login WHERE role = 'assistant'",
      ),
    ).toEqual([
      {
        name_fa: 'سید علی رضایی',
        first_fa: 'سید علی',
        last_fa: 'رضایی',
        first_en: 'Sample',
        last_en: '',
        name_check: 1,
      },
    ])
    expect(
      await rows(db, "SELECT id FROM login WHERE role = 'patient' AND name_check = 1"),
    ).toEqual([])
    expect(
      await rows(db, 'SELECT em_name, em_first, em_last, name_check FROM patient WHERE name_check'),
    ).toEqual([{ em_name: 'سید علی رضایی', em_first: 'سید علی', em_last: 'رضایی', name_check: 1 }])
  })
})

describe('cr-11-T3: phone codes (R20b)', () => {
  it('every stored code is the one splitPhone gives, null when the number begins with none', async () => {
    const stored = await rows<{ phone: string | null; cc: string | null }>(
      db,
      `SELECT phone, phone_cc AS cc FROM booking UNION ALL SELECT phone, phone_cc FROM request
       UNION ALL SELECT mobile, mobile_cc FROM patient UNION ALL SELECT landline, landline_cc FROM patient
       UNION ALL SELECT em_tel, em_tel_cc FROM patient`,
    )
    expect(stored.length).toBeGreaterThan(PHONE_LIST.length * 5)
    for (const s of stored) {
      expect(s.cc, s.phone ?? '').toBe(s.phone === null ? null : (splitPhone(s.phone)?.cc ?? null))
    }
  })

  it('a code the number does not start with is refused, on insert and on update', async () => {
    const phone = PHONE_LIST[0] ?? ''
    for (const [table, column, cc] of [
      ['booking', 'phone', 'phone_cc'],
      ['request', 'phone', 'phone_cc'],
      ['patient', 'mobile', 'mobile_cc'],
      ['patient', 'landline', 'landline_cc'],
      ['patient', 'em_tel', 'em_tel_cc'],
    ] as const) {
      const where = `WHERE id = (SELECT min(id) FROM ${table} WHERE ${column} = '${phone}')`
      for (const bad of ['44', '', '9x']) {
        await expect(run(`UPDATE ${table} SET ${cc} = ?1 ${where}`, bad)).rejects.toThrow(
          /does not fit/,
        )
      }
    }
    await expect(patient('Sample', 'Wrong', { mobile: phone, mobile_cc: '44' })).rejects.toThrow(
      /does not fit/,
    )
    await expect(patient('Sample', 'NoNumber', { mobile_cc: '98' })).rejects.toThrow(/does not fit/)
  })

  it('the previous Worker changes a number without the code column: written, the stale code dropped', async () => {
    const p = await patient('Sample', 'Moved', {
      mobile: '+989120000011',
      mobile_cc: '98',
      landline: '+989120000011',
      landline_cc: '98',
    })
    const read = () =>
      rows(db, `SELECT mobile, mobile_cc, landline_cc FROM patient WHERE id = ${String(p)}`)
    await run(
      'UPDATE patient SET mobile = ?2, landline = landline WHERE id = ?1',
      p,
      '+96890000011',
    )
    expect(await read()).toEqual([{ mobile: '+96890000011', mobile_cc: null, landline_cc: '98' }])
    await run(
      'UPDATE patient SET mobile = ?2, mobile_cc = ?3 WHERE id = ?1',
      p,
      '+989120000013',
      '98',
    )
    await run('UPDATE patient SET mobile = ?2 WHERE id = ?1', p, '+989120000011')
    expect(await read()).toEqual([{ mobile: '+989120000011', mobile_cc: '98', landline_cc: '98' }])
    await run('UPDATE patient SET mobile = NULL WHERE id = ?1', p)
    expect(await read()).toEqual([{ mobile: null, mobile_cc: null, landline_cc: '98' }])
  })
})

describe('cr-11-T3: email, agreement, conversation and limits', () => {
  it('BA-114 h: only an empty record email is filled, from its own login', async () => {
    const of = async (n: number | undefined) =>
      (await rows(db, `SELECT email FROM patient WHERE id = ${String(n)}`))[0]
    expect(await of(email.filled)).toEqual({ email: 'filled@example.com' })
    expect(await of(email.differs)).toEqual({ email: 'record@example.com' })
    expect(await of(email.guardian)).toEqual({ email: null })
    expect(await of(email.none)).toEqual({ email: null })
    expect(await of(email.deleted)).toEqual({ email: null })
    expect(await rows(db, "SELECT id FROM login WHERE email = 'account@example.com'")).toHaveLength(
      1,
    )
  })

  it('a stored agreement is from a staff form; the last message is counted; attempts are kept', async () => {
    expect(
      await rows(db, 'SELECT consent_source FROM patient WHERE consent_at IS NOT NULL'),
    ).toEqual([{ consent_source: 'staff_form' }])
    expect(
      await rows(db, 'SELECT id, last_message_at FROM patient WHERE last_message_at IS NOT NULL'),
    ).toEqual([{ id: email.filled, last_message_at: 90 }])
    for (const kind of ['suggest', 'search']) {
      await run('INSERT INTO attempt (kind, subject, at) VALUES (?1, ?2, 2)', kind, 'new')
    }
    await expect(
      run("INSERT INTO attempt (kind, subject, at) VALUES ('x', 'y', 2)"),
    ).rejects.toThrow()
    expect(await rows(db, "SELECT kind FROM attempt WHERE subject = 'kept'")).toEqual([
      { kind: 'add-person' },
    ])
    expect(await rows(db, "SELECT name FROM sqlite_master WHERE name = 'migration_cc'")).toEqual([])
  })
})
