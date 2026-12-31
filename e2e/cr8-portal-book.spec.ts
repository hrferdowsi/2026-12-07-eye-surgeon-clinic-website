// cr-8-T37 part 2: booking in the portal for one and two people (cr-8-T28; BA-59, BA-65, DS-66,
// DS-72), the question after a seen visit (BA-87), the latest shared line and "my records" (BA-71,
// DS-82), and the parts of BA-66, BA-67 and BA-78 that needed the screens of cr-8-T35.
// Every test makes its own records, logins and bookings. A booking made online gives back its
// place under the daily ceiling at once (handBackWebPlaces).
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  Actor,
  BASE,
  SEEDED,
  SEED_PASSWORD,
  VIEWS,
  admin,
  assistant,
  clientAddress,
  doctor,
  handBackWebPlaces,
  mobile,
  newPatient,
  newStaff,
  officeBooking,
  patientWithLogin,
  q,
  sideways,
  sql,
  uiSignIn,
  word,
  settled,
} from './cr8-support.js'

test.use({ baseURL: BASE, locale: 'fa' })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

const WORDS = [
  { prefix: '', lang: 'fa' },
  { prefix: '/en', lang: 'en' },
]

/** A patient signed in by the server, with a child linked to their login. */
async function family() {
  const desk = await assistant()
  const parent = await patientWithLogin(desk)
  const child = await newPatient(desk)
  const linked = await desk.post(`/staff/patients/${String(child.id)}/links/`, {
    op: 'add',
    login: parent.number,
    rel: 'child',
  })
  expect(linked.status(), 'the child is linked').toBe(303)
  await desk.close()
  return { parent, child }
}

const upcoming = (patient: number) =>
  sql(
    `SELECT id, starts_at, ends_at, doctor_id, name, phone FROM booking WHERE patient_id = ${String(patient)} AND status = 'booked' ORDER BY starts_at`,
  )

/** Step 1 of the booking: who (by last name), "something else", continue. */
async function chooseWho(page: Page, prefix: string, who: string[], all: string[]) {
  await page.goto(`${prefix}/portal/book/`)
  // DS-72: the portal never asks for a name or a phone again.
  await expect(
    page.getByRole('main').locator('input[name="name"], input[name="tel"], input[type="tel"]'),
  ).toHaveCount(0)
  for (const last of all) {
    await page.getByRole('checkbox', { name: new RegExp(last) }).setChecked(who.includes(last))
  }
  await page.locator('input[name="reason"][value="other"]').check()
  await page.locator('form.form button[type="submit"]').click()
}

const TAKEN = /was taken a moment ago|چند لحظه پیش گرفته شد/

/** Presses the one-button offer of step 2 until the visit is made: another test may take the
 *  offered time first, and the page then offers the next one. Each press waits for its own answer
 *  and the next follows at once, so the offer pressed is never older than that answer. */
async function takeOffer(page: Page, press = (offer: Locator) => offer.click()) {
  const done = /\/portal\/book\/done\/$/
  const offer = page.locator('form.pnext button[type="submit"]')
  const token = page.locator('form.pnext input[name="form_token"]')
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const sent = await token.inputValue()
    // The portal's bookings count towards the daily ceiling that every spec shares (R26a).
    handBackWebPlaces()
    await press(offer)
    // The answer has come when the form that was pressed is gone: the confirmation is open, or
    // this step is drawn again with a new form token.
    await expect(page.locator(`form.pnext input[name="form_token"][value="${sent}"]`)).toHaveCount(
      0,
    )
    if (page.url().endsWith('/portal/book/done/')) break
    // Only a taken time is worth another press; any other refusal fails here.
    await expect(page.getByRole('alert')).toContainText(TAKEN)
  }
  await expect(page).toHaveURL(done)
  handBackWebPlaces()
}

for (const view of VIEWS) {
  for (const w of WORDS) {
    test(`BA-59, BA-65, DS-66, DS-72: two people are booked in one go, in times in a row with one doctor, and each sees their own visit (${w.lang}, ${view.name})`, async ({
      page,
    }) => {
      const { parent, child } = await family()
      await parent.actor.close()
      await page.setViewportSize(view.viewport)
      await uiSignIn(page, parent.number, parent.password, w.prefix)
      await chooseWho(page, w.prefix, [parent.last, child.last], [parent.last, child.last])
      const main = page.getByRole('main')
      // A choice for each person, beside the one button for the pair.
      await expect(main.getByRole('combobox')).toHaveCount(2)
      expect(await sideways(page)).toBe(0)
      await takeOffer(page)

      const [a] = upcoming(parent.id)
      const [b] = upcoming(child.id)
      expect(upcoming(parent.id)).toHaveLength(1)
      expect(upcoming(child.id)).toHaveLength(1)
      expect(a?.doctor_id).toBe(b?.doctor_id)
      const [first, second] = [a, b].sort((x, y) => Number(x?.starts_at) - Number(y?.starts_at))
      expect(second?.starts_at, 'the two times are adjacent').toBe(first?.ends_at)
      // The office's facts: each visit carries the record's name and a number to reach them.
      expect(String(a?.name)).toContain(parent.last)
      expect(String(b?.name)).toContain(child.last)

      await expect(main).toContainText(parent.last)
      await expect(main).toContainText(child.last)
      await expect(main).not.toContainText(/keep this page|این صفحه را نگه دارید/i)
      expect(await sideways(page)).toBe(0)

      await page.goto(`${w.prefix}/portal/visits/`)
      await expect(page.locator('ol.rows li')).toHaveCount(1)
      await page.getByRole('button', { name: new RegExp(child.last) }).click()
      await expect(page.getByRole('heading', { level: 1 })).toContainText(child.last)
      await expect(page.locator('ol.rows li')).toHaveCount(1)
      await expect(page.locator('ol.rows li button')).toBeVisible()
    })
  }
}

for (const javaScriptEnabled of [true, false]) {
  test.describe(javaScriptEnabled ? 'with script' : 'without script', () => {
    test.use({ javaScriptEnabled })

    test(`BA-65: one person books the nearest time without typing a name or phone; nobody else is offered it, and it can be cancelled (${javaScriptEnabled ? 'script' : 'no script'})`, async ({
      page,
    }) => {
      const desk = await assistant()
      const p = await patientWithLogin(desk)
      await Promise.all([desk.close(), p.actor.close()])
      await uiSignIn(page, p.number, p.password, '/en')
      await chooseWho(page, '/en', [p.last], [p.last])
      await takeOffer(page)
      const [visit] = upcoming(p.id)
      expect(upcoming(p.id)).toHaveLength(1)
      const main = page.getByRole('main')
      await expect(main).toContainText('is booked')
      await expect(main).toContainText('Dr ')

      const [slot] = sql(
        `SELECT strftime('%Y-%m-%dT%H:%M', starts_at + 12600, 'unixepoch') AS s FROM booking WHERE id = ${String(visit?.id)}`,
      )
      const guest = await Actor.make()
      const offered = await (await guest.get('/en/booking/')).text()
      const free = new RegExp(`<input(?![^>]*disabled)[^>]*value="${String(slot?.s)}"`)
      expect(offered).not.toMatch(free)
      await guest.close()

      await page.goto('/en/portal/visits/')
      await page.getByRole('button', { name: 'Cancel this visit' }).click()
      await page.getByRole('button', { name: 'Cancel the visit', exact: true }).click()
      await expect(page.getByRole('main')).toContainText('No visit is booked.')
    })
  })
}

test('BA-59: a third upcoming visit for the child is refused and names the child; the mother can still book for herself', async ({
  page,
}) => {
  const { parent, child } = await family()
  await parent.actor.close()
  await uiSignIn(page, parent.number, parent.password, '/en')
  const both = [parent.last, child.last]
  for (let i = 0; i < 2; i += 1) {
    await chooseWho(page, '/en', [child.last], both)
    await takeOffer(page)
  }
  await chooseWho(page, '/en', [child.last], both)
  handBackWebPlaces()
  await page.locator('form.pnext button[type="submit"]').click()
  await expect(page.getByRole('alert')).toContainText('already has two upcoming visits')
  await expect(page.getByRole('alert')).toContainText(child.last)
  expect(upcoming(child.id)).toHaveLength(2)

  await chooseWho(page, '/en', [parent.last], both)
  await takeOffer(page)
  expect(upcoming(parent.id)).toHaveLength(1)
})

test('BA-59, R25 c: the offered time is taken before it is pressed; the page says so, offers another and books that one', async ({
  page,
}) => {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  await p.actor.close()
  await uiSignIn(page, p.number, p.password, '/en')
  await chooseWho(page, '/en', [p.last], [p.last])
  const offered = await page.locator('form.pnext button[type="submit"]').getAttribute('value')
  const other = await desk.send('/staff/bookings/', {
    csrf: await desk.csrf(),
    slot: offered ?? '',
    name: `Sample ${word()}`,
    tel: mobile(),
    child: 'no',
    reason: 'orbit',
  })
  // 409: another test took it first, which is the same to this page.
  expect([303, 409]).toContain(other.status())
  await desk.close()

  await takeOffer(page)
  expect(upcoming(p.id)).toHaveLength(1)
  const [visit] = sql(
    `SELECT strftime('%Y-%m-%dT%H:%M', starts_at + 12600, 'unixepoch') AS s FROM booking WHERE patient_id = ${String(p.id)}`,
  )
  expect(visit?.s).not.toBe(offered)
})

test('BA-59: by direct request two people cannot share one time, and a third record cannot be booked', async () => {
  const { parent, child } = await family()
  const desk = await assistant()
  const stranger = await newPatient(desk)
  await desk.close()
  const csrf = await parent.actor.csrf()
  const send = (who: number[], slots: string[]) => {
    const form = new URLSearchParams({ csrf, reason: 'other' })
    for (const id of who) form.append('who', String(id))
    for (const slot of slots) form.append('slot', slot)
    return parent.actor.http.post('/en/portal/book/confirm/', {
      data: form.toString(),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      maxRedirects: 0,
    })
  }
  const same = await send([parent.id, child.id], ['2027-01-19T16:00', '2027-01-19T16:00'])
  expect(same.status()).toBe(422)
  expect((await send([stranger.id], ['2027-01-19T16:00'])).status()).toBe(404)
  for (const id of [parent.id, child.id, stranger.id]) expect(upcoming(id)).toHaveLength(0)
  await parent.actor.close()
})

// ---------------------------------------------------------------- the question after a visit

/** A visit of `patient` marked seen `daysAgo` days before the server's fixed clock. */
async function seenVisit(patient: number, daysAgo: number): Promise<number> {
  const b = await officeBooking()
  // Each booking has its own second, so the one-booking-per-time index holds.
  const at = Date.parse('2026-12-12T07:00:00+03:30') / 1000 - daysAgo * 86_400 - (b.id % 3000)
  sql(
    `UPDATE booking SET patient_id = ${String(patient)}, starts_at = ${String(at)}, ends_at = ${String(at + 900)}, visit_state = 'seen', arrived_at = ${String(at)}, seen_at = ${String(at + 900)} WHERE id = ${String(b.id)}`,
  )
  return b.id
}

const answers = (booking: number) =>
  sql(`SELECT answer, comment FROM satisfaction WHERE booking_id = ${String(booking)}`)

test('BA-87: the question is asked for 14 days; a 301-character comment is 422; one answer only; no public page shows it', async () => {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  const old = await patientWithLogin(desk)
  await desk.close()
  const asked = /name="booking" value="(\d+)"/
  const home = async (a: Actor) => (await a.get('/en/portal/')).text()

  await seenVisit(old.id, 15)
  expect(await home(old.actor)).not.toContain('How was your visit')

  const booking = await seenVisit(p.id, 13)
  expect(asked.exec(await home(p.actor))?.[1]).toBe(String(booking))
  const send = (form: Record<string, string>) =>
    p.actor.post('/en/portal/satisfaction/', { booking: String(booking), ...form })
  expect((await send({ answer: 'good', comment: 'a'.repeat(301) })).status()).toBe(422)
  expect((await send({ comment: 'no answer' })).status()).toBe(422)
  expect(answers(booking)).toEqual([])

  const comment = `Comment ${word()} ${'a'.repeat(300)}`.slice(0, 300)
  expect((await send({ answer: 'poor', comment })).status()).toBe(303)
  expect((await send({ answer: 'good' })).status(), 'a second answer').toBe(409)
  expect(answers(booking)).toEqual([{ answer: 'poor', comment }])
  expect(await home(p.actor)).not.toContain('How was your visit')

  const other = await old.actor.post('/en/portal/satisfaction/', {
    booking: String(booking),
    answer: 'good',
  })
  expect(other.status(), 'another patient').toBe(404)

  const guest = await Actor.make()
  for (const path of ['/en/', '/en/office/', '/en/booking/']) {
    expect(await (await guest.get(path)).text(), path).not.toContain(comment.slice(0, 16))
  }
  await Promise.all([guest.close(), p.actor.close(), old.actor.close()])
})

// ---------------------------------------------------------------- shared entries, notes

const noteId = (text: string) => Number(sql(`SELECT id FROM note WHERE text = ${q(text)}`)[0]?.id)

for (const view of VIEWS) {
  test(`BA-71, DS-82: a shared entry shows on the home's latest line and under the record, for the guardian too, and goes when the share is withdrawn, ${view.name}`, async ({
    page,
  }) => {
    const { parent, child } = await family()
    await parent.actor.close()
    const doc = await doctor()
    const text = `Shared ${word()} ${word()}`
    const care = `/en/staff/patients/${String(child.id)}/care/`
    expect((await doc.post(care, { text })).status()).toBe(303)
    const id = noteId(text)

    await page.setViewportSize(view.viewport)
    await uiSignIn(page, parent.number, parent.password, '/en')
    await page.getByRole('button', { name: new RegExp(child.last) }).click()
    const main = page.getByRole('main')
    await expect(main).toContainText(`Open record: Sample ${child.last}`)
    await expect(main).not.toContainText('Latest:')

    expect((await doc.post(`/en/staff/notes/${String(id)}/share/`)).status()).toBe(303)
    await page.reload()
    const card = page.getByRole('region', { name: 'Messages and medical record' })
    await expect(card).toContainText('Latest:')
    await expect(card).toContainText('2026')
    await card.getByRole('link', { name: 'See everything and write to the office' }).click()
    const shared = page.getByRole('region', { name: /what the doctor wrote for you/ })
    await expect(shared.getByRole('listitem')).toContainText(text)
    await expect(shared.getByRole('listitem')).toContainText('12 December')
    await expect(shared.getByRole('listitem')).toContainText('Dr ')
    await expect(shared.getByRole('textbox')).toHaveCount(0)
    expect(await sideways(page)).toBe(0)

    expect((await doc.post(`/en/staff/notes/${String(id)}/unshare/`)).status()).toBe(303)
    await page.reload()
    await expect(main).not.toContainText(text)
    await doc.close()
  })
}

test('BA-66: an allergies note raises the alert at the top of the record', async ({ page }) => {
  const desk = await assistant()
  const p = await newPatient(desk)
  await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, '/en')
  await expect(page).toHaveURL(/\/en\/staff\//)
  await page.goto(`/en/staff/patients/${String(p.id)}/`)
  await expect(page.getByRole('heading', { level: 1 })).toContainText(p.last)
  const alert = page.getByRole('main').getByText(/allerg/i)
  await expect(alert).toHaveCount(0)
  const added = await desk.post(`/en/staff/patients/${String(p.id)}/care/`, {
    heading: 'allergies',
    text: `Penicillin ${word()}`,
  })
  expect(added.status()).toBe(303)
  await page.reload()
  await expect(alert.first()).toBeVisible()
  await desk.close()
})

test('BA-67: a private note is not found by the record search and is on no page of another doctor or the assistant', async () => {
  const desk = await assistant()
  const author = await newStaff('doctor')
  const second = await newStaff('doctor')
  const boss = await admin()
  const p = await newPatient(desk)
  const secret = `Secret${word()}`
  const path = `/en/staff/patients/${String(p.id)}/private/`
  expect((await author.actor.post(path, { text: secret })).status()).toBe(303)
  expect(await (await author.actor.get(path)).text()).toContain(secret)
  expect(await (await boss.get(path)).text()).toContain(secret)
  for (const who of [desk, second.actor]) {
    const record = `/en/staff/patients/${String(p.id)}/"`
    // The search does find the record by name, so its silence about the note means something.
    expect(await (await who.post('/en/staff/find/', { q: p.last })).text()).toContain(record)
    const found = await who.post('/en/staff/find/', { q: secret })
    expect(found.status()).toBe(200)
    expect(await found.text()).not.toContain(record)
    for (const page of ['', 'private/', 'care/']) {
      const answer = await who.get(`/en/staff/patients/${String(p.id)}/${page}`)
      expect(await answer.text(), page).not.toContain(secret)
    }
  }
  await Promise.all([desk, author.actor, second.actor, boss].map((a) => a.close()))
})

// ---------------------------------------------------------------- BA-78 on the new pages

for (const prefix of ['', '/en']) {
  test(`BA-78: the booking steps, the confirmation and the record page pass axe and reflow at 320 px and 200% text, by keyboard (${prefix === '' ? 'fa' : 'en'})`, async ({
    page,
  }) => {
    const { parent, child } = await family()
    await parent.actor.close()
    await page.setViewportSize({ width: 320, height: 800 })
    await uiSignIn(page, parent.number, parent.password, prefix)

    const sound = async (where: string) => {
      await settled(page)
      const found = await new AxeBuilder({ page }).withTags(WCAG).analyze()
      expect(
        found.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join()}`),
        where,
      ).toEqual([])
      // Set through the CSSOM: the content security policy refuses an added style element.
      await page.evaluate(() => {
        document.documentElement.style.setProperty('font-size', '200%', 'important')
      })
      expect(await sideways(page), where).toBe(0)
      await page.evaluate(() => {
        document.documentElement.style.removeProperty('font-size')
      })
    }

    await page.goto(`${prefix}/portal/record/`)
    await expect(page.getByRole('heading', { level: 1 })).toContainText(parent.last)
    await sound('record')
    await page.goto(`${prefix}/portal/book/`)
    await sound('book, who')

    // Step 1 by keyboard alone: tick the child, choose the reason, continue.
    const tick = page.getByRole('checkbox', { name: new RegExp(child.last) })
    await tick.focus()
    await page.keyboard.press('Space')
    await expect(tick).toBeChecked()
    await page.locator('input[name="reason"][value="other"]').focus()
    await page.keyboard.press('Space')
    await page.locator('form.form button[type="submit"]').focus()
    await page.keyboard.press('Enter')
    const offer = page.locator('form.pnext button[type="submit"]')
    await expect(offer).toBeVisible()
    await sound('book, times for two')

    await takeOffer(page, async (button) => {
      await button.focus()
      expect(await button.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe('none')
      await page.keyboard.press('Enter')
    })
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
    await sound('book, done')
  })
}

test('BA-59: step 1 with nobody ticked says who is missing', async ({ page }) => {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  await Promise.all([desk.close(), p.actor.close()])
  await uiSignIn(page, p.number, p.password, '/en')
  await chooseWho(page, '/en', [], [p.last])
  await expect(page.getByRole('alert').first()).toContainText('Choose who the visit is for.')
})
