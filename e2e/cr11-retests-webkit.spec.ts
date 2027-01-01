// cr-11-sit1-mobile-1 (DS-149, BA-134, MK-69): Safari's engine does not apply a `dy` to a second
// line of right-to-left text in a drawing, so the two lines of Ziba St on the office map printed on
// each other. The config runs this file in Chromium and in WebKit. The office page is the built
// page; the map on the confirmation is the same drawing inside a ticket.
//
// cr-11 T61, cycle 14, the same two engines: BA-164 (bug cr-11-sit6-functional-3-02), after booking
// and Back no time is chosen; BA-129 (bug cr-11-sit5-mobile-2-1), the look-up's suggestions on a
// short screen and with large text; BA-150 and BA-158 (bug cr-11-sit5-accessibility-3-1), the times
// of another day are reached by keyboard once a time is chosen, and full and closed days say so.
import { expect, test, type Locator, type Page } from '@playwright/test'
import { openVisit, visitRow } from './portal-page.js'
import { officeBooking, SEED_PASSWORD, SEEDED as PORTAL } from './cr8-support.js'
import { must } from './cr2-support.js'
import { deskOnScreen, faWord, prefix, type Lang } from './cr11-lookup-support.js'
import {
  desk as siteDesk,
  freeSlots,
  newPatient as sitePatient,
  post,
} from './cr11-patient-support.js'
import { pre, sendBooking, type AllLang } from './cr11-support.js'
import { SEEDED, test as siteTest } from './cr11-switches-support.js'
import {
  BASE,
  assistant,
  clientAddress,
  handBackWebPlaces,
  mobile,
  newPatient,
  patientWithLogin,
  q,
  sideways,
  sql,
  uiSignIn,
  word,
} from './cr8-support.js'
import { gotoInSiteFont, reloadInSiteFont } from './site-font.js'

test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

// The tests of the portal's server. The one of a server of its own stands after this block.
test.describe(() => {
  test.use({ baseURL: BASE })

  /** Every label of two lines has its second line under its first. */
  async function linesApart(page: Page) {
    const labels = page.locator('.map svg text').filter({ visible: true })
    await reloadInSiteFont(page)
    await expect(labels.first()).toBeVisible()
    const two = await labels.evaluateAll((all) =>
      all
        .map((text) => ({
          words: text.textContent,
          // A second line starts again at an `x` of its own; a `tspan` without one stays on its line.
          tops: [...text.querySelectorAll('tspan[x]')].map((t) => t.getBoundingClientRect().top),
        }))
        .filter((label) => label.tops.length > 1),
    )
    expect(two.length).toBeGreaterThan(0)
    for (const { words, tops } of two)
      expect((tops[1] ?? 0) - (tops[0] ?? 0), words).toBeGreaterThan(10)
  }

  for (const lang of ['fa', 'ar', 'en', 'tg'] as AllLang[]) {
    test(`DS-149, BA-134 (${lang}): on the office page every two-line name of the map stands on two lines (bug cr-11-sit1-mobile-1)`, async ({
      page,
    }) => {
      for (const width of [320, 1280]) {
        await page.setViewportSize({ width, height: 800 })
        await page.goto(`${pre(lang)}/office/`)
        await linesApart(page)
      }
    })
  }

  test('DS-149, BA-134: the map on the Persian confirmation has its two-line names on two lines (bug cr-11-sit1-mobile-1)', async ({
    page,
  }) => {
    const sent = await sendBooking({})
    expect(sent.status).toBe(303)
    await page.setViewportSize({ width: 1024, height: 800 })
    await page.goto(sent.location)
    await linesApart(page)
  })

  // ---------------------------------------------------------------- BA-164, Back after booking

  const faNumber = (n: string) => n.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)] ?? d)
  const chosenTimes = (page: Page) => page.locator('input[name="slot"]:checked')

  /** Opens the first day, where the page folds them, and presses its first time. */
  async function takeFirstTime(page: Page) {
    const day = page.locator('.daypick details').first()
    if ((await day.count()) > 0 && (await day.getAttribute('open')) === null)
      await day.locator('summary').click()
    // With the script one week is shown, and other tests may have taken all of it: page on.
    const free = page.locator('label.slot:visible')
    await expect(free.or(page.locator('[data-pager="next"]:visible')).first()).toBeVisible()
    while ((await free.count()) === 0) await page.locator('[data-pager="next"]:visible').click()
    await free.first().click()
    await expect(chosenTimes(page)).toHaveCount(1)
  }

  /** Back to a page that answered a form. Where the engine does not show it again by itself (it
   *  asks before sending the form once more), the person says yes: the page is loaded again. */
  async function back(page: Page, there: Locator) {
    await page.goBack().catch(() => null)
    await there
      .first()
      .waitFor({ timeout: 5_000 })
      .catch(() => page.reload())
    await expect(there.first()).toBeVisible()
  }

  const bookingsOf = (where: string) =>
    sql(`SELECT id FROM booking WHERE ${where} AND status = 'booked'`).length

  for (const javaScriptEnabled of [true, false]) {
    const script = javaScriptEnabled ? 'script' : 'no script'
    test.describe(script, () => {
      test.use({ javaScriptEnabled })
      test.afterEach(() => {
        handBackWebPlaces()
      })

      for (const lang of ['fa', 'en'] as const) {
        test(`BA-164, R25 (f) (${lang}, ${script}): on the public page, booked and then Back: no time is chosen and sending books nothing (bug cr-11-sit6-functional-3-02)`, async ({
          page,
        }) => {
          // The width of a phone, where the step's own button leads on to the details (DS-107).
          await page.setViewportSize({ width: 360, height: 640 })
          const last = word()
          const mine = `last_name = ${q(last)}`
          const form = page.locator('form:has(input[type="radio"][name="slot"])')
          const send = form.locator('button[type="submit"]:not([name])').last()
          // Another test may take the time first: the page is opened again then.
          await expect(async () => {
            handBackWebPlaces()
            await page.goto(`${pre(lang)}/booking/`)
            await takeFirstTime(page)
            if (javaScriptEnabled) await page.locator('[data-continue]').click()
            await form.locator('input[name="first"]').fill('Sample')
            await form.locator('input[name="last"]').fill(last)
            await form.locator('input[name="tel"]').fill(mobile())
            await form.locator('input[name="child"][value="no"]').check()
            await form.locator('input[name="reason"][value="orbit"]').check()
            await form.locator('input[name="consent"]').check()
            await send.click()
            await expect(page).toHaveURL(/\/booking\/done\//, { timeout: 10_000 })
          }).toPass({ timeout: 60_000 })
          expect(bookingsOf(mine)).toBe(1)

          await page.goBack()
          await expect(page).toHaveURL(new RegExp(`${pre(lang)}/booking/$`))
          await page.waitForLoadState('load')
          await expect(chosenTimes(page)).toHaveCount(0)
          if (javaScriptEnabled) {
            // DS-107: the step as it first opens, with no way on until a time is chosen.
            await expect(page.locator('#time')).toBeVisible()
            await expect(page.locator('[data-continue]')).toBeHidden()
            await expect(page.locator('#details')).toBeHidden()
          } else {
            await send.click()
            await expect(page.getByRole('alert').first()).toBeVisible()
            await expect(page).not.toHaveURL(/\/done\//)
          }
          await expect(chosenTimes(page)).toHaveCount(0)
          expect(bookingsOf(mine), 'still the one booking').toBe(1)
        })
      }

      test(`BA-164 (portal, one person, ${script}): booked, then Back: no time is chosen and sending books nothing (bug cr-11-sit6-functional-3-02)`, async ({
        page,
      }) => {
        const office = await assistant()
        const p = await patientWithLogin(office)
        await Promise.all([office.close(), p.actor.close()])
        const mine = `patient_id = ${String(p.id)}`
        await uiSignIn(page, p.number, p.password, '/en')
        await expect(page).toHaveURL(/\/en\/portal\/$/)
        const send = page.locator('main form[data-weeks] button[type="submit"]')
        await expect(async () => {
          await page.goto('/en/portal/book/')
          await page.getByRole('radio', { name: /^Something else/ }).check()
          await page.getByRole('button', { name: 'Continue: choose a time' }).click()
          await takeFirstTime(page)
          await send.click()
          await expect(page).toHaveURL(/\/portal\/book\/done\/$/, { timeout: 10_000 })
        }).toPass({ timeout: 60_000 })
        expect(bookingsOf(mine)).toBe(1)

        await back(page, send)
        await expect(chosenTimes(page)).toHaveCount(0)
        await send.click()
        await expect(page.getByRole('alert').first()).toBeVisible()
        await expect(page).not.toHaveURL(/\/done\//)
        expect(bookingsOf(mine), 'still the one booking').toBe(1)
      })

      test(`BA-164, DS-196 (portal, two people, ${script}): booked, then Back: both selects are empty and sending books nothing (bug cr-11-sit6-functional-3-02)`, async ({
        page,
      }) => {
        const office = await assistant()
        const parent = await patientWithLogin(office)
        const child = await newPatient(office)
        const linked = await office.post(`/staff/patients/${String(child.id)}/links/`, {
          op: 'add',
          login: parent.number,
          rel: 'child',
        })
        expect(linked.status()).toBe(303)
        await Promise.all([office.close(), parent.actor.close()])
        const mine = `patient_id IN (${String(parent.id)}, ${String(child.id)})`
        await uiSignIn(page, parent.number, parent.password, '/en')
        await expect(page).toHaveURL(/\/en\/portal\/$/)
        const selects = page.getByRole('combobox', { name: /^Time for/ })
        const send = page.getByRole('button', { name: 'Book the visits', exact: true })
        await expect(async () => {
          await page.goto('/en/portal/book/')
          for (const who of [parent, child])
            await page.getByRole('checkbox', { name: new RegExp(who.last) }).check()
          await page.getByRole('radio', { name: /^Something else/ }).check()
          await page.getByRole('button', { name: 'Continue: choose a time' }).click()
          const values = await selects
            .first()
            .locator('option:not([disabled])')
            .evaluateAll((all) =>
              all.map((o) => (o as HTMLOptionElement).value).filter((v) => v !== ''),
            )
          const from = Math.floor(Math.random() * (values.length - 2))
          await selects.first().selectOption(must(values[from], 'a time'))
          await selects.nth(1).selectOption(must(values[from + 1], 'another time'))
          await send.click()
          await expect(page).toHaveURL(/\/portal\/book\/done\/$/, { timeout: 10_000 })
        }).toPass({ timeout: 60_000 })
        expect(bookingsOf(mine)).toBe(2)

        await back(page, send)
        await expect(selects).toHaveCount(2)
        for (const i of [0, 1]) await expect(selects.nth(i)).toHaveValue('')
        await send.click()
        await expect(page.getByRole('alert').first()).toBeVisible()
        await expect(page).not.toHaveURL(/\/done\//)
        expect(bookingsOf(mine), 'still the two bookings').toBe(2)
      })
    })
  }

  // ---------------------------------------------------------------- BA-129, the look-up

  for (const lang of ['fa', 'en'] as Lang[]) {
    for (const size of [
      { name: '360 by 300, a phone’s keyboard open', width: 360, height: 300, text: '100%' },
      { name: '320 by 568 with text at 200%', width: 320, height: 568, text: '200%' },
    ]) {
      test(`BA-129, DS-138 (${lang}, ${size.name}): no suggestion lies over another or is cut, and a tap picks the one touched (bug cr-11-sit5-mobile-2-1)`, async ({
        browser,
      }) => {
        const context = await browser.newContext({
          baseURL: BASE,
          viewport: size,
          hasTouch: true,
          isMobile: true,
          extraHTTPHeaders: { 'X-Forwarded-For': clientAddress() },
        })
        const page = await context.newPage()
        const office = await assistant()
        const first = lang === 'fa' ? 'نمونه بسیاربلندنام' : 'Sample Verylongfirstname'
        const last = lang === 'fa' ? `${faWord()} ${faWord()}` : `${word()} Longsurname`
        const made = []
        for (let i = 0; i < 6; i += 1) made.push(await newPatient(office, { first, last }))
        await office.close()
        await deskOnScreen(page, 'assistant', lang)
        await gotoInSiteFont(page, `${prefix(lang)}/staff/messages/new/`)
        await page.evaluate((text) => {
          document.documentElement.style.fontSize = text
        }, size.text)
        const field = page.getByRole('main').locator('input[role="combobox"]')
        const options = page.getByRole('listbox').getByRole('option')
        await field.tap()
        await field.fill(last)
        await expect(options).toHaveCount(6)
        const boxes = () =>
          options.evaluateAll((all) =>
            all.map((el) => {
              const r = el.getBoundingClientRect()
              return { top: r.top, bottom: r.bottom, over: el.scrollHeight - el.clientHeight }
            }),
          )
        for (const [i, box] of (await boxes()).entries()) {
          expect(box.over, `suggestion ${String(i)} holds its text`).toBeLessThanOrEqual(1)
          expect(box.bottom - box.top).toBeGreaterThanOrEqual(44)
        }
        const all = await boxes()
        for (let i = 1; i < all.length; i += 1)
          expect(all[i]?.top ?? 0, `suggestion ${String(i)}`).toBeGreaterThanOrEqual(
            (all[i - 1]?.bottom ?? 0) - 1,
          )
        if (size.text === '100%') {
          await expect(options.nth(0)).toBeInViewport({ ratio: 0.95 })
          await expect(options.nth(1)).toBeInViewport({ ratio: 0.95 })
        }
        expect(await sideways(page)).toBe(0)
        const second = options.nth(1)
        const words = await second.innerText()
        const picked = must(
          made.find((m) => words.includes(lang === 'fa' ? faNumber(m.number) : m.number)),
          'the record of the second suggestion',
        )
        await second.scrollIntoViewIfNeeded()
        await second.tap()
        await expect(field).toBeHidden()
        await expect(page.getByRole('main')).toContainText(
          lang === 'fa' ? faNumber(picked.number) : picked.number,
        )
        for (const other of made.filter((m) => m !== picked))
          await expect(page.getByRole('main')).not.toContainText(
            lang === 'fa' ? faNumber(other.number) : other.number,
          )
        await context.close()
      })
    }
  }
})

// ---------------------------------------------------------------- BA-150, BA-158, by keyboard

/** Presses Tab (or Shift+Tab) until this control has the focus. Safari on macOS moves through
 *  radios and summaries with Option held. */
async function tabTo(page: Page, key: string, target: Locator) {
  for (let i = 0; i < 300; i += 1) {
    if (await target.evaluate((el) => el === document.activeElement)) return
    await page.keyboard.press(key)
  }
  throw new Error('Tab never reaches the control')
}

const dayName = (date: string) =>
  new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  })
    .format(new Date(`${date}T12:00:00Z`))
    .replace(',', '')

siteTest(
  'BA-150, BA-158, WCAG 2.1.1: by keyboard alone, once a time is chosen the times of an earlier and a later day are still reached; a full and a closed day say so and hold no time (move page and phone booking; bug cr-11-sit5-accessibility-3-1)',
  async ({ page, site, browserName }) => {
    siteTest.setTimeout(300_000)
    const option = browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+' : ''
    const forward = `${option}Tab`
    const backward = `${option}Shift+Tab`
    await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
    const office = await siteDesk(site)
    const free = freeSlots(await (await office.get('/booking/')).text())
    const days = [...new Set(free.map((v) => v.slice(0, 10)))]
    // Five days of one month: the page shows the month of the visit.
    const start = days.findIndex((d, i) => days[i + 4]?.slice(0, 7) === d.slice(0, 7))
    const [mine = '', early = '', closed = '', full = '', late = ''] = days.slice(start, start + 5)
    expect(late, 'five days in one month').not.toBe('')
    const patient = await sitePatient(site, office)
    const book = async (slot: string, name: string) => {
      const answer = await post(office, '/staff/bookings/', {
        slot,
        name,
        tel: mobile(),
        child: 'no',
        reason: 'orbit',
      })
      expect(answer.status(), slot).toBe(303)
    }
    const visitName = `Keys ${word()}`
    await book(
      must(
        free.find((v) => v.startsWith(mine)),
        'a time',
      ),
      visitName,
    )
    const visit = must(
      site.sql(`SELECT id FROM booking WHERE name = '${visitName}'`)[0],
      'the visit',
    )
    const shut = await post(office, '/staff/closures/', {
      date: closed,
      to_date: closed,
      span: 'day',
      doctor: '',
    })
    expect(shut.status(), 'the day is closed').toBe(303)
    for (const slot of free.filter((v) => v.startsWith(full))) await book(slot, `Full ${word()}`)
    try {
      expect(patient.number).not.toBe('')
      await page.goto('/en/sign-in/')
      await page.getByLabel('Patient number or email', { exact: true }).fill(SEEDED.assistant)
      await page.getByLabel('Password', { exact: true }).fill(site.password)
      await page.getByRole('button', { name: 'Sign in', exact: true }).click()
      await expect(page).toHaveURL(/\/en\/staff\//)

      const main = page.getByRole('main')
      const summaryOf = (date: string) =>
        page
          .locator('details', { has: page.locator(`input[value^="${date}T"]`) })
          .locator('summary')
      const reach = async (date: string, key: string) => {
        const summary = summaryOf(date)
        await tabTo(page, key, summary)
        if ((await summary.evaluate((el) => el.closest('details')?.open)) !== true)
          await page.keyboard.press('Enter')
        await page.keyboard.press(forward)
        // Where a time is already chosen, the day leads to its times by a link of its own (DS-163).
        const link = page.locator(':focus').and(page.getByRole('link', { name: /^Open times on/ }))
        if ((await link.count()) > 0) await page.keyboard.press('Enter')
        const focused = page.locator(':focus')
        await expect(focused, `a time of ${date}`).toHaveAttribute('value', new RegExp(`^${date}T`))
        await page.keyboard.press('Space')
        await expect(focused).toBeChecked()
      }
      const daysSayWhy = async () => {
        for (const [date, words] of [
          [closed, 'Closed'],
          [full, 'No open time'],
        ] as const) {
          await expect(
            main.getByText(dayName(date)).filter({ visible: true }).first(),
          ).toBeVisible()
          await expect(
            main.locator('p', { hasText: dayName(date) }).filter({ visible: true }),
          ).toContainText(new RegExp(words, 'i'))
          await expect(main.locator(`input[value^="${date}T"]`)).toHaveCount(0)
        }
      }
      const pages = [
        async () => {
          await page.goto(`/en/staff/bookings/${String(visit.id)}/time/`)
        },
        async () => {
          const time = must(
            free.find((v) => v.startsWith(early)),
            'a time',
          ).slice(11)
          await page.goto(`/en/staff/bookings/new/${early}/${time.replace(':', '')}/1/`)
          await page.getByText('Choose another day or time').click()
        },
      ]
      for (const open of pages) {
        await open()
        await daysSayWhy()
        await summaryOf(early).focus()
        await reach(early, forward)
        await reach(late, forward)
        await reach(early, backward)
      }
    } finally {
      const id = site.sql('SELECT MAX(id) AS id FROM closure')[0]?.id
      await post(office, `/staff/closures/${String(id)}/reopen/`)
      site.sql(`DELETE FROM booking WHERE name LIKE 'Full %' OR name = '${visitName}'`)
      await office.dispose()
    }
  },
)

// ------------- cycle 19: two faults only Safari's engine showed; web/'s browser tests run in Chromium

test.describe('cycle 19', () => {
  test.use({ baseURL: BASE })

  const SIZES = [
    {
      name: 'phone, by tap',
      use: { viewport: { width: 360, height: 640 }, hasTouch: true },
      tap: true,
    },
    { name: 'desktop, by click', use: { viewport: { width: 1280, height: 800 } }, tap: false },
  ]
  const press = (target: Locator, tap: boolean) => (tap ? target.tap() : target.click())
  const WORDS = {
    fa: { cancel: 'لغو', time: 'تغییر زمان نوبت' },
    en: { cancel: 'Cancel', time: 'Change the time of the visit' },
  }

  for (const size of SIZES) {
    test.describe(size.name, () => {
      test.use(size.use)

      for (const lang of ['fa', 'en'] as const) {
        const title = `BA-158, BA-72 (${lang}, ${size.name}), staff day list:`
        const about = '(bug cr-11-sit11-mobile-5)'

        /** A visit of this test's own on the day list, its "..." menu opened by a real press. */
        async function openedMenu(page: Page) {
          const booking = await officeBooking()
          await uiSignIn(page, PORTAL.assistant, SEED_PASSWORD, lang === 'en' ? '/en' : '')
          await expect(page).toHaveURL(/\/staff\//)
          await page.goto(`${prefix(lang)}/staff/day/${booking.date}/`)
          const row = visitRow(page, booking.name)
          await openVisit(row)
          const menu = row.locator('details.vmenu').filter({ visible: true })
          await press(menu.locator('summary').first(), size.tap)
          await expect(menu).toHaveJSProperty('open', true)
          return { booking, row, menu }
        }
        const remove = (id: number) => sql(`DELETE FROM booking WHERE id = ${String(id)}`)

        test(`${title} 'Cancel' in a visit's menu opens its question ${about}`, async ({
          page,
        }) => {
          const { booking, menu } = await openedMenu(page)
          try {
            await press(menu.getByRole('link', { name: WORDS[lang].cancel, exact: true }), size.tap)
            await expect(
              page.getByRole('alertdialog').filter({ hasText: booking.name }),
              'the question of the cancellation',
            ).toBeVisible()
          } finally {
            remove(booking.id)
          }
        })

        test(`${title} '${WORDS.en.time}' in a visit's menu opens its page ${about}`, async ({
          page,
        }) => {
          const { booking, menu } = await openedMenu(page)
          try {
            await press(menu.getByRole('link', { name: WORDS[lang].time, exact: true }), size.tap)
            await expect(page).toHaveURL(
              new RegExp(`${prefix(lang)}/staff/bookings/${String(booking.id)}/time/$`),
            )
            await expect(
              page.getByRole('heading', { level: 1, name: WORDS[lang].time }),
            ).toBeVisible()
          } finally {
            remove(booking.id)
          }
        })

        test(`${title} the visit's menu closes at a press on an empty part of the page ${about}`, async ({
          page,
        }) => {
          const { booking, menu } = await openedMenu(page)
          try {
            // A point where nothing is drawn but the page's own boxes, outside the open menu, and well
            // inside the window: at its edge WebKit scrolls the page under the press and gives no click.
            const at = await page.evaluate(() => {
              for (let y = innerHeight - 48; y > 80; y -= 8)
                for (const x of [innerWidth / 2, innerWidth - 40, 40]) {
                  const el = document.elementFromPoint(x, y)
                  if (
                    el?.matches('html, body, main, div, section') &&
                    !el.closest('details, header')
                  )
                    return { x, y }
                }
              return null
            })
            const point = must(at ?? undefined, 'an empty point of the page')
            await page.mouse.click(point.x, point.y)
            await expect(menu).toHaveJSProperty('open', false)
          } finally {
            remove(booking.id)
          }
        })
      }
    })
  }

  // No answer to the send: the request is held here and never reaches the server, so nothing is
  // stored. The script gives it up after 15 s, and that is what each test waits for.
  test.describe('360 by 640, no answer for 15 s', () => {
    test.use({ viewport: { width: 360, height: 640 }, hasTouch: true })

    const SAID = {
      fa: {
        booking: 'مطمئن نیستیم نوبت ثبت شده باشد',
        request: 'مطمئن نیستیم درخواست فرستاده شده باشد',
      },
      en: {
        booking: 'We are not sure the booking went through',
        request: 'We are not sure the request went through',
      },
    }

    async function seenAfterSilence(page: Page, send: Locator, words: string) {
      await page.route('**/*', (route) =>
        route.request().method() === 'POST' ? new Promise<void>(() => undefined) : route.fallback(),
      )
      await send.tap()
      const message = page.getByRole('alert').filter({ hasText: words })
      await expect(message).toBeVisible({ timeout: 30_000 })
      await expect(message, 'the message has the focus').toBeFocused()
      await expect(message, 'the message is wholly on the screen').toBeInViewport({ ratio: 0.99 })
    }

    for (const lang of ['fa', 'en'] as const) {
      test(`R25 (b) (${lang}): a booking that gets no answer shows its message wholly on the screen, with the focus (bug cr-11-sit11-accessibility-2-2)`, async ({
        page,
      }) => {
        await page.goto(`${prefix(lang)}/booking/`)
        await takeFreeTime(page)
        await page.locator('[data-continue]').tap()
        const form = page.locator('form:has(input[type="radio"][name="slot"])')
        await form.locator('input[name="first"]').fill('Sample')
        await form.locator('input[name="last"]').fill(word())
        await form.locator('input[name="tel"]').fill(mobile())
        await form.locator('input[name="child"][value="no"]').check()
        await form.locator('input[name="reason"][value="orbit"]').check()
        await form.locator('input[name="consent"]').check()
        const send = form.locator('button[type="submit"][data-sending]')
        await seenAfterSilence(page, send, SAID[lang].booking)
      })

      test(`R25 (b) (${lang}): a call request that gets no answer shows its message wholly on the screen, with the focus (bug cr-11-sit11-accessibility-2-2)`, async ({
        page,
      }) => {
        await page.goto(`${prefix(lang)}/request/`)
        const form = page.locator('form[data-form-region="request"]')
        await form.locator('input[name="first"]').fill('Sample')
        await form.locator('input[name="last"]').fill(word())
        await form.locator('input[name="tel"]').fill(mobile())
        await form.locator('input[name="consent"]').check()
        const send = form.locator('button[type="submit"][data-sending]')
        await seenAfterSilence(page, send, SAID[lang].request)
      })
    }

    /** The first time of the first day that has one; the later weeks are paged to if need be. */
    async function takeFreeTime(page: Page) {
      const day = page.locator('.daypick details').first()
      if ((await day.count()) > 0 && (await day.getAttribute('open')) === null)
        await day.locator('summary').tap()
      const free = page.locator('label.slot:visible')
      await expect(free.or(page.locator('[data-pager="next"]:visible')).first()).toBeVisible()
      while ((await free.count()) === 0) await page.locator('[data-pager="next"]:visible').tap()
      await free.first().tap()
      await expect(page.locator('input[name="slot"]:checked')).toHaveCount(1)
    }
  })
})
