// cr-11: helpers for the specs of the new names, phones, email and "Request a call" rules. The
// forms are sent as a browser without script sends them, to the portal's seeded Worker
// (cr8-support.ts), and what was stored is read from its database.
// (cr-11-T139) At the end of the file: a page printed to PDF and its words read back.
import { inflateSync } from 'node:zlib'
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
    handBackWebPlaces()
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

/** For the specs that share a private server (cr7-support.ts): every visit, request and closure
 *  made after this call is gone after the function it returns is called, so the next spec of the
 *  same Playwright worker finds the diary, and the day's ceiling of web bookings, as they were. The
 *  tests of one worker run one after another, so nobody else writes in between. */
export function diaryMark(clinic: { sql: (query: string) => Record<string, unknown>[] }) {
  const tables = ['request', 'booking', 'closure']
  const last = tables.map((t) => `(SELECT COALESCE(MAX(id), 0) FROM ${t}) AS ${t}`)
  const mark = must(clinic.sql(`SELECT ${last.join(', ')}`)[0], 'the newest rows')
  return () => {
    clinic.sql(tables.map((t) => `DELETE FROM ${t} WHERE id > ${String(mark[t])}`).join('; '))
  }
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

// ---------------------------------------------------------------- A page on paper (T139, T143)
//
// The words are read out of the PDF itself, by what Chromium (Skia) writes: plain objects, deflated
// streams, and for every font a ToUnicode map from the drawn glyph to its characters. No program or
// package beyond Node is needed, so it runs the same on a Mac and in CI.
// Right to left text is drawn from left to right, so its glyphs come back in reverse order. `has()`
// therefore looks for the words in both orders, without spaces, half-spaces, direction marks and
// combining marks. It answers "are these words on the paper", not "in this order on the page".

export interface Printed {
  pages: number
  /** Every page is A4 (595 by 842 points, a point either way). */
  a4: boolean
  has: (words: string) => boolean
}

const flat = (s: string) =>
  s.normalize('NFKC').replace(/[\s\p{M}\u0640\u200c-\u200f\u202a-\u202e\u2066-\u2069]/gu, '')

const literal = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const utf16 = (hex: string) =>
  String.fromCharCode(...(hex.match(/.{4}/g) ?? []).map((h) => parseInt(h, 16)))

/** A ToUnicode map: glyph code to characters. */
function unicodeMap(cmap: string): Map<number, string> {
  const map = new Map<number, string>()
  for (const [, block = ''] of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g))
    for (const [, from = '', to = ''] of block.matchAll(/<(\w+)>\s*<(\w*)>/g))
      map.set(parseInt(from, 16), utf16(to))
  for (const [, block = ''] of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    const line = /<(\w+)>\s*<(\w+)>\s*(?:<(\w+)>|\[([^\]]*)\])/g
    for (const [, lo = '', hi = '', first, list] of block.matchAll(line)) {
      const each = [...(list ?? '').matchAll(/<(\w*)>/g)].map((m) => utf16(m[1] ?? ''))
      for (let code = parseInt(lo, 16), i = 0; code <= parseInt(hi, 16); code += 1, i += 1) {
        const start = utf16(first ?? '')
        map.set(
          code,
          first === undefined
            ? (each[i] ?? '')
            : start.slice(0, -1) + String.fromCharCode(start.charCodeAt(start.length - 1) + i),
        )
      }
    }
  }
  return map
}

export function readPdf(pdf: Buffer): Printed {
  const text = pdf.toString('latin1')
  const objects = new Map<string, { dict: string; stream: string }>()
  for (const [, id = '', body = ''] of text.matchAll(/(\d+) 0 obj\b([\s\S]*?)endobj/g)) {
    const at = body.indexOf('stream')
    const dict = at < 0 ? body : body.slice(0, at)
    let stream = ''
    if (at >= 0 && !dict.includes('/Subtype /Image')) {
      const from = body.indexOf('\n', at) + 1
      const raw = Buffer.from(body.slice(from, body.lastIndexOf('endstream')), 'latin1')
      stream = (dict.includes('/FlateDecode') ? inflateSync(raw) : raw).toString('latin1')
    }
    objects.set(id, { dict, stream })
  }
  const object = (id: string) => must(objects.get(id), `the PDF object ${id}`)
  /** A dictionary entry, written in place or as a reference to an object. */
  const entry = (dict: string, key: string) => {
    const ref = new RegExp(`/${key} (\\d+) 0 R`).exec(dict)?.[1]
    if (ref !== undefined) return object(ref).dict
    return new RegExp(`/${key}\\s*<<([\\s\\S]*?)>>`).exec(dict)?.[1] ?? ''
  }
  /** A page's or a form's resources: in place in its own dictionary, or an object of their own. */
  const resourcesOf = (dict: string, inherited = dict) => {
    const ref = /\/Resources (\d+) 0 R/.exec(dict)?.[1]
    if (ref !== undefined) return object(ref).dict
    return dict.includes('/Resources') ? dict : inherited
  }
  const named = (dict: string) =>
    new Map([...dict.matchAll(/\/([\w.+-]+) (\d+) 0 R/g)].map((m) => [m[1] ?? '', m[2] ?? '']))

  const glyphs: string[] = []
  const draw = (content: string, resources: string) => {
    const fonts = named(entry(resources, 'Font'))
    const forms = named(entry(resources, 'XObject'))
    let map = new Map<number, string>()
    let width = 2
    const token = /\/([\w.+-]+) [-\d.]+ Tf|\/([\w.+-]+) Do|<([0-9A-Fa-f]*)>\s*(?=Tj|[^<\]]*[<\]])/g
    for (const [, font, form, hex] of content.matchAll(token)) {
      if (font !== undefined) {
        const { dict } = object(must(fonts.get(font), `the font ${font}`))
        width = dict.includes('/Type0') ? 2 : 1
        const cmap = /\/ToUnicode (\d+) 0 R/.exec(dict)?.[1]
        map = unicodeMap(cmap === undefined ? '' : object(cmap).stream)
      } else if (form !== undefined) {
        const id = forms.get(form)
        if (id === undefined) continue
        const inner = object(id)
        if (inner.dict.includes('/Subtype /Form'))
          draw(inner.stream, resourcesOf(inner.dict, resources))
      } else {
        const code = new RegExp(`.{${String(width * 2)}}`, 'g')
        for (const c of (hex ?? '').match(code) ?? []) glyphs.push(map.get(parseInt(c, 16)) ?? '')
      }
    }
  }

  const sheets = [...objects.values()].filter((o) => /\/Type \/Page\b/.test(o.dict))
  let a4 = sheets.length > 0
  for (const { dict } of sheets) {
    const box = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(dict)
    a4 &&= Math.abs(Number(box?.[1]) - 595) <= 1 && Math.abs(Number(box?.[2]) - 842) <= 1
    const contents = /\/Contents (\d+) 0 R/.exec(dict)?.[1]
    draw(object(must(contents, 'the content of a page')).stream, resourcesOf(dict))
  }
  const forward = flat(glyphs.join(''))
  const backward = flat([...glyphs].reverse().join(''))
  return {
    pages: sheets.length,
    a4,
    has: (words) => {
      // Skia can give a half-space's blank glyph the letter before it: that letter may repeat there.
      const parts = words.split('\u200c').map(flat)
      const w = parts.reduce((all, part, i) => {
        const before = parts[i - 1]?.at(-1)
        return all + (before === undefined ? '' : `(?:${literal(before)})?`) + literal(part)
      }, '')
      return w !== '' && (new RegExp(w, 'u').test(forward) || new RegExp(w, 'u').test(backward))
    },
  }
}

/** The page as the browser's own print makes it: the page's own paper size, no backgrounds. */
export const printed = async (page: Page) => readPdf(await page.pdf({ preferCSSPageSize: true }))
