// cr-11 SIT round 4: "time must change" (cr-11-T131; R33b, BA-146, MK-93, BA-106 for its count) on
// "Check a booking", the confirmation opened again, the printed slip, the patient's home and visits
// and the homes of the admin and the assistants; and bug cr-11-sit2-functional-03: a closed day
// names the doctor or the office, and no reason. On a private seeded server with the real clock
// (cr11-patient-support.ts): the closures and counts here are no other spec's. Every test reopens
// what it closed and takes its visits away.
import type { APIRequestContext, Browser, Page } from '@playwright/test'
import { must } from './cr2-support.js'
import {
  desk,
  freeSlots,
  handBack,
  newPatient,
  post,
  signInPage,
  tehranDay,
  weekday,
} from './cr11-patient-support.js'
import { client, expect, SEEDED, signedIn, test, type Site } from './cr11-switches-support.js'
import { clientAddress, faDigits, mobile, sideways, tokenIn, word } from './cr8-support.js'

type Lang = 'fa' | 'en' | 'ar' | 'tg'
const LANGS: readonly Lang[] = ['fa', 'en', 'ar', 'tg']
const pre = (lang: Lang) => (lang === 'fa' ? '' : `/${lang}`)
const PHONE = { width: 360, height: 740 }

/** The office's own note on a closure: no patient ever reads it. */
const NOTE = 'Qzxreasonnote'

/** content/messages.md, "Public pages, on a closed day" and the row of the visit. */
const MUST: Record<Lang, string> = {
  fa: 'زمان این نوبت باید تغییر کند. لطفاً با مطب تماس بگیرید:',
  en: 'The time of this visit has to change. Please call the office:',
  ar: 'يجب تغيير وقت هذا الموعد. يُرجى الاتصال بالعيادة:',
  tg: 'Вақти ин қабул бояд тағйир ёбад. Лутфан ба кабинет занг занед:',
}
const OFFICE_CLOSED: Record<Lang, string> = {
  fa: 'مطب در این روز بسته است.',
  en: 'The office is closed on this day.',
  ar: 'العيادة مغلقة في هذا اليوم.',
  tg: 'Дар ин рӯз кабинет баста аст.',
}
const DOCTOR_CLOSED: Record<Lang, RegExp> = {
  fa: /دکتر (احمدعلی )?فردوسی در این روز نوبت ندارد\./,
  en: /Dr (Ahmadali )?Ferdousi has no visits on this day\./,
  ar: /لا مواعيد مع الدكتور (أحمد علي )?فردوسي في هذا اليوم\./,
  tg: /Духтур (Аҳмадалӣ )?Фирдавсӣ дар ин рӯз қабул надорад\./,
}
const moveLine = {
  fa: (n: number) => `${faDigits(String(n))} نوبت باید تغییر کند`,
  en: (n: number) => `${String(n)} ${n === 1 ? 'visit' : 'visits'} must change`,
}

test.beforeEach(() => {
  test.setTimeout(300_000)
})

/** A day Dr Ferdousi works (Saturday, Monday, Wednesday), `after` days ahead or later. */
function workDay(after: number): string {
  for (let d = after; d < after + 7; d += 1) {
    if ([6, 1, 3].includes(weekday(tehranDay(d)))) return tehranDay(d)
  }
  throw new Error('no working day in seven days')
}

/** Closes a day; `doctor` empty is the whole office. Gives the closure's id. */
async function close(
  site: Site,
  office: APIRequestContext,
  date: string,
  doctor: '' | '1',
  stand?: 'yes' | 'no',
): Promise<number> {
  // (contract 1.27.8) The answer counts only with the visits the form showed.
  const shown = site
    .sql(
      `SELECT id FROM booking WHERE status = 'booked' AND date(starts_at + 12600, 'unixepoch') = '${date}'`,
    )
    .map((r) => String(r.id))
    .join(',')
  const answer = await post(office, '/staff/closures/', {
    visits_shown: shown,
    note: NOTE,
    date,
    to_date: date,
    span: 'day',
    doctor,
    ...(stand === undefined ? {} : { stand }),
  })
  expect(answer.status(), `closing ${date}`).toBe(303)
  return Number(must(site.sql('SELECT MAX(id) AS id FROM closure')[0], 'the closure').id)
}

async function reopen(office: APIRequestContext, id: number) {
  const answer = await post(office, `/staff/closures/${String(id)}/reopen/`)
  expect(answer.status(), 'reopening').toBe(303)
}

interface Visit {
  lang: Lang
  url: string
  reference: string
  tel: string
  name: string
}

/** A visit booked on the public page of a language, at a free time of that day. */
async function bookPublic(site: Site, lang: Lang, date: string): Promise<Visit> {
  const http = await client(site)
  const path = `${pre(lang)}/booking/`
  const tel = mobile()
  const name = `Must ${word()}`
  const page = await (await http.get(path)).text()
  const slot = must(
    freeSlots(page).find((v) => v.startsWith(date)),
    `a free time on ${date}`,
  )
  const answer = await http.post(path, {
    maxRedirects: 0,
    form: {
      form_token: tokenIn(page),
      slot,
      first: 'Must',
      last: name.slice(5),
      tel,
      child: 'no',
      reason: 'orbit',
      consent: 'on',
    },
  })
  expect(answer.status(), `the booking in ${lang}`).toBe(303)
  await http.dispose()
  const url = must(answer.headers().location, 'the confirmation address')
  const key = must(/\/done\/([^/]+)\/$/.exec(url)?.[1], url)
  const row = must(
    site.sql(`SELECT reference FROM booking WHERE view_key = '${key}'`)[0],
    'the booking',
  )
  handBack(site)
  return { lang, url, reference: String(row.reference), tel, name }
}

async function visitorPage(browser: Browser, site: Site): Promise<Page> {
  const context = await browser.newContext({
    baseURL: site.base,
    viewport: PHONE,
    locale: 'fa',
    extraHTTPHeaders: { 'X-Forwarded-For': clientAddress() },
  })
  return context.newPage()
}

async function lookUp(page: Page, visit: Visit) {
  await page.goto(`${pre(visit.lang)}/check/`)
  const main = page.getByRole('main')
  await main.locator('input[name="ref"]').fill(visit.reference)
  await main.locator('input[name="tel"]').fill(visit.tel)
  await main.locator('form button[type="submit"]').click()
  await expect(main.locator('input[name="ref"][type="text"]')).toHaveCount(0)
}

/** The sentence, announced, with the number to call, and above the visit's details. */
async function expectWarning(page: Page, lang: Lang, where: string) {
  const main = page.getByRole('main')
  const warning = main.getByRole('status').filter({ hasText: MUST[lang] })
  await expect(warning, where).toBeVisible()
  await expect(warning.locator('a[href^="tel:"]'), where).toBeVisible()
  const before = await warning.evaluate((el) => {
    const details = document.querySelector('main dl, main .ticket')
    return details !== null && !!(el.compareDocumentPosition(details) & 4)
  })
  expect(before, `${where}: above the details`).toBe(true)
  expect(await sideways(page), where).toBe(0)
}

const expectNoWarning = async (page: Page, lang: Lang, where: string) => {
  await expect(page.getByRole('main').locator('dl').first(), where).toBeVisible()
  await expect(page.getByText(MUST[lang]), where).toHaveCount(0)
}

/** The paper of the confirmation says it too, with the number. */
async function expectOnPaper(page: Page, lang: Lang, where: string) {
  await page.emulateMedia({ media: 'print' })
  const line = page.locator('p').filter({ hasText: MUST[lang], visible: true })
  await expect(line, where).toHaveCount(1)
  // The office's number, in the digits of the page's language.
  const said = await line.innerText()
  const latin = said.replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) % 16))
  expect(latin.replace(/\D/g, ''), where).toContain('22845812')
  await page.emulateMedia({ media: null })
}

test('BA-146, MK-93: "check a booking", the confirmation opened again and the slip say in four languages that the time must change, only for visits that cannot take place, until the day is reopened', async ({
  browser,
  site,
}) => {
  const office = await desk(site)
  const date = workDay(8)
  const visits: Visit[] = []
  let closure = 0
  try {
    for (const lang of LANGS) visits.push(await bookPublic(site, lang, date))
    const page = await visitorPage(browser, site)

    // "These visits still take place": the day is closed, no line anywhere.
    closure = await close(site, office, date, '', 'yes')
    for (const v of visits) {
      await page.goto(v.url)
      await expectNoWarning(page, v.lang, `${v.lang} confirmation, still take place`)
    }
    await reopen(office, closure)

    closure = await close(site, office, date, '', 'no')
    for (const v of visits) {
      await page.goto(v.url)
      await expectWarning(page, v.lang, `${v.lang} confirmation`)
      await expectOnPaper(page, v.lang, `${v.lang} slip`)
      await lookUp(page, v)
      await expectWarning(page, v.lang, `${v.lang} check`)
    }

    await reopen(office, closure)
    closure = 0
    for (const v of visits) {
      await page.goto(v.url)
      await expectNoWarning(page, v.lang, `${v.lang} confirmation, reopened`)
      await lookUp(page, v)
      await expectNoWarning(page, v.lang, `${v.lang} check, reopened`)
    }
    await page.context().close()
  } finally {
    if (closure !== 0) await reopen(office, closure)
    site.sql(`DELETE FROM booking WHERE name LIKE 'Must %'`)
    await office.dispose()
  }
})

test("BA-146, MK-93: the patient's home and visits say it with the number, and no longer once the visit is cancelled (fa, en)", async ({
  page,
  site,
}) => {
  const office = await desk(site)
  const date = workDay(12)
  let closure = 0
  try {
    const p = await newPatient(site, office)
    await page.setViewportSize(PHONE)
    await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
    await signInPage(page, p, 'en')
    await page.goto('/en/portal/book/')
    await page.getByRole('radio', { name: 'Something else, or not sure' }).check()
    await page.locator('main form.form button[type="submit"]').click()
    const radio = page.locator(`main input[name="slot"][value^="${date}T"]`).first()
    while (!(await radio.locator('..').isVisible())) {
      await page.locator('main [data-pager="next"]:visible').click()
    }
    await radio.locator('..').click()
    await page.locator('main form[data-weeks] button[type="submit"]').click()
    await expect(page).toHaveURL(/\/portal\/book\/done\/$/)
    handBack(site)

    closure = await close(site, office, date, '1', 'no')
    for (const lang of ['fa', 'en'] as const) {
      for (const path of ['portal/', 'portal/visits/']) {
        await page.goto(`${pre(lang)}/${path}`)
        const warning = page.getByRole('main').getByRole('status').filter({ hasText: MUST[lang] })
        await expect(warning, `${lang} ${path}`).toBeVisible()
        await expect(warning.locator('a[href^="tel:"]')).toBeVisible()
        expect(await sideways(page)).toBe(0)
      }
    }

    await page.goto('/en/portal/visits/')
    await page.getByRole('button', { name: 'Cancel this visit' }).click()
    await page.getByRole('button', { name: 'Cancel the visit', exact: true }).click()
    await expect(page.getByRole('main')).toContainText('No visit is booked.')
    await expect(page.getByText(MUST.en)).toHaveCount(0)
    await page.goto('/en/portal/')
    await expect(page.getByRole('main')).toBeVisible()
    await expect(page.getByText(MUST.en)).toHaveCount(0)
  } finally {
    if (closure !== 0) await reopen(office, closure)
    await office.dispose()
  }
})

test('BA-146, BA-106, DS-113: the homes of the admin and the assistant count the visits and lead to the first day; a doctor has no line; cancelling and reopening take them away (fa, en)', async ({
  browser,
  site,
}) => {
  const office = await desk(site)
  const [first, second] = [workDay(5), workDay(17)]
  const closures: number[] = []
  try {
    await bookPublic(site, 'fa', first)
    const cancelled = await bookPublic(site, 'fa', second)

    const signedPage = async (user: string) => {
      const page = await visitorPage(browser, site)
      await page.goto('/sign-in/')
      await page.getByLabel('شمارهٔ پرونده یا ایمیل', { exact: true }).fill(user)
      await page.getByLabel('رمز', { exact: true }).fill(site.password)
      await page.getByRole('button', { name: 'ورود', exact: true }).click()
      await expect(page).toHaveURL(/\/staff\//)
      return page
    }
    const assistant = await signedPage(SEEDED.assistant)
    const admin = await signedPage(SEEDED.admin)
    const doctor = await signedPage(SEEDED.doctor)

    /** The number the home says: 0 when it has no line. */
    const counted = async (page: Page, lang: 'fa' | 'en') => {
      await page.goto(`${pre(lang)}/staff/`)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      const link = page
        .getByRole('main')
        .getByRole('link', { name: lang === 'fa' ? /نوبت باید تغییر کند/ : /must change/ })
      if ((await link.count()) === 0) return 0
      const text = await link.innerText()
      const digits = text.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
      return Number(must(/\d+/.exec(digits)?.[0], text))
    }
    // The seed holds marked visits of its own, far ahead.
    const before = await counted(assistant, 'en')

    closures.push(await close(site, office, first, '', 'no'))
    closures.push(await close(site, office, second, '', 'no'))
    for (const page of [assistant, admin]) {
      for (const lang of ['fa', 'en'] as const) {
        expect(await counted(page, lang), lang).toBe(before + 2)
        const link = page.getByRole('main').getByRole('link', { name: moveLine[lang](before + 2) })
        await expect(link).toHaveAttribute('href', new RegExp(`/staff/closures/${first}/office/`))
        expect(await sideways(page)).toBe(0)
      }
    }
    await counted(doctor, 'fa')
    await expect(doctor.getByRole('main').getByText(/نوبت باید تغییر کند/)).toHaveCount(0)

    // One visit cancelled by the office.
    const id = must(
      site.sql(`SELECT id FROM booking WHERE reference = '${cancelled.reference}'`)[0],
      'the visit',
    ).id
    const answer = await post(office, `/staff/bookings/${String(id)}/cancel/`, { free: 'open' })
    expect(answer.status(), 'cancelled by the office').toBe(303)
    expect(await counted(admin, 'en')).toBe(before + 1)

    await reopen(office, must(closures[0], 'the first closure'))
    closures.shift()
    expect(await counted(admin, 'en')).toBe(before)
    for (const page of [assistant, admin, doctor]) await page.context().close()
  } finally {
    for (const id of closures) await reopen(office, id)
    site.sql(`DELETE FROM booking WHERE name LIKE 'Must %'`)
    await office.dispose()
  }
})

for (const order of ['the office first', "the doctor's first"] as const) {
  test(`BA-146: a day closed for the office and for the doctor keeps the mark until both are reopened (${order})`, async ({
    browser,
    site,
  }) => {
    const office = await desk(site)
    const date = workDay(order === 'the office first' ? 22 : 26)
    // The closures still standing, by whose they are.
    const open = new Map<string, number>()
    try {
      const visit = await bookPublic(site, 'en', date)
      const page = await visitorPage(browser, site)
      open.set('doctor', await close(site, office, date, '1', 'no'))
      open.set('office', await close(site, office, date, '', 'no'))
      const [one, two] = order === 'the office first' ? ['office', 'doctor'] : ['doctor', 'office']
      const lift = async (whose: string) => {
        await reopen(office, must(open.get(whose), whose))
        open.delete(whose)
      }
      await page.goto(visit.url)
      await expectWarning(page, 'en', 'both closed')
      await lift(one)
      await page.goto(visit.url)
      await expectWarning(page, 'en', 'one of two reopened')
      await lift(two)
      await page.goto(visit.url)
      await expectNoWarning(page, 'en', 'both reopened')
      await page.context().close()
    } finally {
      for (const id of open.values()) await reopen(office, id)
      site.sql(`DELETE FROM booking WHERE name LIKE 'Must %'`)
      await office.dispose()
    }
  })
}

for (const who of ['the doctor', 'the office', 'both'] as const) {
  test(`cr-11-sit2-functional-03, MK-93: a day closed by ${who} is named as such on the public page in four languages and on the patient page, and no reason is given`, async ({
    browser,
    site,
  }) => {
    const office = await desk(site)
    const date = workDay(9)
    const closures: number[] = []
    try {
      if (who !== 'the office') closures.push(await close(site, office, date, '1'))
      if (who !== 'the doctor') closures.push(await close(site, office, date, ''))
      const page = await visitorPage(browser, site)
      // The day's panel: a fieldset named by its date, holding the sentence.
      const expectSentence = async (lang: Lang, where: string) => {
        const main = page.getByRole('main')
        const said = who === 'the doctor' ? DOCTOR_CLOSED[lang] : OFFICE_CLOSED[lang]
        await expect(main.locator('fieldset p').filter({ hasText: said }), where).toHaveCount(1)
        const other = who === 'the doctor' ? OFFICE_CLOSED[lang] : DOCTOR_CLOSED[lang]
        await expect(main.locator('fieldset p').filter({ hasText: other }), where).toHaveCount(0)
        expect(await page.content(), `${where}: no reason`).not.toContain(NOTE)
      }
      for (const lang of LANGS) {
        await page.goto(`${pre(lang)}/booking/`)
        await expectSentence(lang, `${lang} booking page`)
      }
      const p = await newPatient(site, office)
      for (const lang of ['fa', 'en'] as const) {
        await page.context().clearCookies()
        await signInPage(page, p, lang)
        await page.goto(`${pre(lang)}/portal/book/`)
        await page
          .getByRole('radio', {
            name: lang === 'en' ? 'Something else, or not sure' : 'مورد دیگر یا مطمئن نیستم',
          })
          .check()
        await page.locator('main form.form button[type="submit"]').click()
        await expectSentence(lang, `${lang} patient page`)
      }
      await page.context().close()
    } finally {
      for (const id of closures) await reopen(office, id)
      await office.dispose()
    }
  })
}

test('cr-11-sit2-functional-03: the staff picker of a phone booking shows the closed day as closed, with nothing to open', async ({
  site,
  browser,
}) => {
  const office = await desk(site)
  const date = workDay(9)
  let closure = 0
  try {
    closure = await close(site, office, date, '1')
    const boss = await signedIn(site, SEEDED.assistant)
    const page = await visitorPage(browser, site)
    await page.context().addCookies((await boss.storageState()).cookies)
    await page.goto(`/en/staff/bookings/new/month/${date}/1/`)
    const day = new Intl.DateTimeFormat('en-GB', {
      weekday: 'long',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(`${date}T12:00:00Z`))
    const [weekdayName = '', number = ''] = day.replace(',', '').split(' ')
    const cell = page
      .getByRole('main')
      .getByRole('listitem')
      .filter({ hasText: new RegExp(`${weekdayName}\\s*${number}(?!\\d)`) })
    await expect(cell).toContainText('Closed')
    await expect(cell.getByRole('link')).toHaveCount(0)
    await page.context().close()
    await boss.dispose()
  } finally {
    if (closure !== 0) await reopen(office, closure)
    await office.dispose()
  }
})
