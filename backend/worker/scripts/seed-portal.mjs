// `npm run seed:worker -w backend -- [--persist-to <dir>] [--key <file>]` (cr-8-T13; standards 13g
// "Test data"; architecture section 9 "Environments"). Local D1 only: writes the portal scenario of
// `@clinic/shared/fixtures` (portalScenario) as SQL to a mode-0600 file in a new temporary
// directory and prints the `wrangler d1 execute DB --local` line, or, with --persist-to, applies it
// to that local directory and deletes the file. It never touches a remote database.
//
// - Refused when ENVIRONMENT=production.
// - Every seeded login's password is SEED_PASSWORD (environment, required), hashed by the Worker's
//   own code (compiled to worker/dist first) with STAFF_PASSWORD_KEY (environment, or --key file),
//   so the Worker that runs with that key signs them in. A login whose scenario status is
//   `must_change` holds SEED_PASSWORD as a one-time password valid 7 days from applying.
// - It prints no password and no hash.
// - Fixed ids and INSERT OR IGNORE: running it twice gives the same rows.
// - This task seeds logins, calendars, records, numbers, links, bookings, notes and requests to the
//   admin; each later backend task adds its own tables' rows here (cr-8-T13). cr-8-T17 adds the
//   weekly hours of every doctor but doctor 1 (D39) and the bookings' cr-8 columns (hint,
//   referral); cr-8-T18 the visit times (arrived, in examination, seen).
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { nameKey, normaliseOneTimePassword, splitPhone } from '@clinic/shared/core'
import { PHONES, portalScenario } from '@clinic/shared/fixtures'
import { secretBytes } from '../dist/bytes.js'
import { hashPassword } from '../dist/password.js'

const USAGE = 'usage: npm run seed:worker -w backend -- [--persist-to <dir>] [--key <file>]'
const PRODUCT = fileURLToPath(new URL('../../../', import.meta.url))

class Refused extends Error {}

const LOGIN_ID = 1001
const PATIENT_ID = 2001
const BOOKING_ID = 3001
const NOTE_ID = 4001
const REQUEST_ID = 5001
const HOURS_ID = 6001
const PATHWAY_ID = 7001
/** (cr-8-T17) Seeded weekly hours of the doctors other than doctor 1, whose hours are the
 *  configuration's (D39): the second doctor on Saturday and Monday afternoons, the optometrist on
 *  Sunday and Tuesday mornings, so the routine page (R91) has times. Test data only. */
const SEED_HOURS = {
  2: {
    slot: 15,
    spans: [
      ['sat', '16:00', '18:00'],
      ['mon', '16:00', '18:00'],
    ],
  },
  3: {
    slot: 30,
    spans: [
      ['sun', '10:00', '12:00'],
      ['tue', '10:00', '13:00'],
    ],
  },
}
const SLOT_MINUTES = 15
/** Tehran is UTC+3:30 all year (architecture section 4). */
const TEHRAN = 210
const OTP_SECONDS = 7 * 86400
/** When the seeded visits were booked: the day before, so that none counts towards today's
 *  ceiling of web bookings (R26a) and a tester has all of it. */
const BOOKED_AT = 'unixepoch() - 86400'

/** (cr-11-T53) What the testers need of cr-11 and the scenario of web/'s gallery does not hold.
 *  Its own numbers, phones, names and days, so that no other row's count or search changes. */
export const CR11 = {
  /** A patient's login with two records that asked to be deleted. */
  login: { key: 'eraser', id: 1101, number: '9100003' },
  /** A calendar that no login holds. */
  doctor: { id: 4, title: 'doctor', fa: ['دکتر', 'بی‌حساب آزمایشی'], en: ['Dr', 'Nologin'] },
  records: {
    /** Nothing medical: all of it goes. */
    empty: { id: 2101, number: '9100001', first: 'آزمون', last: 'بی‌پرونده' },
    /** A visit seen and a note: kept sealed. */
    medical: { id: 2102, number: '9100002', first: 'آزمون', last: 'پرونده‌دار' },
    /** Its erase request is open. */
    asked: { id: 2103, number: '9100003', first: 'آزمون', last: 'درخواست‌داده' },
    /** Its erase request was declined, with the office's reason. */
    declined: { id: 2104, number: '9100004', first: 'آزمون', last: 'ردشده' },
    /** Visits are linked here by mistake; they are `right`'s. */
    wrong: { id: 2105, number: '9100005', first: 'آزمون', last: 'اشتباهی' },
    right: { id: 2106, number: '9100006', first: 'آزمون', last: 'درستی' },
  },
}

const phoneOf = (record) => `+98935000${record.number.slice(-4)}`

/** A Tehran day, `offset` days from today, then SQLite date modifiers. */
const dayFrom = (offset, ...then) =>
  `date(${[`'now'`, `'+${String(TEHRAN)} minutes'`, `'${offset >= 0 ? '+' : ''}${String(offset)} days'`, ...then.map((m) => `'${m}'`)].join(', ')})`
const instantSql = (day, time) => `(unixepoch(${day} || ' ${time}:00') - ${String(TEHRAN * 60)})`

/** The first Saturday at least this many days ahead starts the closed run of five days. */
const RUN_AFTER = 200

function cr11Lines(loginId, hash) {
  const { login, doctor, records } = CR11
  const lines = ['-- (cr-11-T53) states for the testers']
  const assistant = loginId.get('assistant')
  const admin = loginId.get('admin')
  const insert = (table, row) =>
    lines.push(
      `INSERT OR IGNORE INTO ${table} (${Object.keys(row).join(', ')}) VALUES (${Object.values(row).join(', ')});`,
    )
  const long = 'unixepoch() - 400 * 86400'

  insert('doctor', {
    id: doctor.id,
    title: lit(doctor.title),
    name_fa: lit(doctor.fa.join(' ')),
    name_en: lit(doctor.en.join(' ')),
    first_fa: lit(doctor.fa[0]),
    last_fa: lit(doctor.fa[1]),
    first_en: lit(doctor.en[0]),
    last_en: lit(doctor.en[1]),
    active: 1,
    created_at: 'unixepoch()',
  })

  insert('login', {
    id: login.id,
    sign_in: lit(login.number),
    role: lit('patient'),
    name_fa: lit(''),
    name_en: lit(''),
    password_hash: lit(hash),
    status: lit('active'),
    created_at: 'unixepoch()',
  })

  for (const [key, r] of Object.entries(records)) {
    insert('patient', {
      id: r.id,
      first_name: lit(r.first),
      last_name: lit(r.last),
      name_key: lit(nameKey(`${r.first}${r.last}`)),
      mobile: lit(phoneOf(r)),
      mobile_cc: lit('98'),
      email: key === 'medical' ? lit('seed.medical@example.com') : 'NULL',
      // One record whose split name is still to be checked (R2b).
      name_check: key === 'empty' ? 1 : 0,
      created_at: long,
    })
    insert('issued_number', { number: lit(r.number), patient_id: r.id, issued_at: long })
  }
  for (const [record, relationship] of [
    [records.asked, 'self'],
    [records.declined, 'guardian'],
  ]) {
    insert('login_patient', {
      login_id: login.id,
      patient_id: record.id,
      relationship: lit(relationship),
      created_at: 'unixepoch()',
    })
  }
  insert('admin_request', {
    id: 5101,
    kind: lit('delete'),
    erase: 1,
    raised_by: login.id,
    patient_id: records.asked.id,
    status: lit('open'),
    created_at: 'unixepoch()',
  })
  insert('admin_request', {
    id: 5102,
    kind: lit('delete'),
    erase: 1,
    raised_by: login.id,
    patient_id: records.declined.id,
    status: lit('declined'),
    reply: lit('دلیل نمونه: یک پرداخت هنوز باز است.'),
    created_at: 'unixepoch() - 2 * 86400',
    decided_at: 'unixepoch() - 86400',
    decided_by: admin,
  })
  insert('note', {
    id: 4101,
    patient_id: records.medical.id,
    kind: lit('general'),
    heading: lit('visit'),
    text: lit('Sample note of a seen visit (test data).'),
    author: loginId.get('drFerdousi'),
    created_at: long,
  })

  let booking = 0
  const visit = ({ day, time, person, patient = null, state = null, extra = {} }) => {
    booking += 1
    const starts = instantSql(day, time)
    const arrived = ['arrived', 'in_exam', 'seen'].includes(state)
    insert('booking', {
      id: 3100 + booking,
      reference: lit(String(70_000_100 + booking)),
      view_key: lit(`seed-view-key-cr11-${String(booking)}`),
      starts_at: starts,
      ends_at: `${starts} + ${String(SLOT_MINUTES * 60)}`,
      status: lit(state === 'cancelled' ? 'cancelled' : 'booked'),
      name: lit(`${person.first} ${person.last}`),
      first_name: lit(person.first),
      last_name: lit(person.last),
      phone: lit(phoneOf(person)),
      phone_cc: lit('98'),
      is_child: 0,
      reason: lit('strabismus'),
      lang: lit('fa'),
      source: lit('web'),
      created_at: BOOKED_AT,
      doctor_id: 1,
      patient_id: patient === null ? 'NULL' : patient.id,
      visit_state: state === 'cancelled' ? 'NULL' : lit(state),
      arrived_at: arrived ? starts : 'NULL',
      in_exam_at: ['in_exam', 'seen'].includes(state) ? `${starts} + 300` : 'NULL',
      seen_at: state === 'seen' ? `${starts} + 900` : 'NULL',
      ...extra,
    })
  }

  const past = dayFrom(-40)
  visit({
    day: past,
    time: '15:00',
    person: records.medical,
    patient: records.medical,
    state: 'seen',
  })
  // (Q23) A visit linked to the wrong record in each state.
  ;['arrived', 'in_exam', 'seen', 'no_show', 'cancelled'].forEach((state, i) =>
    visit({
      day: past,
      time: `1${String(6 + Math.floor(i / 2))}:${i % 2 === 0 ? '00' : '30'}`,
      person: records.right,
      patient: records.wrong,
      state,
    }),
  )
  const ahead = dayFrom(190)
  visit({ day: ahead, time: '16:00', person: records.right, patient: records.wrong })
  // Unlinked: likely (phone and name), possible (name alone), and no record.
  visit({ day: ahead, time: '16:30', person: records.right })
  visit({ day: ahead, time: '17:00', person: { ...records.right, number: '9100007' } })
  visit({
    day: ahead,
    time: '17:30',
    person: { first: 'آزمون', last: 'ناشناس', number: '9100008' },
  })

  // (Q21, Q22) The office closed for five days from a Saturday, two visits marked.
  const first = dayFrom(RUN_AFTER, 'weekday 6')
  for (let i = 0; i < 5; i += 1) {
    const day = dayFrom(RUN_AFTER, 'weekday 6', `+${String(i)} days`)
    const starts = instantSql(day, '00:00')
    insert('closure', {
      id: 8001 + i,
      starts_at: starts,
      ends_at: `${starts} + 86400`,
      note: lit('Sample closed run'),
      created_by: 'NULL',
      // One moment for the run, so that it is one row of the page.
      created_at: `${instantSql(first, '00:00')} - 300 * 86400`,
    })
  }
  for (const [i, number] of [
    [0, '9100009'],
    [2, '9100010'],
  ]) {
    visit({
      day: dayFrom(RUN_AFTER, 'weekday 6', `+${String(i)} days`),
      time: '16:00',
      person: { first: 'آزمون', last: 'تعطیلی', number },
      extra: { closure_id: 8001 + i },
    })
  }
  // A Friday opened for doctor 1.
  insert('opening', {
    id: 8101,
    doctor_id: 1,
    date: dayFrom(220, 'weekday 5'),
    opens: lit('10:00'),
    closes: lit('12:00'),
    note: lit('Sample opened day'),
    created_by: assistant,
    created_at: 'unixepoch()',
  })
  return lines
}

/** A SQL literal: a string quoted, a number as written, null as NULL. Values are fixtures only. */
function lit(v) {
  if (v === null || v === undefined) return 'NULL'
  if (typeof v === 'number') return String(v)
  return `'${String(v).replaceAll("'", "''")}'`
}

/** (cr-11, openapi.yaml Q2) The code written beside a number. */
const codeOf = (e164) => (e164 === null ? null : (splitPhone(e164)?.cc ?? null))

/** A stored name as first and last: split at the last space, as migration 0015 does. */
function split(name) {
  const at = name.lastIndexOf(' ')
  return at === -1 ? [name, ''] : [name.slice(0, at), name.slice(at + 1)]
}

/** A staff login's or a doctor's two names in both scripts; a patient's login holds none. */
const staffNames = (name, staff) =>
  [...split(staff ? name.fa : ''), ...split(staff ? name.en : '')].map(lit)

function parseArgs(argv) {
  const rest = [...argv]
  const take = (flag) => {
    const at = rest.indexOf(flag)
    if (at === -1) return null
    const value = rest[at + 1] ?? ''
    rest.splice(at, 2)
    if (value === '' || value.startsWith('--')) throw new Refused(USAGE)
    return value
  }
  const persistTo = take('--persist-to')
  const key = take('--key')
  if (rest.length !== 0) throw new Refused(USAGE)
  return { persistTo, key }
}

/** The SQL for `scenario`. `hashes` maps a login key to its stored hash. */
export function seedSql(scenario, hashes) {
  const loginId = new Map(scenario.logins.map((l, i) => [l.key, LOGIN_ID + i]))
  const patientId = new Map(scenario.patients.map((p, i) => [p.key, PATIENT_ID + i]))
  const lines = ['-- seed:worker (cr-8-T13): the portal scenario; test data only; no password.']

  for (const l of scenario.logins) {
    const id = loginId.get(l.key)
    const mustChange = l.status === 'must_change'
    const signIn = l.number ?? l.email
    lines.push(
      `INSERT OR IGNORE INTO login (id, sign_in, email, role, name_fa, name_en, first_fa, last_fa, first_en, last_en, password_hash, must_change, otp_expires_at, status, created_at) VALUES (${[
        id,
        lit(signIn),
        lit(l.email),
        lit(l.role),
        lit(l.name.fa),
        lit(l.name.en),
        ...staffNames(l.name, l.role !== 'patient'),
        lit(hashes.get(l.key)),
        mustChange ? 1 : 0,
        mustChange ? `unixepoch() + ${String(OTP_SECONDS)}` : 'NULL',
        lit(l.status === 'disabled' ? 'disabled' : 'active'),
        'unixepoch()',
      ].join(', ')});`,
    )
  }

  for (const d of scenario.doctors) {
    const login = d.login === null ? 'NULL' : String(loginId.get(d.login))
    if (d.id === 1) {
      // Doctor 1 is made by the migration (D39); its names stay the configured ones (R5).
      lines.push(`UPDATE doctor SET login_id = ${login} WHERE id = 1 AND login_id IS NULL;`)
    } else {
      lines.push(
        `INSERT OR IGNORE INTO doctor (id, login_id, title, name_fa, name_en, first_fa, last_fa, first_en, last_en, active, created_at) VALUES (${[
          d.id,
          login,
          lit(d.title),
          lit(d.name.fa),
          lit(d.name.en),
          ...staffNames(d.name, true),
          1,
          'unixepoch()',
        ].join(', ')});`,
      )
    }
  }

  let hoursId = HOURS_ID
  for (const d of scenario.doctors) {
    const hours = SEED_HOURS[d.id]
    if (d.id === 1 || hours === undefined) continue
    for (const [day, opens, closes] of hours.spans) {
      lines.push(
        `INSERT OR IGNORE INTO doctor_hours (id, doctor_id, weekday, opens, closes, slot_minutes) VALUES (${[
          hoursId,
          d.id,
          lit(day),
          lit(opens),
          lit(closes),
          hours.slot,
        ].join(', ')});`,
      )
      hoursId += 1
    }
  }
  for (const p of scenario.patients) {
    const id = patientId.get(p.key)
    const mobile = p.tel?.startsWith('+98') ? p.tel : null
    const foreign = p.tel !== null && mobile === null ? p.tel : null
    lines.push(
      `INSERT OR IGNORE INTO patient (id, first_name, last_name, name_key, first_name_en, last_name_en, name_key_en, national_code, birth_date, sex, mobile, mobile_cc, email, verified, possible_duplicate, pathway_stage, archived_at, created_at) VALUES (${[
        id,
        lit(p.first),
        lit(p.last),
        lit(nameKey(`${p.first}${p.last}`)),
        // The scenario's people give no English spelling.
        lit(''),
        lit(''),
        lit(''),
        lit(p.nid === '' ? null : p.nid),
        lit(p.birth),
        lit(p.sex === '' ? null : p.sex),
        lit(mobile ?? foreign),
        lit(codeOf(mobile ?? foreign)),
        lit(p.email),
        p.verified ? 1 : 0,
        p.possibleDuplicate ? 1 : 0,
        lit(p.stage),
        p.archived ? 'unixepoch()' : 'NULL',
        'unixepoch()',
      ].join(', ')});`,
      `INSERT OR IGNORE INTO issued_number (number, patient_id, issued_at) VALUES (${lit(p.number)}, ${String(id)}, unixepoch());`,
    )
  }
  // (Bug cr-8-sit10-mobile-2) Each seeded stage has its history entry (`scenario.pathway`), as the
  // form writes it, so the record's head and its pathway section agree: a week ago; a booked
  // operation in a month at place `other`, an operation a week ago.
  scenario.pathway.forEach((e, i) => {
    if (e.stage === 'none') return
    const when = { surgery_booked: '+30 days', operated: '-7 days' }[e.stage]
    lines.push(
      `INSERT OR IGNORE INTO pathway_event (id, patient_id, stage, surgery_date, place_key, procedure, at, author) VALUES (${[
        PATHWAY_ID + i,
        patientId.get(e.patient),
        lit(e.stage),
        when === undefined ? 'NULL' : `date('now', '+${String(TEHRAN)} minutes', '${when}')`,
        lit(e.stage === 'surgery_booked' ? 'other' : null),
        lit(''),
        'unixepoch() - 7 * 86400',
        loginId.get(e.by),
      ].join(', ')});`,
    )
  })

  // A login's number with no record of its own (R50: a guardian-only login).
  const recordNumbers = new Set(scenario.patients.map((p) => p.number))
  for (const l of scenario.logins) {
    if (l.number !== null && !recordNumbers.has(l.number)) {
      lines.push(
        `INSERT OR IGNORE INTO issued_number (number, login_id, issued_at) VALUES (${lit(l.number)}, ${String(loginId.get(l.key))}, unixepoch());`,
      )
    }
  }

  for (const k of scenario.links) {
    lines.push(
      `INSERT OR IGNORE INTO login_patient (login_id, patient_id, relationship, created_at) VALUES (${[
        loginId.get(k.login),
        patientId.get(k.patient),
        lit(k.relationship),
        'unixepoch()',
      ].join(', ')});`,
    )
  }

  // Bookings on yesterday, today and next month (Tehran days, computed when the SQL is applied).
  scenario.bookings.forEach((b, i) => {
    const day = `date('now', '+${String(TEHRAN)} minutes', '${b.day >= 0 ? '+' : ''}${String(b.day)} days')`
    const starts = `(unixepoch(${day} || ' ${b.time}:00') - ${String(TEHRAN * 60)})`
    const patient = b.patient === null ? null : scenario.patients.find((p) => p.key === b.patient)
    const linkOf = b.patient === null ? null : scenario.links.find((k) => k.patient === b.patient)
    const visit = ['arrived', 'in_exam', 'seen', 'no_show'].includes(b.status) ? b.status : null
    // (cr-8-T18) The visit's times: arrival at the start, examination 5 minutes in, seen at 15.
    const arrived = ['arrived', 'in_exam', 'seen'].includes(b.status) ? starts : 'NULL'
    const inExam = ['in_exam', 'seen'].includes(b.status) ? `${starts} + 300` : 'NULL'
    const seen = b.status === 'seen' ? `${starts} + 900` : 'NULL'
    // (cr-8-T17, R71, R92) A guest booking carries a typed number hint and a referral.
    const guest = b.patient === null && b.status === 'booked'
    lines.push(
      `INSERT OR IGNORE INTO booking (id, reference, view_key, starts_at, ends_at, status, name, phone, is_child, reason, lang, source, created_at, doctor_id, patient_id, visit_state, surgery_hint, booked_by, arrived_at, in_exam_at, seen_at, patient_number_hint, heard_from, referral_name, first_name, last_name, phone_cc) VALUES (${[
        BOOKING_ID + i,
        lit(String(70_000_001 + i)),
        lit(`seed-view-key-${b.key}`),
        starts,
        `${starts} + ${String(SLOT_MINUTES * 60)}`,
        lit(b.status === 'cancelled' ? 'cancelled' : 'booked'),
        lit(
          patient === null || patient === undefined
            ? 'نمونه مهمان'
            : `${patient.first} ${patient.last}`,
        ),
        lit(patient?.tel ?? PHONES.mobile3),
        0,
        lit(b.reason),
        lit('fa'),
        lit(b.bookedBy === 'staff' ? 'staff' : 'web'),
        BOOKED_AT,
        b.doctorId,
        b.patient === null ? 'NULL' : String(patientId.get(b.patient)),
        lit(visit),
        lit(b.surgeryHint),
        b.bookedBy === 'portal' && linkOf ? String(loginId.get(linkOf.login)) : 'NULL',
        arrived,
        inExam,
        seen,
        lit(guest ? (scenario.patients[0]?.number ?? null) : null),
        lit(guest ? 'doctor' : null),
        lit(guest ? 'Dr Test' : null),
        lit(patient?.first ?? 'نمونه'),
        lit(patient?.last ?? 'مهمان'),
        lit(codeOf(patient?.tel ?? PHONES.mobile3)),
      ].join(', ')});`,
    )
  })

  scenario.notes.forEach((n, i) => {
    lines.push(
      `INSERT OR IGNORE INTO note (id, patient_id, kind, heading, text, author, created_at, shared_at, shared_by) VALUES (${[
        NOTE_ID + i,
        patientId.get(n.patient),
        lit(n.kind),
        lit(n.heading),
        lit(n.text),
        loginId.get(n.author),
        'unixepoch()',
        n.shared ? 'unixepoch()' : 'NULL',
        n.shared ? String(loginId.get(n.author)) : 'NULL',
      ].join(', ')});`,
    )
  })

  // (bug cr-8-sit8-pen-01) A detail change holds a real difference the office can approve
  // (BA-75): a landline for a record seeded with none.
  const proposed = JSON.stringify([{ field: 'landline', old: '', new: '+982100000012' }])
  scenario.requests.forEach((r, i) => {
    const decided = r.status === 'open' ? 'NULL' : 'unixepoch()'
    lines.push(
      `INSERT OR IGNORE INTO admin_request (id, kind, raised_by, patient_id, other_patient_id, reason, proposed, status, created_at, decided_at, decided_by) VALUES (${[
        REQUEST_ID + i,
        lit(r.kind),
        loginId.get(r.raisedBy),
        r.patient === null ? 'NULL' : String(patientId.get(r.patient)),
        r.otherPatient === null ? 'NULL' : String(patientId.get(r.otherPatient)),
        lit(r.reason),
        lit(r.kind === 'detail_change' ? proposed : ''),
        lit(r.status),
        'unixepoch()',
        decided,
        r.status === 'open' ? 'NULL' : String(loginId.get('admin')),
      ].join(', ')});`,
    )
  })
  lines.push(...cr11Lines(loginId, hashes.get(CR11.login.key)), '')
  return lines.join('\n')
}

async function main() {
  const { persistTo, key: keyArg } = parseArgs(process.argv.slice(2))
  if ((process.env.ENVIRONMENT ?? '').trim() === 'production') {
    throw new Refused('refused: ENVIRONMENT=production; the seed is for local D1 only')
  }
  const password = process.env.SEED_PASSWORD ?? ''
  if (password === '') throw new Refused('refused: set SEED_PASSWORD (the seeded logins’ password)')
  const from = process.env.INIT_CWD ?? process.cwd()
  const key =
    keyArg === null
      ? (process.env.STAFF_PASSWORD_KEY ?? '')
      : readFileSync(resolve(from, keyArg), 'utf8').trim()
  if (secretBytes(key) === null) {
    throw new Refused(
      'refused: STAFF_PASSWORD_KEY (or --key <file>) must be base64 of at least 32 bytes, the key wrangler dev runs with',
    )
  }

  const hashes = new Map()
  for (const l of portalScenario.logins) {
    const typed = l.status === 'must_change' ? normaliseOneTimePassword(password) : password
    hashes.set(l.key, await hashPassword(typed, key))
  }
  hashes.set(CR11.login.key, await hashPassword(password, key))
  const logins = portalScenario.logins.length + 1
  const dir = mkdtempSync(join(tmpdir(), 'clinic-seed-'))
  const file = join(dir, 'seed.sql')
  writeFileSync(file, seedSql(portalScenario, hashes), { mode: 0o600, flag: 'wx' })

  if (persistTo === null) {
    process.stdout.write(
      [
        `Seed written for ${String(logins)} logins (password: SEED_PASSWORD).`,
        'Apply it to your local database (from product/):',
        `  npx wrangler d1 execute DB --local --file ${file}`,
        `Then delete ${file}.`,
        '',
      ].join('\n'),
    )
    return
  }
  const target = resolve(from, persistTo)
  const ran = spawnSync(
    'npx',
    [
      '--no-install',
      'wrangler',
      'd1',
      'execute',
      'DB',
      '--local',
      '--persist-to',
      target,
      '--file',
      file,
      '--yes',
    ],
    { cwd: PRODUCT, encoding: 'utf8', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } },
  )
  rmSync(dir, { recursive: true, force: true })
  if (ran.status !== 0) throw new Error('wrangler d1 execute --local failed')
  process.stdout.write(
    `Seeded ${String(logins)} logins into the local database at ${target} (password: SEED_PASSWORD).\n`,
  )
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((err) => {
    const line =
      err instanceof Refused
        ? err.message
        : `failed: ${err instanceof Error ? err.message : 'unknown'}`
    process.stderr.write(`seed:worker: ${line.split('\n')[0] ?? line}\n`)
    process.exitCode = 1
  })
}
