// cr-11: helpers for the specs of the new names, phones, email and "Request a call" rules. The
// forms are sent as a browser without script sends them, to the portal's seeded Worker
// (cr8-support.ts), and what was stored is read from its database.
import { expect, type APIResponse, type Page } from '@playwright/test'
import { Actor, freeSlot, handBackWebPlaces, q, sql, tokenIn } from './cr8-support.js'
import { must } from './cr2-support.js'

export type AllLang = 'fa' | 'en' | 'ar' | 'tg'
export const ALL_LANGS: AllLang[] = ['fa', 'en', 'ar', 'tg']
export const pre = (lang: AllLang) => (lang === 'fa' ? '' : `/${lang}`)

/** A mobile of the fixtures' own range (the repository's scan allows no other literal). */
export const fixtureMobile = () =>
  `0912000${String(Math.floor(Math.random() * 10_000)).padStart(4, '0')}`

export const decoded = (html: string) =>
  html
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')

export const textOf = (html: string) =>
  decoded(
    html
      .replace(/<(script|style|svg)[\s\S]*?<\/\1>/g, ' ')
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<\/?(bdi|b|span|a|strong|em|time)\b[^>]*>/g, '')
      .replace(/<[^>]+>/g, '\n'),
  )

/** The words of the refusal beside the field with this id. */
export function refusal(html: string, id: string): string {
  const found = new RegExp(`<p class="error" id="${id}-e">([\\s\\S]*?)</p>`).exec(html)?.[1]
  return textOf(must(found, `a refusal beside ${id}`))
    .replace(/\s+/g, ' ')
    .trim()
}

/** What the field with this id holds in the page that came back. */
export function valueIn(html: string, id: string): string {
  const tag = must(new RegExp(`<input[^>]*\\bid="${id}"[^>]*>`).exec(html)?.[0], `the field ${id}`)
  return decoded(/\bvalue="([^"]*)"/.exec(tag)?.[1] ?? '')
}

export type Fields = Record<string, string>

export interface Sent {
  status: number
  html: string
  location: string
}

async function answered(answer: APIResponse): Promise<Sent> {
  return {
    status: answer.status(),
    html: await answer.text(),
    location: answer.headers().location ?? '',
  }
}

/** A public booking with these fields over a plain one; a taken time is chosen again. */
export async function sendBooking(fields: Fields, lang: AllLang = 'fa'): Promise<Sent> {
  const guest = await Actor.make()
  const path = `${pre(lang)}/booking/`
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const page = await (await guest.get(path)).text()
    const answer = await answered(
      await guest.send(path, {
        form_token: tokenIn(page),
        slot: freeSlot(page),
        first: 'Sample',
        last: 'Tester',
        tel: fixtureMobile(),
        child: 'no',
        reason: 'orbit',
        consent: 'on',
        ...fields,
      }),
    )
    // Another test took the time, or the fixture number already has its two visits.
    if (answer.status === 409) continue
    if (answer.status === 303) handBackWebPlaces()
    await guest.close()
    return answer
  }
  throw new Error('no free time after 12 tries')
}

/** The portal server takes 40 call requests a day, and its day never ends, because the clock is
 *  fixed. A test that sends one gives the place back: its own request is dated two days before.
 *  Takes the confirmation's address or path. */
export function handBackRequestPlace(address: string): void {
  const key = must(/\/request\/done\/([^/]+)\/$/.exec(address)?.[1], address)
  sql(`UPDATE request SET created_at = created_at - 172800 WHERE view_key = ${q(key)}`)
}

async function send(path: string, page: string, fields: Fields): Promise<Sent> {
  const guest = await Actor.make()
  const html = await (await guest.get(page)).text()
  const answer = await answered(
    await guest.send(path, { form_token: tokenIn(html), consent: 'on', ...fields }),
  )
  await guest.close()
  // The abroad form's confirmation is a request's too.
  if (answer.status === 303) handBackRequestPlace(answer.location)
  return answer
}

export const sendRequest = (fields: Fields, lang: 'fa' | 'en' = 'fa') =>
  send(`${pre(lang)}/request/`, `${pre(lang)}/request/`, {
    first: 'Sample',
    last: 'Tester',
    tel: fixtureMobile(),
    whom: 'doctor',
    reason: 'orbit',
    ...fields,
  })

export const sendAbroad = (fields: Fields, lang: AllLang = 'en') =>
  send(`${pre(lang)}/abroad/request/`, `${pre(lang)}/abroad/`, {
    first: 'Sample',
    last: 'Tester',
    country: 'DE',
    reason: 'orbit',
    via: 'call',
    tel_country: 'OM',
    tel_cc: '968',
    tel_was: 'IR',
    tel: '9000 0031',
    ...fields,
  })

const reference = (location: string) => must(/\/done\/([^/]+)\/$/.exec(location)?.[1], location)

/** The stored row of the booking or request whose confirmation this is. */
export function stored(table: 'booking' | 'request', sent: Sent) {
  expect(sent.status, `the ${table} is accepted`).toBe(303)
  return must(
    sql(`SELECT * FROM ${table} WHERE view_key = ${q(reference(sent.location))}`)[0],
    `the stored ${table}`,
  )
}

/** (cr-11-T119; R20e) The booking and request forms keep every optional field behind one line,
 *  closed at first: presses it unless it is open already. */
export async function openOptional(page: Page) {
  const line = page
    .getByRole('main')
    .locator('details > summary')
    .filter({ hasText: /^(Optional:|موارد اختیاری:)/ })
  const open = await line.evaluate((el) => (el.parentElement as HTMLDetailsElement).open)
  if (!open) await line.click()
}
