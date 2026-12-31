// cr-11 SIT round 4: the patient's own booking pages (cr-11-T56): whom to see (R20d; BA-99,
// DS-106), the weeks and their list (R20f; BA-150, DS-162), two people in one booking (R67; BA-59),
// the optional group (R20e; BA-138) and the 45 days (BA-150). On a private seeded server with the
// real clock (cr11-patient-support.ts), so the optometrist's hours and the closed days set here are
// no other spec's.
import type { APIRequestContext, Page } from '@playwright/test'
import {
  desk,
  freeSlots,
  handBack,
  newChild,
  newPatient,
  post,
  signInPage,
  tehranDay,
  upcoming,
  weekday,
  type Patient,
} from './cr11-patient-support.js'
import { client, expect, test, type Site } from './cr11-switches-support.js'
import { clientAddress, mobile, sideways, word } from './cr8-support.js'

type Lang = 'fa' | 'en'
const PREFIX: Record<Lang, string> = { fa: '', en: '/en' }
const PHONE = { width: 360, height: 740 }
const DESKTOP = { width: 1280, height: 900 }
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

const W = {
  fa: {
    doctor: /^دکتر فردوسی/,
    optometrist: /^بینایی‌سنج/,
    other: 'مورد دیگر یا مطمئن نیستم',
  },
  en: {
    doctor: /^Dr Ferdousi/,
    optometrist: /^The optometrist/,
    other: 'Something else, or not sure',
  },
} as const

test.beforeEach(async ({ page }) => {
  test.setTimeout(300_000)
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

/** Extra weekly hours of a calendar, taken away by `away`. Doctor 3 is the seeded optometrist. */
function hours(site: Site, doctor: number, weekdays: number[], opens: string, closes: string) {
  const ids = weekdays.map((d, i) => {
    const id = 900_000 + doctor * 100 + d * 10 + i
    site.sql(
      `INSERT INTO doctor_hours (id, doctor_id, weekday, opens, closes, slot_minutes) VALUES (${String(id)}, ${String(doctor)}, '${DAYS[d] ?? ''}', '${opens}', '${closes}', 30)`,
    )
    return id
  })
  return () => site.sql(`DELETE FROM doctor_hours WHERE id IN (${ids.join(',')})`)
}

async function patient(site: Site): Promise<Patient> {
  const office = await desk(site)
  const made = await newPatient(site, office)
  await office.dispose()
  return made
}

async function toTimes(page: Page, lang: Lang, whom: 'doctor' | 'optometrist') {
  await page.goto(`${PREFIX[lang]}/portal/book/`)
  if (whom === 'optometrist') {
    await page.getByRole('radio', { name: W[lang].optometrist }).check()
  } else {
    await page.getByRole('radio', { name: W[lang].other }).check()
  }
  await page.locator('main form button[type="submit"]').click()
}

/** The radios of the times, of every week. */
const slotValues = async (page: Page) =>
  page
    .locator('main input[type="radio"][name="slot"]')
    .evaluateAll((all) => all.map((i) => (i as HTMLInputElement).value))

/** Chooses one time of the week list by its value, going to its week first. */
async function choose(page: Page, value: string) {
  const radio = page.locator(`main input[name="slot"][value="${value}"]`)
  for (let i = 0; i < 8 && !(await radio.locator('..').isVisible()); i += 1) {
    await page.locator('main [data-pager="next"]:visible').click()
  }
  await radio.locator('..').click()
  await expect(radio).toBeChecked()
}

const bookChosen = async (page: Page) => {
  await page.locator('main form[data-weeks] button[type="submit"]').click()
  await expect(page).toHaveURL(/\/portal\/book\/done\/$/)
}

/** A Saturday, a day of Dr Ferdousi's, a week or more ahead. */
function saturday(after = 7): string {
  for (let d = after; d < after + 7; d += 1) {
    if (weekday(tehranDay(d)) === 6) return tehranDay(d)
  }
  throw new Error('no Saturday in seven days')
}

for (const [lang, viewport] of [
  ['fa', PHONE],
  ['en', DESKTOP],
] as const) {
  test(`BA-99, DS-106: Dr Ferdousi is chosen at first; each choice shows only its own times, the optometrist asks no reason, and 16:00 can be booked with each (${lang}, ${String(viewport.width)})`, async ({
    page,
    site,
  }) => {
    const away = hours(site, 3, [6], '16:00', '18:00')
    let made = 0
    try {
      const p = await patient(site)
      made = p.id
      // A Saturday of its own: both languages share the worker's server.
      const date = saturday(lang === 'fa' ? 7 : 14)
      await page.setViewportSize(viewport)
      await signInPage(page, p, lang)

      await page.goto(`${PREFIX[lang]}/portal/book/`)
      const doctor = page.getByRole('radio', { name: W[lang].doctor })
      const optometrist = page.getByRole('radio', { name: W[lang].optometrist })
      await expect(doctor).toBeChecked()
      await expect(optometrist).not.toBeChecked()
      // Both uses are read without opening anything.
      for (const radio of [doctor, optometrist]) {
        await expect(radio.locator('..').locator('small')).toBeVisible()
      }
      expect(await sideways(page)).toBe(0)

      await toTimes(page, lang, 'doctor')
      const main = page.getByRole('main')
      await expect(main).toContainText(lang === 'en' ? 'with Dr Ahmadali Ferdousi' : 'دکتر احمدعلی')
      const theirs = await slotValues(page)
      // Dr Ferdousi's afternoons only: nothing of the optometrist's mornings.
      expect(theirs.length).toBeGreaterThan(0)
      expect(theirs.filter((v) => v.slice(11) < '16:00')).toEqual([])
      expect(theirs).toContain(`${date}T16:00`)
      await choose(page, `${date}T16:00`)
      await bookChosen(page)

      await toTimes(page, lang, 'optometrist')
      await expect(page.locator('input[name="reason"]')).toHaveCount(0)
      const own = await slotValues(page)
      expect(own.length).toBeGreaterThan(0)
      // The seeded mornings (Sunday, Tuesday) and the Saturday added here, nothing else.
      expect([...new Set(own.map((v) => weekday(v.slice(0, 10))))].sort()).toEqual([0, 2, 6])
      expect(own.filter((v) => weekday(v.slice(0, 10)) === 6 && v.slice(11) >= '18:00')).toEqual([])
      await choose(page, `${date}T16:00`)
      await bookChosen(page)
      await expect(main).toContainText(
        lang === 'en' ? /optometrist/i : /بینایی|اپتومتریست|optometrist/,
      )

      const rows = upcoming(site, p.id)
      expect(rows.map((r) => [r.slot, r.doctor_id, r.reason === 'routine'])).toEqual([
        [`${date}T16:00`, expect.any(Number), expect.any(Boolean)],
        [`${date}T16:00`, expect.any(Number), expect.any(Boolean)],
      ])
      expect(rows.map((r) => Number(r.doctor_id)).sort()).toEqual([1, 3])
      expect(rows.find((r) => Number(r.doctor_id) === 3)?.reason).toBe('routine')
      handBack(site)
    } finally {
      site.sql(`DELETE FROM booking WHERE patient_id = ${String(made)}`)
      away()
    }
  })
}

test('bug cr-11-sit4-functional-2-02, BA-99, R20d: with no optometrist hours the choice stays, shows the office number and the way to ask to be called, and no time (en)', async ({
  page,
  site,
}) => {
  const kept = site.sql('SELECT * FROM doctor_hours WHERE doctor_id = 3')
  site.sql('DELETE FROM doctor_hours WHERE doctor_id = 3')
  try {
    const p = await patient(site)
    await signInPage(page, p, 'en')
    await toTimes(page, 'en', 'optometrist')
    const main = page.getByRole('main')
    await expect(page.getByRole('radio', { name: W.en.optometrist })).toBeVisible()
    await expect(main.locator('input[name="slot"]')).toHaveCount(0)
    await expect(main.locator('a[href^="tel:"]').first()).toBeVisible()
    await expect(main.locator('a[href*="/request/"]')).toBeVisible()
  } finally {
    for (const row of kept) {
      const names = Object.keys(row)
      const values = names.map((n) => {
        const v = row[n]
        return typeof v === 'string' ? `'${v}'` : typeof v === 'number' ? String(v) : 'NULL'
      })
      site.sql(`INSERT INTO doctor_hours (${names.join(',')}) VALUES (${values.join(',')})`)
    }
  }
})

/** Closes a day for the office and fills another with visits entered by phone. */
async function closeAndFill(site: Site, office: APIRequestContext) {
  const first = saturday()
  const at = Date.parse(`${first}T12:00:00Z`)
  const plus = (days: number) => new Date(at + days * 86_400_000).toISOString().slice(0, 10)
  const closed = plus(2)
  const full = plus(4)
  const answer = await post(office, '/staff/closures/', {
    date: closed,
    to_date: closed,
    span: 'day',
    doctor: '',
  })
  expect(answer.status(), 'the day is closed').toBe(303)
  const free = freeSlots(await (await office.get('/booking/')).text()).filter((v) =>
    v.startsWith(full),
  )
  expect(free.length, 'times to fill').toBeGreaterThan(0)
  for (const slot of free) {
    const booked = await post(office, '/staff/bookings/', {
      slot,
      name: `Full ${word()}`,
      tel: mobile(),
      child: 'no',
      reason: 'orbit',
    })
    expect(booked.status(), slot).toBe(303)
  }
  return {
    closed,
    full,
    async undo() {
      const id = site.sql(`SELECT MAX(id) AS id FROM closure`)[0]?.id
      await post(office, `/staff/closures/${String(id)}/reopen/`)
      site.sql(`DELETE FROM booking WHERE name LIKE 'Full %'`)
    },
  }
}

for (const javaScriptEnabled of [true, false]) {
  test.describe(javaScriptEnabled ? 'with script' : 'without script', () => {
    test.use({ javaScriptEnabled })

    test(`BA-150, DS-162: from the list of weeks the last week with free times is reached in two presses by keyboard; a full and a closed day say so and cannot be chosen (320 px, ${javaScriptEnabled ? 'script' : 'no script'})`, async ({
      page,
      site,
    }) => {
      const office = await desk(site)
      const p = await newPatient(site, office)
      const days = await closeAndFill(site, office)
      try {
        await page.setViewportSize({ width: 320, height: 700 })
        await signInPage(page, p, 'en')
        await toTimes(page, 'en', 'doctor')

        const list = page.locator('main details').filter({ hasText: 'Go to another date' })
        const control = list.locator('summary')
        const controlBox = await control.boundingBox()
        expect(controlBox?.height ?? 0).toBeGreaterThanOrEqual(44)
        const links = list.getByRole('link')
        await expect(links.first()).toBeHidden()
        await control.press('Enter')
        await expect(links.first()).toBeVisible()
        expect(await list.getByRole('heading', { level: 3 }).count()).toBeGreaterThanOrEqual(6)
        expect(await links.count()).toBeGreaterThanOrEqual(8)
        for (const link of await links.all()) {
          expect((await link.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
        }
        // Full and closed days are told apart in words, and neither is a link.
        const cells = list.getByRole('listitem').filter({ hasNot: page.getByRole('heading') })
        await expect(cells.filter({ hasText: 'No open time' })).toHaveCount(1)
        await expect(cells.filter({ hasText: 'No open time' }).getByRole('link')).toHaveCount(0)
        const closed = cells.filter({ hasText: 'Closed' })
        await expect(closed).toHaveCount(1)
        await expect(closed).toContainText('The office is closed on this day.')
        await expect(closed.getByRole('link')).toHaveCount(0)
        expect(await sideways(page)).toBe(0)

        // The last day said is within the 45 days and is the last day listed.
        const end = list.getByText(/You can book online up to/)
        await expect(end).toBeVisible()
        await expect(end).toContainText(/call|phone/i)
        const offered = (await slotValues(page)).map((v) => v.slice(0, 10)).sort()
        const last = offered.at(-1) ?? ''
        expect(last <= tehranDay(45), last).toBe(true)
        expect(last >= tehranDay(39), last).toBe(true)
        await expect(end).toContainText(
          new Intl.DateTimeFormat('en-GB', {
            day: 'numeric',
            month: 'long',
            timeZone: 'UTC',
          }).format(new Date(`${last}T12:00:00Z`)),
        )

        if (javaScriptEnabled) {
          await page.keyboard.press('Escape')
          await expect(links.first()).toBeHidden()
          await expect(control).toBeFocused()
          await control.press('Enter')
        }
        // Second press: the last day with a free time.
        await links.last().press('Enter')
        const target = page.locator(`main input[name="slot"][value^="${last}T"]`).first()
        await expect(target.locator('..')).toBeVisible()
        if (javaScriptEnabled) {
          // Focus is on the chosen week's heading, and the list closed itself.
          await expect(page.locator(':focus')).toHaveText(/Week of/)
          await expect(links.first()).toBeHidden()
        }
        // A time of that week can be taken.
        await target.locator('..').click()
        await bookChosen(page)
        expect(upcoming(site, p.id).map((r) => String(r.slot).slice(0, 10))).toEqual([last])
        handBack(site)
      } finally {
        await days.undo()
        await office.dispose()
      }
    })

    test(`BA-138, R20e: the required questions come first, the optional one is in a closed group that opens by keyboard, and a visit is booked without opening it (${javaScriptEnabled ? 'script' : 'no script'})`, async ({
      page,
      site,
    }) => {
      const p = await patient(site)
      await page.setViewportSize(PHONE)
      await signInPage(page, p, 'en')
      await page.goto('/en/portal/book/')
      const group = page.locator('main details').filter({ hasText: 'optional' })
      const inside = group.getByRole('radio', { name: 'Yes', exact: true })
      await expect(inside).toBeHidden()
      // In the page's order: who, whom, reason, the group, the button.
      const order = await page
        .locator('main form.form')
        .locator(
          'input[name="who"], input[name="whom"], input[name="reason"], input[name="op"], button[type="submit"]',
        )
        .evaluateAll((all) => [...new Set(all.map((e) => e.getAttribute('name') ?? 'button'))])
      expect(order).toEqual(['who', 'whom', 'reason', 'op', 'button'])
      await group.locator('summary').press('Enter')
      await expect(inside).toBeVisible()
      await inside.check()
      // Refused for the reason alone: what was entered is kept and its group stands open.
      await page.locator('main form.form button[type="submit"]').click()
      await expect(page.getByRole('alert')).toContainText('reason')
      await expect(inside).toBeVisible()
      await expect(inside).toBeChecked()
      // A new page: the group closed, and not needed.
      await toTimes(page, 'en', 'doctor')
      await expect(page.getByRole('heading', { level: 1 })).toContainText(p.last)
    })

    test(`BA-59, R67, BA-150: two people each take a time of their own, the same time for both is refused and keeps both choices (${javaScriptEnabled ? 'script' : 'no script'})`, async ({
      page,
      site,
    }) => {
      const office = await desk(site)
      const p = await newPatient(site, office)
      const child = await newChild(site, office, p)
      await office.dispose()
      await page.setViewportSize(PHONE)
      await signInPage(page, p, 'en')
      await page.goto('/en/portal/book/')
      for (const last of [p.last, child.last]) {
        await page.getByRole('checkbox', { name: new RegExp(last) }).check()
      }
      await page.getByRole('radio', { name: W.en.other }).check()
      await page.locator('main form.form button[type="submit"]').click()

      const mine = page.getByRole('combobox', { name: new RegExp(p.last) })
      const theirs = page.getByRole('combobox', { name: new RegExp(child.last) })
      const values = await mine
        .locator('option')
        .evaluateAll((all) =>
          all.map((o) => (o as HTMLOptionElement).value).filter((v) => v !== ''),
        )
      // The last day of the period is there to be chosen from the page as it opens.
      const last = values.at(-1) ?? ''
      expect(last.slice(0, 10) >= tehranDay(39)).toBe(true)
      const send = page.locator('main form:has(select) button[type="submit"]')
      await mine.selectOption(last)
      await theirs.selectOption(last)
      await send.click()
      await expect(page.getByRole('alert')).toBeVisible()
      await expect(mine).toHaveValue(last)
      await expect(theirs).toHaveValue(last)
      expect(upcoming(site, p.id)).toHaveLength(0)
      expect(upcoming(site, child.id)).toHaveLength(0)

      // Two times days apart.
      const other = values[0] ?? ''
      await theirs.selectOption(other)
      await send.click()
      await expect(page).toHaveURL(/\/portal\/book\/done\/$/)
      expect(upcoming(site, p.id).map((r) => r.slot)).toEqual([last])
      expect(upcoming(site, child.id).map((r) => r.slot)).toEqual([other])
      await expect(page.getByRole('main')).toContainText(p.last)
      await expect(page.getByRole('main')).toContainText(child.last)
      handBack(site)
    })
  })
}

test('BA-150: a patient books on day 45 and is refused on day 46, sent directly', async ({
  site,
}) => {
  const [in45, in46] = [tehranDay(45), tehranDay(46)]
  // The optometrist works on both weekdays here, so only the 45 days decide.
  const away = hours(site, 3, [weekday(in45), weekday(in46)], '20:00', '21:00')
  try {
    const office = await desk(site)
    const p = await newPatient(site, office)
    await office.dispose()
    const own = await client(site)
    const signIn = await own.post('/sign-in/', {
      form: { user: p.number, pass: p.password },
      maxRedirects: 0,
    })
    expect(signIn.status()).toBe(303)
    const send = async (slot: string) => {
      const step = await (
        await post(own, '/en/portal/book/', { who: String(p.id), whom: 'optometrist' })
      ).text()
      const token = /name="form_token" value="([^"]+)"/.exec(step)?.[1] ?? ''
      return post(own, '/en/portal/book/confirm/', {
        form_token: token,
        who: String(p.id),
        whom: 'optometrist',
        slot,
      })
    }
    const refused = await send(`${in46}T20:00`)
    expect([409, 422]).toContain(refused.status())
    expect(upcoming(site, p.id)).toHaveLength(0)
    expect((await send(`${in45}T20:00`)).status()).toBe(303)
    expect(upcoming(site, p.id).map((r) => r.slot)).toEqual([`${in45}T20:00`])
    site.sql(`DELETE FROM booking WHERE patient_id = ${String(p.id)}`)
    await own.dispose()
  } finally {
    away()
  }
})
