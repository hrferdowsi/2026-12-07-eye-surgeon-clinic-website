// cr-11 SIT round 4: helpers of cr11-patient-booking.spec.ts and cr11-must-change.spec.ts. Both run
// on the seeded private server of cr11-switches-support.ts (its own database, the real clock), so a
// closed day or the optometrist's hours set here reach no other spec's diary. Every test makes its
// own records and takes its closures away again.
import { expect, type APIRequestContext, type Page } from '@playwright/test'
import { must } from './cr2-support.js'
import { csrfOf, SEEDED, signedIn, client, type Site } from './cr11-switches-support.js'
import { mobile, otpIn, uiSignIn, word } from './cr8-support.js'

export interface Person {
  id: number
  number: string
  first: string
  last: string
  tel: string
}

export interface Patient extends Person {
  password: string
}

/** A POST with the session's csrf value, not following the redirect. */
export async function post(
  http: APIRequestContext,
  path: string,
  form: Record<string, string> = {},
) {
  return http.post(path, { form: { csrf: await csrfOf(http), ...form }, maxRedirects: 0 })
}

export const desk = (site: Site) => signedIn(site, SEEDED.assistant)

async function record(
  site: Site,
  office: APIRequestContext,
  extra: Record<string, string>,
): Promise<{ person: Person; html: string }> {
  const first = 'Sample'
  const last = word()
  const tel = mobile()
  const answer = await post(office, '/staff/patients/new/', {
    first,
    last,
    tel,
    consent: 'on',
    anyway: 'yes',
    ...extra,
  })
  expect(answer.status(), 'the new record').toBe(extra.login === 'new' ? 200 : 303)
  const html = extra.login === 'new' ? await answer.text() : ''
  const row = must(
    site.sql(
      `SELECT p.id AS id, n.number AS number FROM patient p JOIN issued_number n ON n.patient_id = p.id WHERE p.last_name = '${last}'`,
    )[0],
    'the new record in the database',
  )
  return { person: { id: Number(row.id), number: String(row.number), first, last, tel }, html }
}

/** A patient made at the desk, with a login that already has its own password. */
export async function newPatient(site: Site, office: APIRequestContext): Promise<Patient> {
  const { person, html } = await record(site, office, { login: 'new' })
  const otp = otpIn(html)
  const own = await client(site)
  const signIn = await own.post('/sign-in/', {
    form: { user: person.number, pass: otp.password },
    maxRedirects: 0,
  })
  expect(signIn.status(), 'the first sign-in').toBe(303)
  const password = `pw-${word()}-${word()}`
  const saved = await post(own, '/password/', { new: password, again: password, agree: 'on' })
  expect(saved.status(), 'the own password').toBe(303)
  await own.dispose()
  return { ...person, password }
}

/** A child's record on the patient's login. */
export async function newChild(
  site: Site,
  office: APIRequestContext,
  parent: Patient,
): Promise<Person> {
  const { person } = await record(site, office, {})
  const linked = await post(office, `/staff/patients/${String(person.id)}/links/`, {
    op: 'add',
    login: parent.number,
    rel: 'child',
  })
  expect(linked.status(), 'the child is linked').toBe(303)
  return person
}

export async function signInPage(page: Page, who: Patient, lang: 'fa' | 'en') {
  await uiSignIn(page, who.number, who.password, lang === 'en' ? '/en' : '')
  await expect(page).toHaveURL(/\/portal\//)
}

export const upcoming = (site: Site, patient: number) =>
  site.sql(
    `SELECT b.id AS id, b.starts_at AS starts_at, b.ends_at AS ends_at, b.doctor_id AS doctor_id, b.reason AS reason, strftime('%Y-%m-%dT%H:%M', b.starts_at + 12600, 'unixepoch') AS slot FROM booking b WHERE b.patient_id = ${String(patient)} AND b.status = 'booked' ORDER BY b.starts_at`,
  )

/** The free times a page offers, as `YYYY-MM-DDTHH:MM`. */
export const freeSlots = (html: string): string[] =>
  [...html.matchAll(/<input[^>]*name="slot"[^>]*>/g)]
    .map((m) => m[0])
    .filter((tag) => !tag.includes('disabled') && tag.includes('type="radio"'))
    .map((tag) => /value="([^"]+)"/.exec(tag)?.[1] ?? '')
    .filter((v) => v !== '')

/** The Tehran date `days` from today. */
export const tehranDay = (days = 0): string =>
  new Date(Date.now() + (210 * 60 + days * 86_400) * 1000).toISOString().slice(0, 10)

export const weekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay()

/** The daily ceiling of online bookings (R26a) is one for the server: give the places back. */
export const handBack = (site: Site) =>
  site.sql(`UPDATE booking SET created_at = created_at - 172800 WHERE source = 'web'`)
