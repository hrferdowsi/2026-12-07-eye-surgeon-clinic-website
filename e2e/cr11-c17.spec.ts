// cr-11, build cycle 17 (cr-11 T61): the second way of cr-11-sit7-functional-3-01 ("another
// country" with 870, then Iran), fixed bugs that no test named (cr-11-sit7-functional-3-03,
// cr-11-sit7-accessibility-2-2), and Back after a booking that was first refused (analyst,
// 2027-01-01, 7a). Every test makes its own entries and gives its times and places back.
import { expect, test, type Page } from '@playwright/test'
import { must } from './cr2-support.js'
import {
  BASE,
  assistant,
  clientAddress,
  freeSlot,
  handBackWebPlaces,
  mobile,
  newPatient,
  patientWithLogin,
  q,
  sql,
  uiSignIn,
  word,
} from './cr8-support.js'

test.use({ baseURL: BASE })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})
test.afterEach(() => {
  handBackWebPlaces()
})

type Form = 'booking' | 'request' | 'abroad' | 'sign-up'

/** Fills what a public form asks beside the phone, as far as this form has it. The time is set in
 *  the page itself: which week is open is not under test. */
async function fillRest(page: Page, form: Form, last: string) {
  const main = page.locator('form:has([name="tel"])')
  await main.locator('input[name="first"]').fill('Sample')
  await main.locator('input[name="last"]').fill(last)
  await main.locator('input[name="consent"]').check()
  if (form === 'sign-up') return
  for (const [name, value] of [
    ['child', 'no'],
    ['whom', 'doctor'],
    ['via', 'call'],
  ] as const) {
    const radio = main.locator(`input[type="radio"][name="${name}"][value="${value}"]`)
    if ((await radio.count()) > 0) await radio.check()
  }
  if (form === 'abroad') await main.locator('select[name="country"]').selectOption('DE')
  const reason = main.locator('select[name="reason"]')
  if ((await reason.count()) > 0) await reason.selectOption('orbit')
  else await main.locator('input[name="reason"][value="orbit"]').check()
  if (form !== 'booking') return
  if ((await main.locator('input[name="slot"]:checked').count()) > 0) return
  const slot = freeSlot(await page.content())
  await page.locator(`input[name="slot"][value="${slot}"]`).evaluate((input) => {
    ;(input as HTMLInputElement).checked = true
  })
}

/** Presses the form's own button and gives the answer's status. */
async function send(page: Page) {
  const answer = page.waitForResponse(
    (r) => r.request().method() === 'POST' && r.request().isNavigationRequest(),
  )
  await page
    .locator('form[method="post"]:has([name="tel"]) button[type="submit"]:not([name])')
    .last()
    .click()
  return (await answer).status()
}

/** What was stored for this last name, one number for each entry. */
function storedPhones(form: Form, last: string): unknown[] {
  if (form === 'sign-up')
    return sql(`SELECT mobile AS phone FROM patient WHERE last_name = ${q(last)}`).map(
      (r) => r.phone,
    )
  const table = form === 'booking' ? 'booking' : 'request'
  return sql(`SELECT phone FROM ${table} WHERE name = ${q(`Sample ${last}`)}`).map((r) => r.phone)
}

/** The time, the day's places and the sign-up's daily place go back. */
function giveBack(form: Form, last: string) {
  const name = q(`Sample ${last}`)
  if (form === 'booking') sql(`UPDATE booking SET status = 'cancelled' WHERE name = ${name}`)
  else if (form === 'sign-up')
    sql(
      `DELETE FROM attempt WHERE rowid = (SELECT max(rowid) FROM attempt WHERE kind = 'signup' AND subject LIKE 'day|%')`,
    )
  else sql(`UPDATE request SET created_at = created_at - 172800 WHERE name = ${name}`)
}

for (const form of ['booking', 'request', 'abroad', 'sign-up'] as const) {
  test(`cr-11-sit7-functional-3-01 (BA-140, R20b, Q2, ${form}): script off, "another country" with 870 refused, then only Iran chosen: refused again and nothing stored`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      baseURL: BASE,
      javaScriptEnabled: false,
      viewport: { width: 360, height: 640 },
      extraHTTPHeaders: { 'X-Forwarded-For': clientAddress() },
    })
    const page = await context.newPage()
    const country = page.locator('[name="tel_country"]')
    const code = page.locator('[name="tel_cc"]')
    const number = page.locator('[name="tel"]')
    const last = word()
    const iran = mobile()

    handBackWebPlaces()
    await page.goto(`/en/${form}/`)
    await fillRest(page, form, last)
    await country.selectOption('other')
    await code.fill('870')
    await number.fill('12')
    expect(await send(page), 'a number too short').toBe(422)
    await expect(country).toHaveValue('other')
    await expect(code).toHaveValue('870')

    // Only the country and the number are changed: the code box still says 870.
    await fillRest(page, form, last)
    await country.selectOption('IR')
    await number.fill(iran)
    await expect(code).toHaveValue('870')
    expect(await send(page), 'Iran with the code 870').toBe(422)
    expect(storedPhones(form, last), 'nothing is stored').toEqual([])

    // Once the two parts agree the form is taken, with the Iranian number.
    await expect(async () => {
      handBackWebPlaces()
      await fillRest(page, form, last)
      await country.selectOption('IR')
      await code.fill('98')
      await number.fill(iran)
      expect(await send(page)).toBeLessThan(400)
    }).toPass({ timeout: 30_000 })
    expect(storedPhones(form, last)).toEqual([`+98${iran.slice(1)}`])
    giveBack(form, last)
    await context.close()
  })
}

// ---------------------------------------------------------------- the preferences (MK-96, Q19)

const HALF_YEAR = 180 * 86_400

for (const path of ['/sign-up/', '/en/sign-up/']) {
  test(`cr-11-sit7-functional-3-03 (MK-96, Q19): opening ${path} renews a remembered preference for 180 days, and sets none where there is none`, async ({
    page,
    context,
  }) => {
    const prefs = async () => (await context.cookies()).find((c) => c.name === 'prefs')
    const now = () => Math.floor(Date.now() / 1000)

    await page.goto(path)
    expect(await prefs(), 'no preference is made').toBeUndefined()

    await context.addCookies([
      {
        name: 'prefs',
        value: '1.en.IQ',
        domain: '127.0.0.1',
        path: '/',
        httpOnly: true,
        sameSite: 'Lax',
        expires: now() + 10 * 86_400,
      },
    ])
    await page.goto(path)
    const cookie = must(await prefs(), 'the preference cookie')
    expect(cookie.value).toBe('1.en.IQ')
    expect(Math.abs(cookie.expires - now() - HALF_YEAR)).toBeLessThan(300)
  })
}

// ---------------------------------------------------- the focus after a send, without script

const CANCEL = { fa: 'لغو این نوبت', en: 'Cancel this visit' }

/** Takes the first free time of the step shown: the day is opened where the page folds them. */
async function takeFirstTime(page: Page) {
  const day = page.locator('.daypick details').first()
  if ((await day.count()) > 0 && (await day.getAttribute('open')) === null)
    await day.locator('summary').click()
  await page.locator('label.slot:visible').first().click()
}

for (const lang of ['fa', 'en'] as const) {
  test(`cr-11-sit7-accessibility-2-2 (design "Keyboard order", ${lang}): script off, "booked" and the cancel question open with the focus on their heading`, async ({
    browser,
  }) => {
    const office = await assistant()
    const p = await patientWithLogin(office)
    await Promise.all([office.close(), p.actor.close()])
    const context = await browser.newContext({
      baseURL: BASE,
      javaScriptEnabled: false,
      viewport: { width: 360, height: 640 },
      extraHTTPHeaders: { 'X-Forwarded-For': clientAddress() },
    })
    const page = await context.newPage()
    const pre = lang === 'en' ? '/en' : ''
    await uiSignIn(page, p.number, p.password, pre)
    await expect(page).toHaveURL(new RegExp(`${pre}/portal/$`))
    const h1 = page.getByRole('heading', { level: 1 })

    // Another test may take the time first: the booking is begun again then.
    await expect(async () => {
      await page.goto(`${pre}/portal/book/`)
      await page.locator('main input[name="reason"]').last().check()
      await page.locator('main form button[type="submit"]').last().click()
      await takeFirstTime(page)
      await page.locator('main form[data-weeks] button[type="submit"]').last().click()
      await expect(page).toHaveURL(/\/portal\/book\/done\/$/, { timeout: 5_000 })
    }).toPass({ timeout: 60_000 })
    await expect(h1, 'booked').toBeFocused()

    await page.goto(`${pre}/portal/visits/`)
    // The next visit stands in a card of its own at the head of the page.
    await page.getByRole('main').getByRole('button', { name: CANCEL[lang], exact: true }).click()
    await expect(page).toHaveURL(/\/portal\/visits\/cancel\//)
    await expect(h1, 'the cancel question').toBeFocused()
    await context.close()
    sql(`UPDATE booking SET status = 'cancelled' WHERE patient_id = ${String(p.id)}`)
  })
}

test('cr-11-sit7-accessibility-2-2 (design "Keyboard order", two people): script off, "booked" for two opens with the focus on its heading', async ({
  browser,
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
  const context = await browser.newContext({
    baseURL: BASE,
    javaScriptEnabled: false,
    viewport: { width: 360, height: 640 },
    extraHTTPHeaders: { 'X-Forwarded-For': clientAddress() },
  })
  const page = await context.newPage()
  await uiSignIn(page, parent.number, parent.password, '/en')
  await expect(page).toHaveURL(/\/en\/portal\/$/)
  const selects = page.getByRole('combobox', { name: /^Time for/ })
  await expect(async () => {
    await page.goto('/en/portal/book/')
    for (const who of [parent, child])
      await page.getByRole('checkbox', { name: new RegExp(who.last) }).check()
    await page.getByRole('radio', { name: /^Something else/ }).check()
    await page.getByRole('button', { name: 'Continue: choose a time' }).click()
    const values = await selects
      .first()
      .locator('option')
      .evaluateAll((all) => (all as HTMLOptionElement[]).map((o) => o.value).filter(Boolean))
    const from = Math.floor(Math.random() * (values.length - 1))
    await selects.first().selectOption(must(values[from], 'a time'))
    await selects.nth(1).selectOption(must(values[from + 1], 'another time'))
    await page.getByRole('button', { name: 'Book the visits', exact: true }).click()
    await expect(page).toHaveURL(/\/portal\/book\/done\/$/, { timeout: 5_000 })
  }).toPass({ timeout: 60_000 })
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
  await context.close()
  sql(
    `UPDATE booking SET status = 'cancelled' WHERE patient_id IN (${String(parent.id)}, ${String(child.id)})`,
  )
})

// ------------------------------------------------ Back after a refused, then corrected booking

for (const javaScriptEnabled of [true, false]) {
  const script = javaScriptEnabled ? 'script' : 'no script'
  for (const lang of ['fa', 'en'] as const) {
    test(`BA-164, R25 (f) (${lang}, ${script}): refused, corrected and booked at another time, then Back with a time still free: sending books nothing more`, async ({
      browser,
    }) => {
      const context = await browser.newContext({
        baseURL: BASE,
        javaScriptEnabled,
        // The width of a phone, where the step's own button leads on to the details (DS-107).
        viewport: { width: 360, height: 640 },
        extraHTTPHeaders: { 'X-Forwarded-For': clientAddress() },
      })
      const page = await context.newPage()
      const pre = lang === 'en' ? '/en' : ''
      const form = page.locator('form:has(input[type="radio"][name="slot"])')
      const number = form.locator('input[name="tel"]')
      const last = word()
      const count = () =>
        sql(`SELECT id FROM booking WHERE name = ${q(`Sample ${last}`)} AND status = 'booked'`)
          .length
      /** Chooses this time in the page itself: which week is open is not under test. */
      const choose = (value: string) =>
        form.locator(`input[name="slot"][value="${value}"]`).evaluate((input) => {
          const radio = input as HTMLInputElement
          radio.checked = true
          radio.dispatchEvent(new Event('change', { bubbles: true }))
        })
      const sendButton = form.locator('button[type="submit"]:not([name])').last()
      /** Presses the form's button and gives the status of the answer. */
      const submit = async () => {
        // With the script the form is sent by `fetch`, without it by the browser itself.
        const answer = page.waitForResponse((r) => r.request().method() === 'POST', {
          timeout: 10_000,
        })
        await sendButton.click()
        return (await answer).status()
      }

      handBackWebPlaces()
      await page.goto(`${pre}/booking/`)
      const first = freeSlot(await page.content())
      await choose(first)
      if (javaScriptEnabled) await page.locator('[data-continue]').click()
      await form.locator('input[name="first"]').fill('Sample')
      await form.locator('input[name="last"]').fill(last)
      await number.fill('12')
      await form.locator('input[name="child"][value="no"]').check()
      await form.locator('input[name="reason"][value="orbit"]').check()
      await form.locator('input[name="consent"]').check()
      expect(await submit(), 'refused for the number').toBe(422)
      expect(count()).toBe(0)

      // Corrected, and another time than the one the refused page holds.
      const good = mobile()
      let other = first
      await expect(async () => {
        handBackWebPlaces()
        other = freeSlot(await page.content())
        while (other === first) other = freeSlot(await page.content())
        await choose(other)
        await number.fill(good)
        expect(await submit()).toBe(303)
      }).toPass({ timeout: 40_000 })
      await expect(page).toHaveURL(/\/booking\/done\//)
      expect(count()).toBe(1)

      // Back to the page that answered the refusal; where the browser asks before sending the
      // first form again, the person says yes.
      handBackWebPlaces()
      await page.goBack().catch(() => null)
      await form.waitFor({ state: 'attached', timeout: 5_000 }).catch(() => page.reload())
      await expect(form).toBeAttached()
      await page.waitForLoadState('load')

      // The page holds no time but one this person chose on it.
      const held = await form
        .locator('input[name="slot"]:checked')
        .evaluateAll((all) => all.map((i) => (i as HTMLInputElement).value))
      for (const time of held) expect([first, other]).toContain(time)

      // As it stands: a button the script keeps hidden until a time is chosen cannot send.
      if (await sendButton.isVisible()) {
        const posted = page.waitForResponse((r) => r.request().method() === 'POST')
        await sendButton.click()
        await posted
        await page.waitForLoadState('load')
      }
      expect(count(), 'sent as it stands').toBe(1)

      sql(`UPDATE booking SET status = 'cancelled' WHERE name = ${q(`Sample ${last}`)}`)
      await context.close()
    })
  }
}
