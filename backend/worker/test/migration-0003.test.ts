// cr-8-T3: migration 0003_portal.sql on local D1 (architecture 3.9 "Migrations", section 4, D36,
// D37, D39; open question 24). Applied to an empty database and to one holding a cr-7 booking, a
// request linked to it, a staff account with a session and its notice; the rows read back, the
// account is an admin login that signs in with its cr-7 password, the cr-7 sessions are over,
// the audit and entry_version triggers abort, and the booking index is per doctor.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { FIXED_NOW } from '@clinic/shared/fixtures'
import { afterEach, describe, expect, it } from 'vitest'
import { seconds } from '@clinic/backend/pure'
import type { D1Database } from '../src/bindings.js'
import { insertBookingGuarded, uniqueColumn } from '../src/db/index.js'
import { hashCr7Password } from '../src/password.js'
import { localD1, MIGRATIONS, statementsOf, type LocalD1 } from './helpers/d1.js'
import { encode, row, rows } from './helpers/forms.js'
import { bookingRow, requestRow } from './helpers/rows.js'
import { FORM, SAME, STAFF_KEY, cookieOf, staffWorker } from './helpers/staff.js'

const NOW = seconds(FIXED_NOW)
const PORTAL = statementsOf(readFileSync(join(MIGRATIONS, '0003_portal.sql'), 'utf8'))

let open: LocalD1[] = []
async function database(upTo?: string): Promise<LocalD1> {
  const d1 = await localD1(upTo === undefined ? {} : { upTo })
  open.push(d1)
  return d1
}
afterEach(async () => {
  for (const d1 of open) await d1.dispose()
  open = []
})

async function names(db: D1Database, type: string): Promise<string[]> {
  return (
    await rows<{ name: string }>(
      db,
      `SELECT name FROM sqlite_master WHERE type = '${type}' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name`,
    )
  ).map((r) => r.name)
}

const TABLES = [
  'admin_request',
  'admin_request_event',
  'attempt',
  'audit',
  'booking',
  'closure',
  'doctor',
  'doctor_hours',
  'entry_version',
  'fee_adjustment',
  'follow_up',
  'issued_number',
  'login',
  'login_patient',
  'message_read',
  'note',
  'pathway_event',
  'patient',
  'patient_message',
  'payment',
  'request',
  'satisfaction',
  'session',
  'staff_message',
  'staff_notice',
]

describe('cr-8-T3: 0003 on an empty database', () => {
  it('makes every table of architecture section 4, doctor 1, the four triggers, and drops staff_account', async () => {
    const { db } = await database('0003_portal.sql')
    expect(await names(db, 'table')).toEqual(TABLES)
    expect(await names(db, 'trigger')).toEqual([
      'audit_no_delete',
      'audit_no_update',
      'entry_version_no_delete',
      'entry_version_no_update',
    ])
    expect(await rows(db, 'SELECT id, title, active FROM doctor')).toEqual([
      { id: 1, title: 'doctor', active: 1 },
    ])
    const indexes = await names(db, 'index')
    expect(indexes).toContain('booking_one_per_doctor_time')
    expect(indexes).not.toContain('booking_one_per_time')
    expect(indexes).toContain('login_email')
    expect(indexes).toContain('login_patient_one_self')
  })

  it('the foreign keys of session and closure now name login (the rename carried them)', async () => {
    const { db } = await database()
    for (const table of ['session', 'closure']) {
      const keys = await rows<{ table: string }>(db, `PRAGMA foreign_key_list(${table})`)
      expect(keys.map((k) => k.table)).toContain('login')
    }
  })
})

describe('cr-8-T3: 0003 on a database holding cr-7 data (open question 24, first half)', () => {
  async function cr7Data(): Promise<{ d1: LocalD1; pass: string }> {
    const d1 = await database('0002_staff_notice.sql')
    const { db } = d1
    // As the cr-7 Worker wrote it: no doctor column yet.
    const b = bookingRow(NOW + 86_400)
    const booked = await db
      .prepare(
        `INSERT INTO booking (reference, view_key, starts_at, ends_at, name, phone, is_child,
           reason, lang, source, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0, ?7, 'fa', 'web', ?8)
         RETURNING id`,
      )
      .bind(b.reference, b.view_key, b.starts_at, b.ends_at, b.name, b.phone, b.reason, NOW)
      .first<{ id: number }>()
    if (booked === null) throw new Error('booking not stored')
    const request = requestRow(NOW)
    await db
      .prepare(
        `INSERT INTO request (reference, view_key, kind, cause, name, phone, reason, lang,
           created_at, booking_id) VALUES (?1, ?2, 'call', 'chosen', ?3, ?4, 'strabismus', 'fa', ?5, ?6)`,
      )
      .bind(request.reference, request.view_key, request.name, request.phone, NOW, booked.id)
      .run()
    const pass = 'abcde-fghij-klmno-pqrst-uvwxy-z'
    await db
      .prepare(
        "INSERT INTO staff_account (id, username, password_hash, created_at) VALUES (7, 'maryam', ?1, ?2)",
      )
      .bind(await hashCr7Password(pass, STAFF_KEY), NOW)
      .run()
    await db
      .prepare(
        "INSERT INTO session (id, token_hash, account_id, csrf, created_at, last_seen_at) VALUES (3, 'h', 7, 'c', ?1, ?1)",
      )
      .bind(NOW)
      .run()
    await db.prepare("INSERT INTO staff_notice (session_id, notice) VALUES (3, 'corrected')").run()
    await db.batch(PORTAL.map((s) => db.prepare(s)))
    return { d1, pass }
  }

  it('the booking, the request and its link read back; the booking is doctor 1s; cr-7 sessions and notices are gone', async () => {
    const { d1 } = await cr7Data()
    const { db } = d1
    expect(
      await row(db, 'SELECT doctor_id, status, patient_id, visit_state, booked_by FROM booking'),
    ).toEqual({
      doctor_id: 1,
      status: 'booked',
      patient_id: null,
      visit_state: null,
      booked_by: null,
    })
    expect(
      await row(
        db,
        'SELECT r.kind, r.booking_id = b.id AS linked FROM request r JOIN booking b ON b.id = r.booking_id',
      ),
    ).toEqual({ kind: 'call', linked: 1 })
    expect(await row(db, 'SELECT count(*) AS n FROM session')).toEqual({ n: 0 })
    expect(await row(db, 'SELECT count(*) AS n FROM staff_notice')).toEqual({ n: 0 })
  })

  it('the staff account is an admin login with its user name as sign-in and name, and signs in with its cr-7 password', async () => {
    const { d1, pass } = await cr7Data()
    expect(
      await row(
        d1.db,
        'SELECT id, sign_in, role, name_fa, name_en, email, must_change, status FROM login',
      ),
    ).toEqual({
      id: 7,
      sign_in: 'maryam',
      role: 'admin',
      name_fa: 'maryam',
      name_en: 'maryam',
      email: null,
      must_change: 0,
      status: 'active',
    })
    const t = await staffWorker(d1, { keepDb: true })
    // A cr-7 password is compared as cr-7 compared it: case and dashes ignored.
    const res = await t.app.inject({
      method: 'POST',
      url: '/sign-in/',
      headers: { 'content-type': FORM, ...SAME },
      payload: encode({ user: 'Maryam', pass: pass.toUpperCase() }),
    })
    expect(res.statusCode).toBe(303)
    expect(res.headers.location).toBe('/staff/')
    expect(cookieOf(res)).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(await row(d1.db, 'SELECT account_id FROM session')).toEqual({ account_id: 7 })
  })
})

describe('cr-8-T3: append-only tables (D37)', () => {
  it('an UPDATE or DELETE on audit is aborted by its trigger, and the row stays', async () => {
    const { db } = await database()
    await db.prepare("INSERT INTO audit (at, action) VALUES (1, 'sign_in')").run()
    await expect(db.prepare("UPDATE audit SET action = 'x'").run()).rejects.toThrow(
      /audit is append-only/,
    )
    await expect(db.prepare('DELETE FROM audit').run()).rejects.toThrow(/audit is append-only/)
    expect(await rows(db, 'SELECT at, action FROM audit')).toEqual([{ at: 1, action: 'sign_in' }])
  })

  it('an UPDATE or DELETE on entry_version is aborted by its trigger, and the row stays', async () => {
    const { db } = await database()
    await db
      .prepare("INSERT INTO login (id, sign_in, password_hash, created_at) VALUES (1, 'a', 'x', 0)")
      .run()
    await db
      .prepare(
        `INSERT INTO entry_version (entry_type, entry_id, version, text, edited_at, editor)
         VALUES ('note', 1, 1, 'before', 1, 1)`,
      )
      .run()
    await expect(db.prepare("UPDATE entry_version SET text = 'after'").run()).rejects.toThrow(
      /entry_version is append-only/,
    )
    await expect(db.prepare('DELETE FROM entry_version').run()).rejects.toThrow(
      /entry_version is append-only/,
    )
    expect(await rows(db, 'SELECT text FROM entry_version')).toEqual([{ text: 'before' }])
  })
})

describe('cr-8-T3: one booking per time per doctor (criterion 6, D39)', () => {
  it('two doctors at one time are both booked; a second at that time for one doctor hits the unique index', async () => {
    const { db } = await database()
    await db
      .prepare("INSERT INTO doctor (id, title, created_at) VALUES (2, 'optometrist', 0)")
      .run()
    const start = NOW + 86_400
    const insert = (doctor: number) =>
      db
        .prepare(
          `INSERT INTO booking (reference, view_key, starts_at, ends_at, name, phone, is_child,
             reason, lang, source, created_at, doctor_id)
           VALUES (?1, ?2, ?3, ?4, 'a', '+989120000001', 0, 'strabismus', 'fa', 'web', ?3, ?5)`,
        )
        .bind(
          String(30_000_000 + Math.floor(Math.random() * 9_000_000)),
          `key-${String(Math.random())}`,
          start,
          start + 900,
          doctor,
        )
        .run()
    await insert(1)
    await insert(2)
    let refused: unknown = null
    try {
      await insert(1)
    } catch (err) {
      refused = err
    }
    expect(String(refused)).toMatch(
      /UNIQUE constraint failed: booking\.doctor_id, booking\.starts_at/,
    )
    // The guarded insert reads the index's last column, so a race still answers "taken".
    expect(uniqueColumn(refused, 'booking')).toBe('starts_at')
    expect(await row(db, "SELECT count(*) AS n FROM booking WHERE status = 'booked'")).toEqual({
      n: 2,
    })
    // A cancelled booking does not hold the time.
    await db.prepare("UPDATE booking SET status = 'cancelled' WHERE doctor_id = 1").run()
    await insert(1)
  })

  it('the cr-7 booking path books into doctor 1', async () => {
    const { db } = await database()
    const made = await insertBookingGuarded(db, bookingRow(NOW + 86_400), null)
    expect(made.kind).toBe('inserted')
    expect(await row(db, 'SELECT doctor_id FROM booking')).toEqual({ doctor_id: 1 })
  })
})
