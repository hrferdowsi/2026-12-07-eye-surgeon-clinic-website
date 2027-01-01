// cr-8: helpers for the portal specs. They run against the second, seeded Worker that
// playwright.config.ts starts (see there). Every test makes the logins, records and bookings it
// changes, with random names and numbers and its own client address, so the order does not matter
// and workers do not meet. The database is a scratch directory, gone with the run. The seeded
// staff logins are only signed in to, never changed.
import { execFileSync } from 'node:child_process'
import {
  expect,
  request as playwrightRequest,
  type APIRequestContext,
  type APIResponse,
  type Page,
} from '@playwright/test'
import { must } from './cr2-support.js'

export const BASE = `http://127.0.0.1:${process.env.E2E_CR8_PORT ?? ''}`
export const SEED_PASSWORD = process.env.E2E_CR8_SEED_PASSWORD ?? ''

export const SEEDED = {
  admin: 'admin@example.com',
  doctor: 'doctor1@example.com',
  assistant: 'assistant@example.com',
  mother: 'mother@example.com',
  /** A guardian who is not a patient: a sign-in number no record uses (R50). */
  guardianNumber: '2000013',
}

export const PHONE_VIEW = { width: 360, height: 640 }
export const DESKTOP_VIEW = { width: 1280, height: 800 }
export const VIEWS = [
  { name: 'phone 360', viewport: PHONE_VIEW },
  { name: 'desktop 1280', viewport: DESKTOP_VIEW },
]

export const faDigits = (s: string) =>
  s.replace(/\d/g, (d) => String.fromCharCode(0x06f0 + Number(d)))
export const latinDigits = (s: string) =>
  s.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))

const int = (below: number) => Math.floor(Math.random() * below)
export const clientAddress = () => `10.${String(int(256))}.${String(int(256))}.${String(int(256))}`
/** A made-up Iranian mobile. */
export const mobile = () => `0912${String(int(10_000_000)).padStart(7, '0')}`
/** A made-up word of letters, so two tests' names are never "similar". */
export const word = () =>
  Array.from({ length: 8 }, () => 'bcdfghklmnprstvz'.charAt(int(16))).join('')
/** A national code with a right check digit, or a wrong one. */
export function nationalCode(valid = true): string {
  const d = Array.from({ length: 9 }, () => int(10))
  const r = d.reduce((sum, n, i) => sum + n * (10 - i), 0) % 11
  const check = r < 2 ? r : 11 - r
  return d.join('') + String(valid ? check : (check + 1) % 10)
}

/** Runs one SQL statement on the portal server's local D1 and gives its rows. For what only time or
 *  the database can show: the clock-based limits, and rows no page of this build shows. It goes
 *  through the running server (Wrangler's local explorer), so it is queued behind the server's own
 *  statements. Opening the database from outside (`wrangler d1 execute`, or the file itself) now
 *  and then made the server answer another test's request with "database is locked". */
export function sql(query: string): Record<string, unknown>[] {
  const answer = JSON.parse(explorer(query)) as {
    result: { results: { columns: string[]; rows: unknown[][] } }[]
  }
  const { columns, rows } = must(answer.result.at(-1), 'a result of the statement').results
  return rows.map((row) => Object.fromEntries(columns.map((column, i) => [column, row[i]])))
}

/** Waits before each new try at a locked database: 6 tries, about 3 seconds in all. */
const LOCKED_WAITS_MS = [100, 200, 400, 800, 1600]

/** The local explorer's answer to one statement. The server can be writing at the same moment and
 *  the explorer then answers 500 "database is locked" (CI run 51627741033): the statement was not
 *  run, so it is sent again. Any other failure, and a lock that outlasts the tries, throws. */
function explorer(query: string): string {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return execFileSync(
        'curl',
        [
          ...['--silent', '--show-error', '--fail-with-body', '--max-time', '30'],
          ...['--header', 'content-type: application/json'],
          ...['--data-raw', JSON.stringify({ sql: query })],
          `${BASE}/cdn-cgi/explorer/api/d1/database/00000000-0000-0000-0000-000000000000/raw`,
        ],
        { encoding: 'utf8', stdio: 'pipe' },
      )
    } catch (error) {
      const { stdout, stderr } = error as { stdout?: string; stderr?: string }
      const locked =
        /error: 500\b/.test(stderr ?? '') && /database is locked|SQLITE_BUSY/.test(stdout ?? '')
      const wait = LOCKED_WAITS_MS[attempt]
      if (!locked || wait === undefined) throw error
      // sql() is synchronous, so the pause is too.
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, wait)
    }
  }
}

export const q = (v: string) => `'${v.replaceAll("'", "''")}'`

/** The id of the login with this sign-in number or email. */
export const loginIdOf = (signIn: string) =>
  Number(must(sql(`SELECT id FROM login WHERE sign_in = ${q(signIn)}`)[0], 'the login').id)

export const csrfIn = (html: string) =>
  must(/name="csrf" value="([^"]+)"/.exec(html)?.[1], 'a csrf value on the page')
export const tokenIn = (html: string) => /name="form_token" value="([^"]*)"/.exec(html)?.[1] ?? ''

export interface Otp {
  signIn: string
  password: string
}

/** The sign-in number (or email) and the one-time password a once-only page shows. */
export function otpIn(html: string): Otp {
  const text = (mark: string) =>
    latinDigits(
      must(new RegExp(`<dd[^>]*${mark}=""[^>]*>(.*?)</dd>`, 's').exec(html)?.[1], mark)
        .replace(/<[^>]+>/g, '')
        .trim(),
    )
  const signIn = text('data-otp-number')
  return {
    signIn: signIn.includes('@') ? signIn : signIn.replace(/\D/g, ''),
    password: text('data-otp').replace(/\s/g, ''),
  }
}

/** One client of the portal without a browser: its own cookies and address. */
export class Actor {
  private constructor(readonly http: APIRequestContext) {}

  static async make(address = clientAddress()): Promise<Actor> {
    const http = await playwrightRequest.newContext({
      baseURL: BASE,
      extraHTTPHeaders: { Origin: BASE, 'X-Forwarded-For': address },
    })
    return new Actor(http)
  }

  static async signedIn(user: string, password: string): Promise<Actor> {
    const actor = await Actor.make()
    const answer = await actor.signIn(user, password)
    expect(answer.status(), `sign-in of ${user}`).toBe(303)
    return actor
  }

  get(path: string): Promise<APIResponse> {
    return this.http.get(path, { maxRedirects: 0 })
  }

  send(path: string, form: Record<string, string>): Promise<APIResponse> {
    if (path.endsWith('/staff/find/')) handBackSearches()
    return this.http.post(path, { form, maxRedirects: 0 })
  }

  signIn(user: string, pass: string, path = '/sign-in/'): Promise<APIResponse> {
    return this.send(path, { user, pass })
  }

  /** The session's csrf value, from a page every signed-in login may open. */
  async csrf(): Promise<string> {
    return csrfIn(await (await this.get('/password/')).text())
  }

  async post(path: string, form: Record<string, string> = {}): Promise<APIResponse> {
    return this.send(path, { csrf: await this.csrf(), ...form })
  }

  close(): Promise<void> {
    return this.http.dispose()
  }
}

export const admin = () => Actor.signedIn(SEEDED.admin, SEED_PASSWORD)
export const assistant = () => Actor.signedIn(SEEDED.assistant, SEED_PASSWORD)
export const doctor = () => Actor.signedIn(SEEDED.doctor, SEED_PASSWORD)

export const newPassword = () => `pw-${word()}-${word()}`

export type StaffRole = 'admin' | 'doctor' | 'assistant'

/** A new staff login made by the seeded admin (R56), still on its one-time password. */
export async function newStaffOtp(role: StaffRole, extra: Record<string, string> = {}) {
  const boss = await admin()
  const email = `${word()}@example.com`
  const name = `Sample ${word()}`
  const answer = await boss.post('/staff/admin/users/new/', {
    role,
    name_fa: name,
    name_en: name,
    email,
    // The seed holds a calendar without an account, so a doctor's login answers R56's question.
    ...(role === 'doctor' ? { doctor: 'new' } : {}),
    ...extra,
  })
  expect(answer.status(), 'the new staff login page').toBe(200)
  const otp = otpIn(await answer.text())
  await boss.close()
  return { email, name, password: otp.password }
}

/** Sets the own password of a login that holds a one-time password, and gives its client. */
export async function firstSignIn(signIn: string, otp: string) {
  const actor = await Actor.signedIn(signIn, otp)
  const password = newPassword()
  // (cr-11, BA-110) A patient whose record holds no agreement ticks it here.
  const answer = await actor.post('/password/', { new: password, again: password, agree: 'on' })
  expect(answer.status(), 'the first password is saved').toBe(303)
  return { actor, password }
}

export async function newStaff(role: StaffRole, extra: Record<string, string> = {}) {
  const made = await newStaffOtp(role, extra)
  const own = await firstSignIn(made.email, made.password)
  return { email: made.email, name: made.name, password: own.password, actor: own.actor }
}

export interface Patient {
  id: number
  number: string
  first: string
  last: string
  tel: string
}

export function patientByLast(last: string) {
  return sql(
    `SELECT p.id AS id, n.number AS number, p.* FROM patient p JOIN issued_number n ON n.patient_id = p.id WHERE p.last_name = ${q(last)} ORDER BY p.id DESC`,
  )
}

/** A record made at the desk (R61 to R66); with `login: 'new'`, its login's one-time password. */
export async function newPatient(
  desk: Actor,
  fields: Record<string, string> = {},
): Promise<Patient & { otp: Otp | null }> {
  const first = fields.first ?? 'Sample'
  const last = fields.last ?? word()
  const tel = fields.tel ?? mobile()
  const answer = await desk.post('/staff/patients/new/', {
    first,
    last,
    tel,
    consent: 'on',
    anyway: 'yes',
    ...fields,
  })
  expect(answer.status(), 'the new record').toBe(fields.login === 'new' ? 200 : 303)
  const otp = fields.login === 'new' ? otpIn(await answer.text()) : null
  const made = must(patientByLast(last)[0], 'the new record in the database')
  return { id: Number(made.id), number: String(made.number), first, last, tel, otp }
}

/** A patient with a login that already has its own password. */
export async function patientWithLogin(desk: Actor) {
  const p = await newPatient(desk, { login: 'new' })
  const own = await firstSignIn(p.number, must(p.otp, 'a one-time password').password)
  return { ...p, password: own.password, actor: own.actor }
}

export interface Booking {
  id: number
  date: string
  time: string
  name: string
  tel: string
}

/** The Tehran date `offset` days from the real one: the seed puts its bookings by the database's
 *  own clock (yesterday, today, today + 30), not by the server's fixed one. */
const realDay = (offset: number) =>
  new Date(Date.now() + (210 * 60 + offset * 86_400) * 1000).toISOString().slice(0, 10)
/** With a day either side, for a run that passes midnight. */
const SEEDED_DAYS = new Set([-2, -1, 0, 1, 29, 30, 31].map(realDay))

/** Saturdays inside the staff's 45 days that guestBooking() and officeBooking() never book and the
 *  seed does not use: the tests of the doctors' hours book their times. */
export const KEPT_DAYS = [
  '2027-01-23',
  '2027-01-16',
  '2027-01-09',
  '2027-01-02',
  '2026-12-26',
  '2026-12-19',
]
  .filter((date) => !SEEDED_DAYS.has(date))
  .slice(0, 3)
export const [KEPT_DAY = '', KEPT_PHONE = '', KEPT_DESKTOP = ''] = KEPT_DAYS

/** The server's fixed "today" (FAKE_NOW). A booking on it is checked in as it is linked (R70), so
 *  the random times leave it out. */
export const SERVER_TODAY = '2026-12-12'

/** Whether a spec may take this time (`YYYY-MM-DD` or `YYYY-MM-DDTHH:MM`): not on a day kept for
 *  one spec (KEPT_DAYS), and not on the server's today. */
export const mayTake = (time: string) => ![SERVER_TODAY, ...KEPT_DAYS].includes(time.slice(0, 10))

/** One of these times that may be taken, at random. Every random choice of a time is made here. */
export function anyTime(times: string[]): string {
  const open = times.filter((time) => time !== '' && mayTake(time))
  return must(open[int(open.length)], 'a free time')
}

/** One of the public booking page's free times after today, at random. */
export function freeSlot(page: string): string {
  const free = [...page.matchAll(/<input[^>]*name="slot"[^>]*>/g)]
    .map((m) => m[0])
    .filter((tag) => !tag.includes('disabled'))
    .map((tag) => /value="([^"]+)"/.exec(tag)?.[1] ?? '')
  return anyTime(free)
}

/** R26a: the portal server's daily ceiling of web bookings (24) is one limit for every spec, and
 *  its day never ends, because the clock is fixed. So a test that books online gives the place back
 *  at once: the bookings stay, dated before the server's today. Office bookings never count.
 *  Each is moved there in one step, by whole pairs of days. The seed dates its web bookings from
 *  the machine's clock, which is past the server's: moved two days at a time they came to rest on
 *  "today" after some calls and took 22 of the 24 places. */
export function handBackWebPlaces(): void {
  const today = `unixepoch('2026-12-11 20:30:00')`
  sql(
    `UPDATE booking SET created_at = created_at - 172800 * (1 + (created_at - ${today}) / 172800) WHERE source = 'web' AND created_at >= ${today}`,
  )
}

/** A booking made without an account, at a free time of the public page (Dr Ferdousi's). */
export async function guestBooking(
  name = `Sample ${word()}`,
  tel = mobile(),
  extra: Record<string, string> = {},
): Promise<Booking> {
  const guest = await Actor.make()
  for (let attempt = 0; attempt < 12; attempt += 1) {
    handBackWebPlaces()
    const page = await (await guest.get('/booking/')).text()
    const slot = freeSlot(page)
    const answer = await guest.send('/booking/', {
      form_token: tokenIn(page),
      slot,
      name,
      tel,
      child: 'no',
      reason: 'orbit',
      consent: 'on',
      ...extra,
    })
    if (answer.status() === 409) continue
    expect(answer.status(), 'the public booking').toBe(303)
    handBackWebPlaces()
    await guest.close()
    const [row] = sql(`SELECT id FROM booking WHERE name = ${q(name)} ORDER BY id DESC LIMIT 1`)
    const [date = '', time = ''] = slot.split('T')
    return { id: Number(must(row, 'the booking').id), date, time, name, tel }
  }
  throw new Error('no free time after 12 tries')
}

/** Signs in on the page a person sees. */
export async function uiSignIn(page: Page, user: string, password: string, prefix = '') {
  await page.goto(`${prefix}/sign-in/`)
  const en = prefix === '/en'
  await page
    .getByLabel(en ? 'Patient number or email' : 'شمارهٔ پرونده یا ایمیل', { exact: true })
    .fill(user)
  await page.getByLabel(en ? 'Password' : 'رمز', { exact: true }).fill(password)
  await page.getByRole('button', { name: en ? 'Sign in' : 'ورود', exact: true }).click()
}

/** The person's own browser context settings: the portal server and its own client address. */
export const visitor = () => ({
  baseURL: BASE,
  extraHTTPHeaders: { 'X-Forwarded-For': clientAddress() },
})

/** How far the page reaches past its window, in pixels (0: no sideways scroll). */
export const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

/** Months no spec closes or books by date on this server. */
const OFFICE_MONTHS = ['2027-05-10', '2027-06-10', '2027-07-10', '2027-08-10', '2027-09-05']

/** A booking the office enters (R34) at a free time of Dr Ferdousi's. Unlike guestBooking() it
 *  does not count towards the site's daily ceiling of web bookings (R26a), so any number of tests
 *  may make one, and the server writes it, not the test. The time is months ahead (R33a: the office
 *  books up to 12): the public page's 45 days hold about 240 places, one diary for every spec of
 *  this server, and a run of the whole suite without shards filled it (38 tests found no free
 *  time). Those places are left to the specs that book online. */
export async function officeBooking(name = `Sample ${word()}`, tel = mobile()): Promise<Booking> {
  const desk = await assistant()
  const csrf = await desk.csrf()
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const month = must(OFFICE_MONTHS[int(OFFICE_MONTHS.length)], 'a month')
    const slot = freeSlot(await (await desk.get(`/staff/bookings/new/month/${month}/1/`)).text())
    const answer = await desk.send('/staff/bookings/', {
      csrf,
      slot,
      name,
      tel,
      child: 'no',
      reason: 'orbit',
    })
    if (answer.status() === 409) continue
    expect(answer.status(), 'the office booking').toBe(303)
    await desk.close()
    const [row] = sql(`SELECT id FROM booking WHERE name = ${q(name)} ORDER BY id DESC LIMIT 1`)
    const [date = '', time = ''] = slot.split('T')
    return { id: Number(must(row, 'the booking').id), date, time, name, tel }
  }
  throw new Error('no free time after 12 tries')
}

/** The booking moved to the server's "today", early in the morning, at a time made from its id so
 *  no two tests share it. A record made at check-in checks a booking in only on its own day (R70,
 *  contract 1.19.0; bug cr-8-functional-p1-01). */
export function onToday(b: Booking): Booking {
  const at = Date.parse(`${SERVER_TODAY}T05:00:00+03:30`) / 1000 + b.id
  sql(
    `UPDATE booking SET starts_at = ${String(at)}, ends_at = ${String(at + 1)} WHERE id = ${String(b.id)}`,
  )
  return { ...b, date: SERVER_TODAY, time: '05:00' }
}

/** Waits until every entrance animation has ended. An error box or a notice fades in from nothing
 *  (motion.css, "enter"), and axe that reads it midway reports a contrast the page does not have
 *  (standards section 8). Scroll-linked and endless animations are not waited for. */
export const settled = (page: Page) =>
  page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all(
      document
        .getAnimations()
        .filter(
          (a) =>
            a.timeline instanceof DocumentTimeline &&
            a.effect?.getComputedTiming().iterations !== Infinity,
        )
        .map((a) => a.finished.catch((): undefined => undefined)),
    )
  })

/** (cr-11, Q17) A login has 30 plain searches a minute and 300 an hour. The portal server's clock is
 *  fixed, so neither ever passes and every spec shares the seeded logins: the count is emptied
 *  before a search. No spec here tests the limit itself. */
export function handBackSearches(): void {
  sql("DELETE FROM attempt WHERE kind = 'search'")
}
