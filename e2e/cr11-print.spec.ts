// cr-11-T139: the visit confirmation on paper (R22b, BA-141, BA-134 on the sheet), the map beside it
// on the screen (DS-165) and the autumn drawings (MK-83, DS-154, DS-155).
// The paper is read from the PDF the browser makes (cr11-support.ts, "A page on paper").
// Everything runs on the portal's seeded Worker. Each test makes its own booking, records and
// logins, and a booking made online gives back its place under the daily ceiling once its
// confirmation is open.
import { brotliCompressSync } from 'node:zlib'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { must } from './cr2-support.js'
import {
  Actor,
  BASE,
  SEEDED,
  SEED_PASSWORD,
  assistant,
  clientAddress,
  faDigits,
  freeSlot,
  handBackWebPlaces,
  newPatient,
  patientWithLogin,
  q,
  sql,
  tokenIn,
  uiSignIn,
  word,
} from './cr8-support.js'
import { fixtureMobile, pre, printed, type AllLang } from './cr11-support.js'
import { gotoInSiteFont } from './site-font.js'

test.use({ baseURL: BASE, locale: 'fa' })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

const NOTE = 'Zyxwvunote'
const EMAIL = 'sample.patient@example.com'

/** The words of the sheet (design: the print slip; R22b's list). */
const SHEET = {
  fa: {
    heading: 'برگهٔ نوبت',
    office: 'مطب دکتر احمدعلی فردوسی',
    labels: ['کد پیگیری', 'روز و ساعت', 'پزشک', 'نشانی مطب', 'تلفن مطب', 'روزها و ساعت‌های مطب'],
    patient: 'نام بیمار',
    cancel: 'برای دیدن یا لغو نوبت',
    check: 'drferdousi.com/check',
    address: 'نشانی مطب',
    phone: 'تلفن مطب',
  },
  en: {
    heading: 'Visit slip',
    office: 'Office of Dr Ahmadali Ferdousi',
    labels: ['Reference', 'Day and time', 'With', 'Office address', 'Office phone', 'Office hours'],
    patient: 'Patient',
    cancel: 'To see or cancel the visit',
    check: 'drferdousi.com/en/check',
    address: 'Office address',
    phone: 'Office phone',
  },
} as const
type Core = keyof typeof SHEET
const CORE: readonly Core[] = ['fa', 'en']

/** A public booking made by this browser's own cookies, then its confirmation opened in the page. */
async function book(page: Page, lang: AllLang, first = 'Sample', last = word()) {
  const path = `${pre(lang)}/booking/`
  const tel = fixtureMobile()
  const address = clientAddress()
  const headers = { Origin: BASE, 'X-Forwarded-For': address }
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const form = await (await page.request.get(path, { headers })).text()
    const answer = await page.request.post(path, {
      headers,
      maxRedirects: 0,
      form: {
        form_token: tokenIn(form),
        slot: freeSlot(form),
        first,
        last,
        tel,
        email: EMAIL,
        note: NOTE,
        child: 'no',
        reason: 'orbit',
        consent: 'on',
      },
    })
    if (answer.status() === 409) continue
    expect(answer.status(), 'the booking is accepted').toBe(303)
    const url = must(answer.headers().location, 'the confirmation address')
    const key = must(/\/done\/([^/]+)\/$/.exec(url)?.[1], url)
    const row = must(
      sql(`SELECT reference, starts_at FROM booking WHERE view_key = ${q(key)}`)[0],
      'the booking',
    )
    // The details show for one hour after booking (R22), and the other tests age every web booking
    // to give its place back (handBackWebPlaces): the booking is dated "now" again until the page
    // with them is loaded, and only then gives its place back.
    await expect(async () => {
      sql(
        `UPDATE booking SET created_at = unixepoch('2026-12-12 04:30:00') WHERE view_key = ${q(key)}`,
      )
      await page.goto(url)
      await expect(page.getByRole('main')).toContainText(last, { timeout: 2_000 })
    }).toPass({ timeout: 40_000 })
    sql(`UPDATE booking SET created_at = created_at - 172800 WHERE view_key = ${q(key)}`)
    return {
      url,
      tel,
      name: `${first} ${last}`,
      reference: String(row.reference),
      startsAt: new Date(Number(row.starts_at) * 1000),
    }
  }
  throw new Error('no free time after 12 tries')
}

/** The weekday, month, day and time the sheet has to say, worked out from the stored time. */
function when(at: Date, lang: Core) {
  const of = (locale: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { timeZone: 'Asia/Tehran', ...options }).format(at)
  const time = of('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  const jalali = (locale: string) => [
    of(locale, { month: 'long' }),
    of(locale, { day: 'numeric' }),
    of(locale, { year: 'numeric' }).replace(/\s*AP$/, ''),
  ]
  return lang === 'fa'
    ? [of('fa-IR', { weekday: 'long' }), ...jalali('fa-IR-u-ca-persian'), faDigits(time)]
    : [
        of('en-GB', { weekday: 'long' }),
        of('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }),
        time,
        ...jalali('en-GB-u-ca-persian'),
      ]
}

/** The words under a term of the confirmation as the screen shows it. */
const under = async (page: Page, term: string) =>
  (
    await page.locator(`dt:text-is("${term}") + dd`).filter({ visible: true }).first().innerText()
  ).split('\n')[0] ?? ''

const wordsOf = (s: string) => s.split(/[\s،,()]+/).filter((w) => w !== '')

/** The names of the page's controls that must stay off the paper. */
async function controls(page: Page) {
  const main = page.getByRole('main')
  const names = await main.getByRole('button').or(main.getByRole('link')).allInnerTexts()
  const heading = await page.getByRole('heading', { level: 1 }).innerText()
  return [heading, ...names.map((n) => n.split('\n')[0]?.trim() ?? '')].filter((n) => n.length > 5)
}

/** The sheet's own list (R22b, BA-141): what is on it and what never is. */
async function expectSheet(
  page: Page,
  lang: Core,
  visit: { reference: string; startsAt: Date; tel: string; name: string | null },
) {
  const words = SHEET[lang]
  const address = await under(page, words.address)
  const phone = await under(page, words.phone)
  const gone = await controls(page)
  const paper = await printed(page)
  expect(paper.pages, 'exactly one page').toBe(1)
  expect(paper.a4, 'on A4').toBe(true)
  const digits = lang === 'fa' ? faDigits : (s: string) => s
  for (const expected of [
    words.office,
    words.heading,
    ...words.labels,
    words.cancel,
    words.check,
    digits(visit.reference),
    ...when(visit.startsAt, lang),
    ...wordsOf(address),
    phone,
    ...(visit.name === null ? [] : [words.patient, ...visit.name.split(' ')]),
  ])
    expect(paper.has(expected), `on the paper: ${expected}`).toBe(true)
  const local = visit.tel.slice(-7)
  for (const banned of [local, faDigits(local), 'example.com', NOTE, ...gone]) {
    // The office's own words (its phone, its address) are on the sheet and on the page's links.
    if (phone.includes(banned) || address.includes(banned)) continue
    expect(paper.has(banned), `not on the paper: ${banned}`).toBe(false)
  }
  if (visit.name === null) {
    expect(paper.has(words.patient), 'no patient line').toBe(false)
  }
  return paper
}

/** As the printer sees the page: no header, footer, button or link, and black words on white. */
async function expectBlackOnWhite(page: Page) {
  await page.emulateMedia({ media: 'print' })
  await expect(page.getByRole('banner')).toBeHidden()
  await expect(page.getByRole('contentinfo')).toBeHidden()
  await expect(page.getByRole('button')).toHaveCount(0)
  await expect(page.getByRole('link')).toHaveCount(0)
  const found = await page.evaluate(() => {
    const light = (colour: string) => {
      const [r = 0, g = 0, b = 0, a = 1] = (colour.match(/[\d.]+/g) ?? []).map(Number)
      const c = (v: number) =>
        v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4
      return { l: 0.2126 * c(r) + 0.7152 * c(g) + 0.0722 * c(b), a }
    }
    const faint: string[] = []
    let texts = 0
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let n = walk.nextNode(); n !== null; n = walk.nextNode()) {
      const el = n.parentElement
      if (el === null || n.textContent?.trim() === '' || el.closest('script, style')) continue
      if (!el.checkVisibility()) continue
      texts += 1
      const style = getComputedStyle(el)
      const ink = light(el instanceof SVGElement ? style.fill : style.color)
      // Contrast with white paper; the sheet may not need any background colour.
      if (ink.a < 1 || 1.05 / (ink.l + 0.05) < 4.5) faint.push(n.textContent ?? '')
    }
    return { faint, texts }
  })
  expect(found.texts, 'there are words on the paper').toBeGreaterThan(10)
  expect(found.faint, 'words too pale for a greyscale sheet').toEqual([])
  await page.emulateMedia({ media: null })
}

/** window.print() is counted instead of opening the dialog. */
async function countPrints(page: Page) {
  await page.addInitScript(() => {
    Reflect.set(window, '__printed', 0)
    window.print = () => {
      Reflect.set(window, '__printed', Number(Reflect.get(window, '__printed')) + 1)
    }
  })
}
const prints = (page: Page) => page.evaluate(() => Number(Reflect.get(window, '__printed')))
const printButton = (page: Page, lang: Core) =>
  page.getByRole('button', { name: lang === 'fa' ? /چاپ/ : /^Print/ })

const elsewhere = async (browser: Browser) => {
  const context = await browser.newContext({
    baseURL: BASE,
    extraHTTPHeaders: { 'X-Forwarded-For': clientAddress() },
  })
  return { context, page: await context.newPage() }
}

for (const lang of CORE) {
  test(`BA-141, R22b (${lang}): the confirmation straight after booking prints on one A4 page with the patient's name; from another browser the same without it`, async ({
    page,
    browser,
  }) => {
    await countPrints(page)
    const visit = await book(page, lang)
    await printButton(page, lang).click()
    expect(await prints(page), 'the button prints').toBe(1)
    await expectSheet(page, lang, visit)
    await expectBlackOnWhite(page)

    const other = await elsewhere(browser)
    await other.page.goto(visit.url)
    const paper = await expectSheet(other.page, lang, { ...visit, name: null })
    for (const part of visit.name.split(' '))
      expect(paper.has(part), `no name from another browser: ${part}`).toBe(false)
    await other.context.close()
  })

  test(`BA-141 (${lang}): with JavaScript off there is no print button, and the browser's own print gives the same one page`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ baseURL: BASE, javaScriptEnabled: false })
    const page = await context.newPage()
    const visit = await book(page, lang)
    await expect(printButton(page, lang)).toHaveCount(0)
    await expectSheet(page, lang, visit)
    await context.close()
  })

  test(`BA-141 (${lang}): a first and a last name of forty letters each still make one page`, async ({
    page,
  }) => {
    const long = () => Array.from({ length: 5 }, word).join('')
    await book(page, lang, long(), long())
    const paper = await printed(page)
    expect(paper.pages).toBe(1)
  })

  test(`BA-134, MK-69 (${lang}): the map on the printed sheet is the office page's drawing, with both arrows and no other name`, async ({
    page,
  }) => {
    const map = () => page.getByRole('img', { name: /Shariati|شریعتی/ }).filter({ visible: true })
    await page.goto(`${pre(lang)}/office/`)
    const office = await map().evaluate((svg) => svg.innerHTML)
    await book(page, lang)
    await page.emulateMedia({ media: 'print' })
    await expect(map()).toHaveCount(1)
    expect(await map().evaluate((svg) => svg.innerHTML)).toBe(office)
    expect(office).toContain('rotate(30 ')
    const [zafar, mirdamad] =
      lang === 'fa' ? ['به سمت ظفر', 'به سمت میرداماد'] : ['To Zafar', 'To Mirdamad']
    const top = async (text: string) =>
      must(await map().getByText(text, { exact: true }).boundingBox(), text).y
    expect(await top(zafar), 'Zafar is at the top').toBeLessThan(await top(mirdamad))
    const paper = await printed(page)
    expect(paper.pages).toBe(1)
    for (const label of [zafar, mirdamad]) expect(paper.has(label), label).toBe(true)
    for (const banned of ['Shovari', 'Mina St', 'bus stop', 'شوری', 'ایستگاه'])
      expect(paper.has(banned), `not on the sheet: ${banned}`).toBe(false)
  })
}

// ---------------------------------------------------------------- The portal's confirmation

/** A patient signed in on the page, with `children` records linked to their login. */
async function signedInFamily(page: Page, lang: Core, children: number) {
  const desk = await assistant()
  const parent = await patientWithLogin(desk)
  const people = [parent]
  for (let i = 0; i < children; i += 1) {
    const child = await newPatient(desk)
    const linked = await desk.post(`/staff/patients/${String(child.id)}/links/`, {
      op: 'add',
      login: parent.number,
      rel: 'child',
    })
    expect(linked.status(), 'the child is linked').toBe(303)
    people.push({ ...child, password: parent.password, actor: parent.actor })
  }
  await Promise.all([desk.close(), parent.actor.close()])
  await uiSignIn(page, parent.number, parent.password, pre(lang))
  return { parent, people }
}

/** The portal's two booking steps for everyone in `people`, to the confirmation. */
async function portalBooking(page: Page, lang: Core, people: { last: string }[]) {
  await page.goto(`${pre(lang)}/portal/book/`)
  if (people.length > 1)
    for (const p of people) await page.getByRole('checkbox', { name: new RegExp(p.last) }).check()
  await page.locator('input[name="reason"][value="other"]').check()
  await page.locator('form.form button[type="submit"]').click()
  // Another test may take the nearest time first; the page then offers the next one.
  await expect(async () => {
    await page.locator('form.pnext button[type="submit"]').click()
    await expect(page).toHaveURL(/\/portal\/book\/done\/$/, { timeout: 5_000 })
  }).toPass({ timeout: 40_000 })
  handBackWebPlaces()
}

const visitOf = (patient: number) => {
  const row = must(
    sql(
      `SELECT reference, starts_at FROM booking WHERE patient_id = ${String(patient)} AND status = 'booked'`,
    )[0],
    'the visit',
  )
  return { reference: String(row.reference), startsAt: new Date(Number(row.starts_at) * 1000) }
}

for (const lang of CORE) {
  test(`BA-141, R22b (${lang}, portal): the confirmation prints on exactly one A4 page, with no blank page before it, and names the patient`, async ({
    page,
    browser,
  }) => {
    await countPrints(page)
    const { parent } = await signedInFamily(page, lang, 0)
    await portalBooking(page, lang, [parent])
    await printButton(page, lang).click()
    expect(await prints(page), 'the button prints').toBe(1)
    const visit = visitOf(parent.id)
    const words = SHEET[lang]
    const gone = await controls(page)
    const phone = await page.locator('main a[href^="tel:"]').first().innerText()
    const paper = await printed(page)
    expect(paper.pages, 'exactly one page').toBe(1)
    expect(paper.a4).toBe(true)
    const digits = lang === 'fa' ? faDigits : (s: string) => s
    for (const expected of [
      words.office,
      words.heading,
      ...words.labels,
      words.patient,
      words.cancel,
      words.check,
      parent.first,
      parent.last,
      digits(visit.reference),
      ...when(visit.startsAt, lang),
      phone,
    ])
      expect(paper.has(expected), `on the paper: ${expected}`).toBe(true)
    const local = parent.tel.slice(-7)
    for (const banned of [local, faDigits(local), ...gone]) {
      if (phone.includes(banned)) continue
      expect(paper.has(banned), `not on the paper: ${banned}`).toBe(false)
    }
    await expectBlackOnWhite(page)

    // Another browser, signed in as the same patient: the confirmation is shown once, so there is
    // no slip and no name to print there.
    const other = await elsewhere(browser)
    await uiSignIn(other.page, parent.number, parent.password, pre(lang))
    await other.page.goto(`${pre(lang)}/portal/book/done/`)
    await expect(other.page).toHaveURL(new RegExp(`${pre(lang)}/portal/visits/$`))
    expect((await printed(other.page)).has(words.heading), 'no slip elsewhere').toBe(false)
    await other.context.close()
  })

  test(`BA-141, R22b (${lang}, portal): two people booked together make two sheets, one page each`, async ({
    page,
  }) => {
    const { people } = await signedInFamily(page, lang, 1)
    await portalBooking(page, lang, people)
    const paper = await printed(page)
    expect(paper.pages).toBe(2)
    expect(paper.a4).toBe(true)
    for (const p of people) expect(paper.has(p.last), p.last).toBe(true)
  })
}

// ---------------------------------------------------------------- DS-165: the map on the screen

const DIRECTIONS = { fa: /مسیر|راه/, en: /directions/i, tg: /Роҳ|роҳ/ } as const

for (const lang of ['fa', 'en', 'tg'] as const) {
  test(`DS-165 (${lang}): no map at 320 and 360 px, only the directions link; beside the details from 768 px`, async ({
    page,
  }) => {
    await book(page, lang)
    const main = page.getByRole('main')
    const map = main.getByRole('img', { name: /Shariati|شریعتی|Шариат/ }).filter({ visible: true })
    const link = main
      .locator(`a[href="${pre(lang)}/office/"]`)
      .filter({ hasText: DIRECTIONS[lang] })
    for (const width of [320, 360, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      await expect(link).toBeVisible()
      expect(must(await link.boundingBox(), 'the link').height).toBeGreaterThanOrEqual(44)
      if (width < 768) {
        await expect(map, `no map at ${String(width)} px`).toHaveCount(0)
        continue
      }
      await expect(map, `the map at ${String(width)} px`).toHaveCount(1)
      const drawing = must(await map.boundingBox(), 'the map')
      const details = must(
        await main.locator('dl').filter({ visible: true }).first().boundingBox(),
        'the details',
      )
      const day = must(
        await main.locator('p:has(> b)').filter({ visible: true }).first().boundingBox(),
        'the day and time',
      )
      const beside =
        drawing.x >= details.x + details.width || drawing.x + drawing.width <= details.x
      expect(beside, `beside the details at ${String(width)} px`).toBe(true)
      expect(Math.abs(drawing.y - day.y), 'top-aligned with the details').toBeLessThanOrEqual(24)
      expect(must(await link.boundingBox(), 'the link').y).toBeGreaterThan(day.y)
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      ).toBe(0)
    }
  })
}

// ---------------------------------------------------------------- MK-83, DS-154, DS-155: drawings

interface Served {
  path: string
  drawings: { html: string; hidden: string | null; focusable: string | null; inside: string }[]
  adjacent: boolean
}

/** The drawings in the pages as they are served, read without running them. */
const served = (page: Page, paths: string[]): Promise<Served[]> =>
  page.evaluate(
    async (list) =>
      Promise.all(
        list.map(async (path) => {
          const html = await (await fetch(path)).text()
          const doc = new DOMParser().parseFromString(html, 'text/html')
          const all = [...doc.querySelectorAll('svg[data-decor]')]
          const sections = all.map((d) => d.closest('main > section'))
          return {
            path,
            drawings: all.map((d) => ({
              html: d.outerHTML,
              hidden: d.getAttribute('aria-hidden'),
              focusable: d.getAttribute('focusable'),
              inside:
                d.closest('form, table, header, footer, nav, input, textarea, select')?.tagName ??
                '',
            })),
            adjacent: sections.some(
              (s) => s !== null && sections.some((other) => other === s.nextElementSibling),
            ),
          }
        }),
      ),
    paths,
  )

const bytes = (s: string) => brotliCompressSync(Buffer.from(s)).length
const HOME = /^\/(fa\/|en\/|ar\/|tg\/)?$/
/** Pages on which MK-83 and DS-154 allow no drawing at all. */
const PLAIN = /\/(privacy|sign-in|request|check)\//

test('MK-83, DS-154, DS-155: every public page holds no more drawings than allowed, each hidden, without words or files, and small', async ({
  page,
}) => {
  await page.goto('/')
  const sitemap = await (await page.request.get('/sitemap.xml')).text()
  const paths = [...sitemap.matchAll(/<loc>https?:\/\/[^/<]+([^<]*)<\/loc>/g)].map(
    (m) => m[1] ?? '',
  )
  expect(paths.length, 'the sitemap lists the site').toBeGreaterThan(40)
  for (const lang of ['', '/en']) {
    paths.push(`${lang}/booking/`, `${lang}/request/`, `${lang}/check/`, `${lang}/sign-in/`)
  }
  const pages = await served(page, [...new Set(paths)])
  const faults: string[] = []
  for (const { path, drawings, adjacent } of pages) {
    const limit = PLAIN.test(path) ? 0 : HOME.test(path) ? 3 : 1
    if (drawings.length > limit) faults.push(`${path}: ${String(drawings.length)} drawings`)
    if (adjacent) faults.push(`${path}: drawings in two sections that follow each other`)
    for (const d of drawings) {
      if (d.hidden !== 'true' || d.focusable !== 'false') faults.push(`${path}: not hidden`)
      if (d.inside !== '') faults.push(`${path}: a drawing inside ${d.inside}`)
      if (/<(text|image|use|a|foreignObject)\b|url\(|href=|tabindex/i.test(d.html))
        faults.push(`${path}: a drawing with words, a control or a file`)
      // The drawings of DS-155 have the byte budget; the branch is older and has its own.
      if (d.html.includes('class="decor') && bytes(d.html) > 400)
        faults.push(`${path}: a drawing of ${String(bytes(d.html))} bytes`)
    }
    const decor = drawings.filter((d) => d.html.includes('class="decor'))
    if (decor.length > 0 && bytes(decor.map((d) => d.html).join('')) > 900)
      faults.push(`${path}: the drawings pass 900 bytes`)
  }
  expect(faults).toEqual([])
  expect(
    pages.filter((p) => p.drawings.length > 0).length,
    'the site has drawings',
  ).toBeGreaterThan(20)
})

/** What the browser shows of each drawing of the page. */
const shown = (page: Page) =>
  page.locator('svg[data-decor]').evaluateAll((all) =>
    all
      .filter((svg) => svg.checkVisibility() && svg.getBoundingClientRect().width > 0)
      .map((svg) => {
        const holder = svg.parentElement ?? svg
        const area = svg.closest('section, li, main') ?? document.body
        const boxes = [...svg.querySelectorAll('path')].map((p) => p.getBoundingClientRect())
        const over: string[] = []
        const walk = document.createTreeWalker(area, NodeFilter.SHOW_TEXT)
        for (let n = walk.nextNode(); n !== null; n = walk.nextNode()) {
          const el = n.parentElement
          if (n.textContent?.trim() === '' || el === null) continue
          if (!el.checkVisibility() || el.closest('script, style, .sr-only')) continue
          const range = document.createRange()
          range.selectNodeContents(n)
          for (const r of range.getClientRects())
            if (
              r.width > 1 &&
              boxes.some(
                (b) => b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top,
              )
            )
              over.push(n.textContent ?? '')
        }
        const s = svg.getBoundingClientRect()
        const h = holder.getBoundingClientRect()
        return {
          decor: svg.classList.contains('decor'),
          over,
          rtl: getComputedStyle(holder).direction === 'rtl',
          leftOfMiddle: s.left + s.width / 2 < h.left + h.width / 2,
          transform: getComputedStyle(svg).transform,
          moving: svg.getAnimations({ subtree: true }).length,
        }
      }),
  )

/** No words under a drawing; DS-155's drawings are still and come in mirrored from the end corner;
 *  none of them is on paper. Gives the number of DS-155 drawings shown at 1280 px. */
async function expectQuiet(page: Page, path: string) {
  let found = 0
  for (const width of [360, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    await gotoInSiteFont(page, path)
    const drawings = await shown(page)
    const at = `${path} at ${String(width)} px`
    for (const d of drawings) {
      expect(d.over, `words under a drawing, ${at}`).toEqual([])
      if (!d.decor) continue
      expect(d.moving, `a drawing moves, ${at}`).toBe(0)
      expect(d.leftOfMiddle, `the corner, ${at}`).toBe(d.rtl)
      expect(d.transform.startsWith('matrix(-1'), `mirrored, ${at}`).toBe(d.rtl)
    }
    const decor = page.locator('svg.decor').filter({ visible: true })
    if ((await decor.count()) > 0) {
      const before = await decor.first().evaluate((s) => getComputedStyle(s).transform)
      await decor.first().locator('..').hover({ force: true })
      expect(await decor.first().evaluate((s) => getComputedStyle(s).transform)).toBe(before)
    }
    if (width === 1280) found = drawings.filter((d) => d.decor).length
  }
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('svg[data-decor]').filter({ visible: true })).toHaveCount(0)
  await page.emulateMedia({ media: null })
  return found
}

for (const lang of ['fa', 'en', 'ar', 'tg'] as const) {
  // DS-154 puts the bough on the Persian home only; the other homes keep the branch alone.
  test(`MK-83, DS-154, DS-155 (${lang} home): at most three drawings, over no word, still, off the paper`, async ({
    page,
  }) => {
    expect(await expectQuiet(page, `${pre(lang)}/`), 'the bough').toBe(lang === 'fa' ? 1 : 0)
    expect((await shown(page)).length).toBeLessThanOrEqual(3)
  })
}

for (const lang of CORE) {
  test(`MK-83, DS-155 (${lang}): the drawings of the about, area, topic, article and booking pages cover no word and do not print`, async ({
    page,
  }) => {
    for (const path of [
      '/about/',
      '/eyelids/',
      '/eyelids/ptosis/',
      '/articles/office-visit/',
      '/questions/',
      '/other-cities/',
      '/booking/',
    ])
      await expectQuiet(page, `${pre(lang)}${path}`)
  })

  test(`MK-83, DS-154, DS-155 (${lang} confirmation): two leaves under the last link, and none on the sheet`, async ({
    page,
  }) => {
    const visit = await book(page, lang)
    expect(await expectQuiet(page, visit.url)).toBe(1)
  })

  test(`MK-83, DS-154, DS-155 (${lang} patient home): one sprig with a next visit; none on the portal's forms and messages`, async ({
    page,
  }) => {
    const { parent } = await signedInFamily(page, lang, 0)
    await portalBooking(page, lang, [parent])
    expect(await expectQuiet(page, `${pre(lang)}/portal/`)).toBe(1)
    for (const path of ['/portal/book/', '/portal/details/', '/portal/record/', '/password/']) {
      const answer = await page.goto(`${pre(lang)}${path}`)
      expect(answer?.status(), path).toBe(200)
      await expect(page.locator('svg[data-decor]'), `none on ${path}`).toHaveCount(0)
    }
  })

  test(`DS-154 (${lang}): no staff screen has a drawing`, async () => {
    const staff = [
      {
        user: SEEDED.assistant,
        paths: ['day', 'find', 'patients/new', 'messages', 'doctors', 'profile'],
      },
      { user: SEEDED.admin, paths: ['admin', 'messages'] },
    ]
    for (const { user, paths } of staff) {
      const actor = await Actor.signedIn(user, SEED_PASSWORD)
      for (const path of paths) {
        const answer = await actor.get(`${pre(lang)}/staff/${path}/`)
        expect(answer.status(), path).toBe(200)
        expect(await answer.text(), path).not.toMatch(/<svg[^>]*data-decor/)
      }
      await actor.close()
    }
  })
}
