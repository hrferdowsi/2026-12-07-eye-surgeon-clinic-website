// cr-11-T143: moving a visit, end to end (BA-158, and the last part of BA-146; R33b, DS-185;
// contract Q22). Every test makes its own booking. Where hours or a closed day are needed it makes a
// doctor's calendar of its own, so that no other spec's diary changes.
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test'
import { must } from './cr2-support.js'
import {
  anyTime,
  Actor,
  BASE,
  DESKTOP_VIEW,
  PHONE_VIEW,
  SEEDED,
  SEED_PASSWORD,
  admin,
  assistant,
  clientAddress,
  doctor,
  latinDigits,
  mobile,
  newStaff,
  onToday,
  patientWithLogin,
  q,
  settled,
  sideways,
  sql,
  uiSignIn,
  visitor,
  word,
} from './cr8-support.js'
import { sendBooking, stored } from './cr11-support.js'
import { openVisit, openVisitMenu, visitRow } from './portal-page.js'

test.use({ baseURL: BASE, locale: 'en' })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

type Lang = 'fa' | 'en'
const W = {
  en: {
    prefix: '/en',
    move: 'Change the time of the visit',
    title: 'Change the time of the visit',
    save: 'Save the new time',
    none: 'Choose a time.',
    taken: 'This time was taken a moment ago. The visit was not moved; choose another time.',
    done: /is moved to .* The reference is the same\./,
    doctor: 'Doctor',
    show: 'Show',
    months: 'Month',
    closed: 'Closed',
    full: 'No open time',
  },
  fa: {
    prefix: '',
    move: 'تغییر زمان نوبت',
    title: 'تغییر زمان نوبت',
    save: 'ثبت زمان تازه',
    none: 'یک زمان انتخاب کنید.',
    taken: 'این زمان چند لحظه پیش گرفته شد. نوبت منتقل نشد؛ زمان دیگری انتخاب کنید.',
    done: /منتقل شد\. کد پیگیری همان است\./,
    doctor: 'پزشک',
    show: 'نمایش',
    months: 'ماه',
    closed: 'تعطیل',
    full: 'وقت خالی ندارد',
  },
} as const

const tehran = (startsAt: number) => new Date((startsAt + 210 * 60) * 1000).toISOString()
/** The stored time as a slot's value, "2027-01-18T17:00". */
const slotOf = (startsAt: number) => tehran(startsAt).slice(0, 16)

const booking = (id: number) =>
  must(sql(`SELECT * FROM booking WHERE id = ${String(id)}`)[0], 'the booking')

/** A booking from the public page: with Dr Ferdousi, a few weeks ahead, not linked. */
async function webVisit(tel = mobile()) {
  const last = word()
  const row = stored('booking', await sendBooking({ first: 'Sample', last, tel }, 'en'))
  return {
    id: Number(row.id),
    name: `Sample ${last}`,
    last,
    tel,
    reference: String(row.reference),
    viewKey: String(row.view_key),
    startsAt: Number(row.starts_at),
  }
}
type Visit = Awaited<ReturnType<typeof webVisit>>

/** A new doctor's calendar with these hours (15-minute times). */
async function calendar(hours: Record<string, [string, string]>) {
  const made = await newStaff('doctor')
  await made.actor.close()
  const id = Number(
    must(
      sql(
        `SELECT d.id AS id FROM doctor d JOIN login l ON l.id = d.login_id WHERE l.sign_in = ${q(made.email)}`,
      )[0],
      'the new calendar',
    ).id,
  )
  const boss = await admin()
  const form: Record<string, string> = { slot_minutes: '15' }
  for (const [day, [opens, closes]] of Object.entries(hours)) {
    form[`${day}_opens`] = opens
    form[`${day}_closes`] = closes
  }
  const answer = await boss.post(`/staff/doctors/${String(id)}/hours/`, form)
  expect(answer.status(), 'the hours are saved').toBe(303)
  await boss.close()
  return { id, name: made.name }
}
const ALL_DAY: [string, string] = ['07:00', '22:00']

const staffBooks = (desk: Actor, slot: string, doctorId?: number) =>
  desk.post('/staff/bookings/', {
    slot,
    name: `Sample ${word()}`,
    tel: mobile(),
    child: 'no',
    reason: 'orbit',
    ...(doctorId === undefined ? {} : { doctor: String(doctorId) }),
  })

async function deskOn(page: Page, lang: Lang, user: string = SEEDED.assistant) {
  await uiSignIn(page, user, SEED_PASSWORD, W[lang].prefix)
  await expect(page).toHaveURL(new RegExp(`${W[lang].prefix}/staff/`))
}

const dayPath = (lang: Lang, startsAt: number) =>
  `${W[lang].prefix}/staff/day/${tehran(startsAt).slice(0, 10)}/`

/** Presses Tab until this control has the focus. */
async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible()
  for (let i = 0; i < 250; i += 1) {
    if (await target.evaluate((el) => el === document.activeElement)) return
    await page.keyboard.press('Tab')
  }
  throw new Error('Tab never reaches the control')
}

async function keyPress(page: Page, target: Locator, key = 'Enter') {
  await tabTo(page, target)
  await page.keyboard.press(key)
}

/** The days of the month on screen that have free times. */
const freeDays = (page: Page) => page.getByRole('main').locator('summary').filter({ visible: true })
const monthButton = (page: Page, lang: Lang, nth: number) =>
  page.getByRole('group', { name: W[lang].months, exact: true }).getByRole('button').nth(nth)

/** Opens a day of the month on screen and chooses its first free time, by keyboard. Gives the
 *  time's value. */
async function chooseByKeyboard(page: Page, day: number) {
  const summary = page.locator('details[name] > summary').nth(day)
  await keyPress(page, summary)
  const first = page.locator('details[name][open] input[name="slot"]').first()
  await keyPress(page, first, 'Space')
  await expect(first).toBeChecked()
  return first.inputValue()
}

/** What the patient reads of the time: "Check a booking" and, signed in, "my visits". */
async function patientReads(
  browser: Browser,
  v: Visit,
  user: { number: string; password: string },
  now: number,
  before: number,
) {
  const words = (at: number) => ({
    time: tehran(at).slice(11, 16),
    day: new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Tehran',
      day: 'numeric',
      month: 'long',
    }).format(at * 1000),
  })
  const context = await browser.newContext({ ...visitor(), viewport: PHONE_VIEW })
  const page = await context.newPage()
  await page.goto('/en/check/')
  await page.getByLabel('Reference').fill(v.reference)
  await page.getByLabel('Number', { exact: true }).fill(v.tel)
  await page.getByRole('button', { name: 'Show the booking' }).click()
  const main = page.getByRole('main')
  await expect(main).toContainText(words(now).day)
  await expect(main).toContainText(words(now).time)
  await expect(main).not.toContainText(words(before).day)

  await uiSignIn(page, user.number, user.password, '/en')
  await expect(page).toHaveURL(/\/en\/portal\/$/)
  await page.goto('/en/portal/visits/')
  const next = page.getByRole('region', { name: 'Next visit', exact: true })
  await expect(next.getByRole('listitem')).toHaveCount(1)
  await expect(next).toContainText(words(now).day)
  await expect(next).toContainText(words(now).time)
  await expect(next).not.toContainText(words(before).day)
  await context.close()
}

// ---------- A visit moved ----------

const TURNS = [
  { lang: 'en', user: SEEDED.admin, who: 'the admin', view: DESKTOP_VIEW, script: true, month: 3 },
  {
    lang: 'fa',
    user: SEEDED.assistant,
    who: 'an assistant',
    view: PHONE_VIEW,
    script: true,
    month: 4,
  },
  {
    lang: 'en',
    user: SEEDED.assistant,
    who: 'an assistant',
    view: PHONE_VIEW,
    script: false,
    month: 5,
  },
  { lang: 'fa', user: SEEDED.admin, who: 'the admin', view: DESKTOP_VIEW, script: false, month: 6 },
] as const

for (const turn of TURNS) {
  const { lang, script } = turn
  const t = W[lang]
  test.describe(script ? 'with script' : 'without script', () => {
    test.use({ javaScriptEnabled: script })

    test(`BA-158 (${lang}, ${turn.who}, ${String(turn.view.width)} px, by keyboard, ${script ? 'with' : 'without'} script): month, day and time are changed; reference and record stay, the old time is free again, the patient sees the new one`, async ({
      page,
      browser,
    }) => {
      const v = await webVisit()
      const desk = await assistant()
      const p = await patientWithLogin(desk)
      expect(
        (
          await desk.post(`/staff/bookings/${String(v.id)}/link/`, { patient: String(p.id) })
        ).status(),
      ).toBe(303)

      await page.setViewportSize(turn.view)
      await deskOn(page, lang, turn.user)
      await page.goto(dayPath(lang, v.startsAt))
      const row = visitRow(page, `${p.first} ${p.last}`)
      await openVisitMenu(row)
      await row.getByRole('link', { name: t.move, exact: true }).click()

      // The page names the patient, the phone, the present time and doctor, and the reference.
      await expect(page.getByRole('heading', { level: 1, name: t.title })).toBeVisible()
      const main = page.getByRole('main')
      await expect(main).toContainText(p.last)
      // The reference is written in the page's own digits.
      expect(latinDigits(await main.innerText())).toContain(v.reference)
      await expect(main.getByRole('definition').first()).toContainText(p.last)

      await keyPress(page, monthButton(page, lang, turn.month))
      await expect(freeDays(page).first()).toBeVisible()
      expect(booking(v.id).starts_at, 'a month button saves nothing').toBe(v.startsAt)
      // Each day's first time, which is the one the keyboard chooses.
      const firsts = await page
        .locator('details[name]')
        .evaluateAll((days) =>
          days.map((d) => d.querySelector<HTMLInputElement>('input[name="slot"]')?.value ?? ''),
        )
      const slot = await chooseByKeyboard(page, firsts.indexOf(anyTime(firsts)))
      await keyPress(page, page.getByRole('button', { name: t.save, exact: true }))

      await expect(page.getByRole('status').filter({ hasText: t.done })).toContainText(p.last)
      await expect(page).toHaveURL(new RegExp(`/staff/day/${slot.slice(0, 10)}/`))
      const after = booking(v.id)
      expect(slotOf(Number(after.starts_at))).toBe(slot)
      expect(after).toMatchObject({
        reference: v.reference,
        view_key: v.viewKey,
        patient_id: p.id,
        doctor_id: 1,
        status: 'booked',
      })
      // Read, not booked: another test may take the freed time before this one does.
      expect(
        sql(
          `SELECT id FROM booking WHERE patient_id = ${String(p.id)} AND starts_at = ${String(v.startsAt)}`,
        ),
        'no booking of this patient holds the old time',
      ).toHaveLength(0)
      expect((await staffBooks(desk, slot)).status(), 'the new time is taken').not.toBe(303)
      await patientReads(browser, v, p, Number(after.starts_at), v.startsAt)
      await desk.close()
    })
  })
}

test('BA-158: to the other doctor, and a day that is closed or full says so and offers no time', async ({
  page,
}) => {
  const other = await calendar({ sat: ['10:00', '10:15'], mon: ALL_DAY, wed: ALL_DAY })
  const v = await webVisit()
  await page.setViewportSize(DESKTOP_VIEW)
  await deskOn(page, 'en')
  const at = `/en/staff/bookings/${String(v.id)}/time/`
  await page.goto(at)
  const picker = page.getByRole('combobox', { name: W.en.doctor, exact: true })
  await picker.selectOption(String(other.id))
  await page.getByRole('button', { name: W.en.show, exact: true }).click()
  await monthButton(page, 'en', 2).click()
  await expect(picker).toHaveValue(String(other.id))
  expect(booking(v.id).doctor_id, 'showing saves nothing').toBe(1)

  // A Saturday of that month has one time: take it. A Monday of the month is closed for them.
  const values = await page
    .locator('input[name="slot"]')
    .evaluateAll((els) => els.map((el) => (el as HTMLInputElement).value))
  const weekday = (value: string) => new Date(`${value.slice(0, 10)}T00:00:00Z`).getUTCDay()
  const full = must(
    values.find((s) => weekday(s) === 6),
    'a Saturday time',
  )
  const closed = must(
    values.find((s) => weekday(s) === 1),
    'a Monday time',
  ).slice(0, 10)
  const desk = await assistant()
  expect((await staffBooks(desk, full, other.id)).status()).toBe(303)
  const shut = await desk.post('/staff/closures/', {
    visits_shown: '',
    note: '',
    date: closed,
    to_date: closed,
    span: 'day',
    doctor: String(other.id),
  })
  expect(shut.status(), 'the day is closed').toBe(303)
  await desk.close()

  await monthButton(page, 'en', 2).click()
  const main = page.getByRole('main')
  await expect(main.getByText(W.en.closed, { exact: true }).first()).toBeVisible()
  await expect(main.getByText(W.en.full, { exact: true }).first()).toBeVisible()
  await expect(page.locator(`input[name="slot"][value="${full}"]`)).toHaveCount(0)
  await expect(page.locator(`input[name="slot"][value^="${closed}"]`)).toHaveCount(0)

  const slot = must(
    (
      await page
        .locator('input[name="slot"]')
        .evaluateAll((els) => els.map((el) => (el as HTMLInputElement).value))
    ).find((s) => weekday(s) === 3),
    'a Wednesday time',
  )
  await page
    .locator('details[name]')
    .filter({ has: page.locator(`input[value="${slot}"]`) })
    .locator('summary')
    .click()
  await page.locator(`label:has(input[value="${slot}"])`).click()
  await page.getByRole('button', { name: W.en.save, exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: W.en.done })).toContainText(other.name)
  expect(booking(v.id)).toMatchObject({ doctor_id: other.id, reference: v.reference })
  expect(slotOf(Number(booking(v.id).starts_at))).toBe(slot)
})

test('BA-158: this month and the twelve after it can be reached; a time that has passed or lies beyond them is refused', async ({
  page,
}) => {
  const v = await webVisit()
  await page.setViewportSize(DESKTOP_VIEW)
  await deskOn(page, 'en')
  const at = `/en/staff/bookings/${String(v.id)}/time/`
  await page.goto(at)
  await expect(
    page.getByRole('group', { name: W.en.months, exact: true }).getByRole('button'),
  ).toHaveCount(13)
  const desk = await assistant()
  // The server's clock stands at 12 December 2026: a Monday before it, and one 14 months ahead.
  for (const slot of ['2026-12-07T17:00', '2028-02-14T17:00']) {
    expect((await desk.post(at, { doctor: '1', slot })).status(), slot).toBe(422)
    expect(booking(v.id).starts_at, slot).toBe(v.startsAt)
  }
  await desk.close()
})

// ---------- BA-146, its last part ----------

test('BA-146, BA-158: a visit marked "time must change" loses the mark when it is moved, for the office and for the patient', async ({
  page,
  browser,
}) => {
  const own = await calendar({ sat: ALL_DAY, mon: ALL_DAY, wed: ALL_DAY })
  const v = await webVisit()
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  expect(
    (await desk.post(`/staff/bookings/${String(v.id)}/link/`, { patient: String(p.id) })).status(),
  ).toBe(303)
  // To the doctor of this test, whose day can be closed without touching anybody else's.
  await page.setViewportSize(DESKTOP_VIEW)
  await deskOn(page, 'en')
  const at = `/en/staff/bookings/${String(v.id)}/time/`
  const moveTo = async (monthNth: number) => {
    await page.goto(at)
    await page
      .getByRole('combobox', { name: W.en.doctor, exact: true })
      .selectOption(String(own.id))
    await page.getByRole('button', { name: W.en.show, exact: true }).click()
    await monthButton(page, 'en', monthNth).click()
    await page.locator('details[name] > summary').first().click()
    await page.locator('details[name][open] label').first().click()
    await page.getByRole('button', { name: W.en.save, exact: true }).click()
    await expect(page.getByRole('status').filter({ hasText: W.en.done })).toBeVisible()
    return Number(booking(v.id).starts_at)
  }
  const first = await moveTo(2)
  const date = tehran(first).slice(0, 10)
  const closed = await desk.post('/staff/closures/', {
    visits_shown: String(v.id),
    note: '',
    date,
    to_date: date,
    span: 'day',
    doctor: String(own.id),
    stand: 'no',
  })
  expect(closed.status(), 'closed, and the visit cannot take place').toBe(303)

  const mark = 'Time must change: phone the patient'
  await page.goto(dayPath('en', first))
  const row = visitRow(page, `${p.first} ${p.last}`)
  await openVisit(row)
  await expect(row.getByText(mark).first()).toBeVisible()
  await page.goto(at)
  await expect(page.getByRole('main').getByText(mark)).toBeVisible()

  const second = await moveTo(3)
  await page.goto(dayPath('en', second))
  await openVisit(visitRow(page, `${p.first} ${p.last}`))
  await expect(page.getByRole('main').getByText(mark)).toHaveCount(0)
  expect(booking(v.id)).toMatchObject({ closure_id: null, reference: v.reference })
  await patientReads(browser, v, p, second, first)
  await desk.close()
})

// ---------- Nothing chosen, taken meanwhile ----------

for (const script of [true, false]) {
  test.describe(script ? 'with script' : 'without script', () => {
    test.use({ javaScriptEnabled: script })

    test(`BA-158 (${script ? 'with' : 'without'} script): sent with no time, or with one taken meanwhile, the visit stays and the page says so`, async ({
      page,
    }) => {
      const v = await webVisit()
      await page.setViewportSize(PHONE_VIEW)
      await deskOn(page, 'en')
      await page.goto(`/en/staff/bookings/${String(v.id)}/time/`)
      const save = page.getByRole('button', { name: W.en.save, exact: true })
      await save.click()
      await expect(page.getByRole('alert')).toContainText(W.en.none)
      expect(booking(v.id).starts_at).toBe(v.startsAt)

      await monthButton(page, 'en', script ? 7 : 8).click()
      await page.locator('details[name] > summary').first().click()
      await page.locator('details[name][open] label').first().click()
      const slot = await page.locator('input[name="slot"]:checked').inputValue()
      const desk = await assistant()
      expect((await staffBooks(desk, slot)).status(), 'somebody else takes it').toBe(303)
      await desk.close()
      await save.click()
      await expect(page.getByRole('alert')).toContainText(W.en.taken)
      await expect(page.locator(`input[value="${slot}"]`)).toHaveCount(0)
      expect(booking(v.id).starts_at).toBe(v.startsAt)
    })
  })
}

// ---------- Who, and which visits ----------

test('BA-158: only a visit that is "booked" has the control; on any other a direct request is refused', async ({
  page,
}) => {
  const desk = await assistant()
  await page.setViewportSize(DESKTOP_VIEW)
  await deskOn(page, 'en')
  for (const state of ['arrived', 'in_exam', 'seen', 'no_show', 'cancelled'] as const) {
    const v = await webVisit()
    let startsAt = v.startsAt
    if (state === 'arrived' || state === 'in_exam' || state === 'seen') {
      onToday({ id: v.id, date: '', time: '', name: v.name, tel: v.tel })
      sql(
        `UPDATE booking SET visit_state = '${state}', arrived_at = unixepoch() WHERE id = ${String(v.id)}`,
      )
    } else if (state === 'no_show') {
      sql(`UPDATE booking SET visit_state = 'no_show' WHERE id = ${String(v.id)}`)
    } else sql(`UPDATE booking SET status = 'cancelled' WHERE id = ${String(v.id)}`)
    startsAt = Number(booking(v.id).starts_at)

    await page.goto(dayPath('en', startsAt))
    // A cancelled visit may stand in the list or not; where it does, it has no such control.
    if (state !== 'cancelled') await openVisit(visitRow(page, v.last))
    else await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(visitRow(page, v.last).locator('a', { hasText: W.en.move }), state).toHaveCount(0)
    const at = `/en/staff/bookings/${String(v.id)}/time/`
    await page.goto(at)
    await expect(page, state).toHaveURL(
      new RegExp(`/en/staff/day/${tehran(startsAt).slice(0, 10)}/`),
    )
    const slot = slotOf(v.startsAt + 7 * 86_400)
    expect((await desk.post(at, { doctor: '1', slot })).status(), state).toBe(409)
    expect(booking(v.id).starts_at, state).toBe(startsAt)
  }
  await desk.close()
})

test('BA-158: a doctor never has the control, and a direct request is refused', async ({
  page,
}) => {
  const v = await webVisit()
  await page.setViewportSize(DESKTOP_VIEW)
  await deskOn(page, 'en', SEEDED.doctor)
  await page.goto(dayPath('en', v.startsAt))
  const row = visitRow(page, v.last)
  await openVisit(row)
  await expect(row.locator('a', { hasText: W.en.move })).toHaveCount(0)
  const doc = await doctor()
  const at = `/en/staff/bookings/${String(v.id)}/time/`
  const got = await doc.get(at)
  expect([got.status(), got.headers().location]).toEqual([303, '/en/staff/'])
  const sent = await doc.post(at, { doctor: '1', slot: slotOf(v.startsAt + 7 * 86_400) })
  expect(sent.status()).toBe(403)
  expect(booking(v.id).starts_at).toBe(v.startsAt)
  await doc.close()
})

// ---------- The page at 320 px ----------

for (const lang of ['fa', 'en'] as const) {
  test(`DS-185 (${lang}, 320 px): the page, its refusal and the answer pass axe and do not scroll sideways`, async ({
    page,
  }) => {
    const v = await webVisit()
    await page.setViewportSize({ width: 320, height: 640 })
    await deskOn(page, lang)
    const sound = async (what: string) => {
      await settled(page)
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze()
      expect(
        violations.map((x) => `${x.id}: ${x.nodes.map((n) => n.target.join(' ')).join(', ')}`),
        what,
      ).toEqual([])
      expect(await sideways(page), `${what}: no sideways scroll`).toBeLessThanOrEqual(0)
    }
    await page.goto(`${W[lang].prefix}/staff/bookings/${String(v.id)}/time/`)
    await monthButton(page, lang, lang === 'fa' ? 9 : 10).click()
    await page.locator('details[name] > summary').first().click()
    await sound('the page with a day open')
    await page.getByRole('button', { name: W[lang].save, exact: true }).click()
    await expect(page.getByRole('alert')).toContainText(W[lang].none)
    await sound('refused')
    await page.locator('details[name] > summary').first().click()
    const label = page.locator('details[name][open] label').first()
    await label.click()
    await page.getByRole('button', { name: W[lang].save, exact: true }).click()
    await expect(page.getByRole('status').filter({ hasText: W[lang].done })).toBeVisible()
    await sound('moved')
  })
}
