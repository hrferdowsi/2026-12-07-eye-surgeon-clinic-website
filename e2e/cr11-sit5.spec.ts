// cr-11 SIT round 5: what `sit` f10067c added and no spec held. "Time must change" on the staff's
// visit row, in both drawings, and on the portal's booking confirmation (R33b, BA-146, MK-93);
// "check the name" on a booking (BA-93, bug cr-11-sit2-functional-2-04); "continue without a
// record" (openapi StaffBookingForm.clear, bug cr-11-sit2-functional-2-01); and whose calendar, the
// select with "Show" of the phone booking (DS-163, BA-150).
// The first and last groups run on a private seeded server with the real clock
// (cr11-switches-support.ts), so a closed day reaches no other spec's diary; the other two on the
// portal's shared server.
import { test as plain, type APIRequestContext, type Browser, type Locator } from '@playwright/test'
import { must } from './cr2-support.js'
import { deskOnScreen, lookup, visitPath, choose, WORDS } from './cr11-lookup-support.js'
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
import { expect, SEEDED, signedIn, test, type Site } from './cr11-switches-support.js'
import {
  clientAddress,
  mobile,
  officeBooking,
  sideways,
  sql,
  uiSignIn,
  visitor,
  word,
  SEEDED as PORTAL,
  SEED_PASSWORD,
} from './cr8-support.js'

type Lang = 'fa' | 'en'
const pre = (lang: Lang) => (lang === 'fa' ? '' : '/en')
const PHONE = { width: 360, height: 740 }
const DESKTOP = { width: 1280, height: 800 }

const ROW_TAG = {
  fa: 'زمان باید تغییر کند: به بیمار تلفن بزنید',
  en: 'Time must change: phone the patient',
}
const PATIENT_LINE = {
  fa: 'زمان این نوبت باید تغییر کند. لطفاً با مطب تماس بگیرید:',
  en: 'The time of this visit has to change. Please call the office:',
}
const OTHER_REASON = { fa: 'مورد دیگر یا مطمئن نیستم', en: 'Something else, or not sure' }
const CHECK_NAME = { fa: 'نام را بررسی کنید', en: 'Check the name' }

/** A day Dr Ferdousi works (Saturday, Monday, Wednesday), `after` days ahead or later. */
function workDay(after: number): string {
  for (let d = after; d < after + 7; d += 1) {
    if ([6, 1, 3].includes(weekday(tehranDay(d)))) return tehranDay(d)
  }
  throw new Error('no working day in seven days')
}

/** Closes a day for Dr Ferdousi with "these visits cannot take place". Gives the closure's id. */
async function closeOver(site: Site, office: APIRequestContext, date: string): Promise<number> {
  const shown = site
    .sql(
      `SELECT id FROM booking WHERE status = 'booked' AND date(starts_at + 12600, 'unixepoch') = '${date}'`,
    )
    .map((r) => String(r.id))
    .join(',')
  const answer = await post(office, '/staff/closures/', {
    visits_shown: shown,
    note: '',
    date,
    to_date: date,
    span: 'day',
    doctor: '1',
    stand: 'no',
  })
  expect(answer.status(), `closing ${date}`).toBe(303)
  return Number(must(site.sql('SELECT MAX(id) AS id FROM closure')[0], 'the closure').id)
}

const reopen = async (office: APIRequestContext, id: number) => {
  const answer = await post(office, `/staff/closures/${String(id)}/reopen/`)
  expect(answer.status(), 'reopening').toBe(303)
}

/** On a phone a day's visit is a closed row, and its marks are inside it (DS-117). */
async function openRow(row: Locator) {
  const closed = row.locator('details:not([open]) > summary').filter({ visible: true })
  if ((await closed.count()) > 0) await closed.first().click()
}

/** The assistant's browser on the private server. */
async function deskPage(browser: Browser, site: Site, viewport: typeof PHONE, js = true) {
  const boss = await signedIn(site, SEEDED.assistant)
  const context = await browser.newContext({
    baseURL: site.base,
    viewport,
    javaScriptEnabled: js,
    extraHTTPHeaders: { 'X-Forwarded-For': clientAddress() },
  })
  await context.addCookies((await boss.storageState()).cookies)
  await boss.dispose()
  return context.newPage()
}

test.describe('on a server of its own', () => {
  test.beforeEach(() => {
    test.setTimeout(300_000)
  })

  for (const [view, viewport] of [
    ['phone', PHONE],
    ['desktop', DESKTOP],
  ] as const) {
    test(`BA-146, MK-93 (${view}): the visit row says the time must change and the patient must be phoned, in Persian and English, until the day is reopened or the visit cancelled`, async ({
      browser,
      site,
    }) => {
      const office = await desk(site)
      const date = workDay(view === 'phone' ? 16 : 23)
      const lasts = [word(), word()]
      let closure = 0
      try {
        for (const last of lasts) {
          const offered = await (await office.get(`/staff/bookings/new/month/${date}/1/`)).text()
          const slot = must(
            freeSlots(offered).find((v) => v.startsWith(date)),
            `a free time on ${date}`,
          )
          const answer = await post(office, '/staff/bookings/', {
            slot,
            doctor: '1',
            first: 'Row',
            last,
            tel: mobile(),
            child: 'no',
            reason: 'orbit',
          })
          expect(answer.status(), 'the phone booking').toBe(303)
        }
        closure = await closeOver(site, office, date)
        const page = await deskPage(browser, site, viewport)
        const main = page.getByRole('main')
        const row = (last: string) => main.getByRole('listitem').filter({ hasText: last })
        const tag = (last: string, lang: Lang) =>
          row(last).getByText(ROW_TAG[lang], { exact: true }).filter({ visible: true })
        for (const lang of ['fa', 'en'] as const) {
          await page.goto(`${pre(lang)}/staff/day/${date}/`)
          for (const last of lasts) {
            if (view === 'phone') await openRow(row(last))
            await expect(tag(last, lang), lang).toHaveCount(1)
          }
          expect(await sideways(page), lang).toBe(0)
        }

        const first = must(lasts[0], 'the first')
        const second = must(lasts[1], 'the second')
        const id = must(
          site.sql(`SELECT id FROM booking WHERE name LIKE '%${first}'`)[0],
          'the booking',
        ).id
        const cancelled = await post(office, `/staff/bookings/${String(id)}/cancel/`, {
          free: 'open',
        })
        expect(cancelled.status(), 'cancelling').toBe(303)
        await page.goto(`/en/staff/day/${date}/`)
        await expect(row(first).first()).toBeVisible()
        await expect(tag(first, 'en')).toHaveCount(0)
        if (view === 'phone') await openRow(row(second))
        await expect(tag(second, 'en')).toHaveCount(1)

        await reopen(office, closure)
        closure = 0
        await page.reload()
        await expect(row(second).first()).toBeVisible()
        await expect(main.getByText(ROW_TAG.en, { exact: true })).toHaveCount(0)
        await page.context().close()
      } finally {
        if (closure !== 0) await reopen(office, closure)
        for (const last of lasts) site.sql(`DELETE FROM booking WHERE name LIKE '%${last}'`)
        await office.dispose()
      }
    })
  }

  for (const [lang, viewport] of [
    ['fa', PHONE],
    ['en', DESKTOP],
  ] as const) {
    test(`BA-146, MK-93 (${lang}, ${String(viewport.width)}): the portal's booking confirmation, opened again, says the time has to change with the office's number, until the day is reopened`, async ({
      page,
      site,
    }) => {
      const office = await desk(site)
      const patient = await newPatient(site, office)
      let closure = 0
      try {
        await page.setViewportSize(viewport)
        await signInPage(page, patient, lang)
        await page.goto(`${pre(lang)}/portal/book/`)
        await page.getByRole('radio', { name: OTHER_REASON[lang] }).check()
        await page.locator('main form button[type="submit"]').click()
        const times = page.locator('main form[data-weeks]')
        const radio = times.locator('input[name="slot"]:enabled').first()
        const value = must(await radio.getAttribute('value'), 'a free time')
        const chosen = times.locator(`input[name="slot"][value="${value}"]`)
        for (let i = 0; i < 8 && !(await chosen.locator('..').isVisible()); i += 1) {
          await page.locator('main [data-pager="next"]:visible').click()
        }
        await chosen.locator('..').click()
        await expect(chosen).toBeChecked()
        await times.locator('button[type="submit"]').click()
        await expect(page).toHaveURL(/\/portal\/book\/done\/$/)
        const main = page.getByRole('main')
        const line = main.getByRole('status').filter({ hasText: PATIENT_LINE[lang] })
        await expect(main.getByRole('heading', { level: 1 })).toBeVisible()
        await expect(line).toHaveCount(0)

        const date = String(
          must(
            site.sql(
              `SELECT date(starts_at + 12600, 'unixepoch') AS d FROM booking WHERE patient_id = ${String(patient.id)}`,
            )[0],
            'the visit',
          ).d,
        )
        closure = await closeOver(site, office, date)
        await page.reload()
        await expect(line).toBeVisible()
        await expect(line.locator('a[href^="tel:"]')).toBeVisible()
        expect(await sideways(page)).toBe(0)

        await reopen(office, closure)
        closure = 0
        await page.reload()
        await expect(main.getByRole('heading', { level: 1 })).toBeVisible()
        await expect(line).toHaveCount(0)
      } finally {
        if (closure !== 0) await reopen(office, closure)
        site.sql(`DELETE FROM booking WHERE patient_id = ${String(patient.id)}`)
        handBack(site)
        await office.dispose()
      }
    })
  }

  for (const js of [true, false]) {
    test(`DS-163, BA-150: on the phone booking another calendar is chosen with "Show", what was typed is kept and the visit is booked with that doctor (script ${js ? 'on' : 'off'})`, async ({
      browser,
      site,
    }) => {
      const office = await desk(site)
      const last = word()
      const start = workDay(js ? 30 : 37)
      try {
        const page = await deskPage(browser, site, js ? PHONE : DESKTOP, js)
        const main = page.getByRole('main')
        await page.goto(`/en/staff/bookings/new/month/${start}/1/`)
        const calendar = main.getByLabel('Doctor', { exact: true })
        const show = main.getByRole('button', { name: 'Show', exact: true })
        const lastName = main.getByLabel("Patient's last name")
        const firstName = main.getByLabel("Patient's first name")
        await firstName.fill('Cal')
        await lastName.fill(last)
        const others = (
          await calendar
            .locator('option')
            .evaluateAll((all) => all.map((o) => (o as HTMLOptionElement).value))
        ).filter((v) => v !== '1')
        expect(others.length, 'other calendars in the seed').toBeGreaterThan(0)

        let free = ''
        for (const id of others) {
          await calendar.selectOption(id)
          await show.click()
          await expect(page).toHaveURL(/#/)
          await expect(calendar).toHaveValue(id)
          await expect(lastName).toHaveValue(last)
          await expect(firstName).toHaveValue('Cal')
          if ((await main.locator('input[name="slot"]:enabled').count()) > 0) free = id
          expect(await sideways(page), id).toBe(0)
        }
        expect(free, 'another calendar with free times').not.toBe('')
        await calendar.selectOption(free)
        await show.click()
        await expect(calendar).toHaveValue(free)

        const slot = must(
          await main.locator('input[name="slot"]:enabled').first().getAttribute('value'),
          'a time',
        )
        const time = page.locator(`input[name="slot"][value="${slot}"]`)
        // The day that holds it is closed until its line is opened.
        await page.locator('main details').filter({ has: time }).locator('summary').click()
        await page.locator('main label').filter({ has: time }).click()
        await main.locator('#n-tel').fill(mobile())
        await main.getByRole('group', { name: /child/i }).getByLabel('No').check()
        await main.locator('#n-reason').selectOption('orbit')
        await main.getByRole('button', { name: 'Save the booking' }).click()
        await expect(page).toHaveURL(new RegExp(`/en/staff/day/${slot.slice(0, 10)}/`))
        const made = must(
          site.sql(`SELECT doctor_id FROM booking WHERE name LIKE '%${last}'`)[0],
          'the booking',
        )
        expect(String(made.doctor_id)).toBe(free)
        await page.context().close()
      } finally {
        site.sql(`DELETE FROM booking WHERE name LIKE '%${last}'`)
        await office.dispose()
      }
    })
  }
})

for (const [lang, viewport] of [
  ['fa', PHONE],
  ['en', DESKTOP],
] as const) {
  plain(
    `BA-93 (${lang}, ${String(viewport.width)}): a booking whose name the migration split shows "check the name" on the day list, in a search and on its edit page until it is saved (bug cr-11-sit2-functional-2-04)`,
    async ({ browser }) => {
      const booking = await officeBooking()
      const last = must(booking.name.split(' ').at(-1), 'the last name')
      // As migration 0015 leaves a name it split: nobody can make one through a page.
      sql(`UPDATE booking SET name_check = 1 WHERE id = ${String(booking.id)}`)
      const context = await browser.newContext({ ...visitor(), viewport })
      try {
        const page = await context.newPage()
        await uiSignIn(page, PORTAL.assistant, SEED_PASSWORD, pre(lang))
        await expect(page).toHaveURL(new RegExp(`${pre(lang)}/staff/$`))
        const main = page.getByRole('main')
        const row = main.getByRole('listitem').filter({ hasText: last })
        const tag = (within: Locator) =>
          within.getByText(CHECK_NAME[lang], { exact: true }).filter({ visible: true })

        await page.goto(`${pre(lang)}/staff/day/${booking.date}/`)
        if (viewport.width < 600) await openRow(row)
        await expect(tag(row)).toHaveCount(1)

        await page.goto(`${pre(lang)}/staff/find/`)
        const search = main.getByRole('search')
        // A booking is searched by its reference; the name's search is the patient records'.
        const [found] = sql(`SELECT reference FROM booking WHERE id = ${String(booking.id)}`)
        await search
          .getByRole('combobox')
          .or(search.getByRole('textbox'))
          .fill(String(must(found, 'the booking').reference))
        await search
          .getByRole('button', { name: lang === 'fa' ? 'جست‌وجو' : 'Search', exact: true })
          .click()
        await expect(tag(row)).toHaveCount(1)

        const edit = `${pre(lang)}/staff/bookings/${String(booking.id)}/edit/`
        await page.goto(edit)
        await expect(tag(main)).toHaveCount(1)
        await main.getByRole('button', { name: lang === 'fa' ? /^ثبت/ : /^Save/ }).click()
        await expect(page).not.toHaveURL(/\/edit\/$/)
        expect(sql(`SELECT name_check FROM booking WHERE id = ${String(booking.id)}`)).toEqual([
          { name_check: 0 },
        ])
        await page.goto(`${pre(lang)}/staff/day/${booking.date}/`)
        await expect(row.first()).toBeVisible()
        await expect(tag(row)).toHaveCount(0)
      } finally {
        await context.close()
        sql(`DELETE FROM booking WHERE id = ${String(booking.id)}`)
      }
    },
  )
}

// Without the script the page offers no such control (the name fields stand under the look-up), so
// the rule is held where the choice is offered.
for (const lang of ['fa', 'en'] as const) {
  plain(
    `contract StaffBookingForm.clear (${lang}): "continue without a record" puts the typed name into the name fields and the focus on the first name (bug cr-11-sit2-functional-2-01)`,
    async ({ browser }) => {
      const context = await browser.newContext({ ...visitor() })
      try {
        const page = await context.newPage()
        await deskOnScreen(page, 'assistant', lang)
        await page.goto(visitPath(lang, '2027-10-06', '1600'))
        const main = page.getByRole('main')
        const [first, last] = lang === 'en' ? [`zz${word()}`, word()] : ['ققققق', 'غغغغغ']
        const firstName = main.getByLabel(lang === 'en' ? "Patient's first name" : 'نام بیمار', {
          exact: true,
        })
        const lastName = main.getByLabel(
          lang === 'en' ? "Patient's last name" : 'نام خانوادگی بیمار',
        )
        const { field, list } = lookup(page, lang, 'pick')
        await field.fill(`${first} ${last}`)
        await choose(page, field, list, WORDS[lang].carryOn)
        await expect(firstName).toHaveValue(first)
        await expect(lastName).toHaveValue(last)
        await expect(firstName).toBeFocused()
        await expect(firstName).toBeInViewport()
        await expect(field).toHaveValue('')
      } finally {
        await context.close()
      }
    },
  )
}
