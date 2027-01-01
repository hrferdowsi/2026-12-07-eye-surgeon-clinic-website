// cr-11-T179, BA-167 (R2b; DS-202): the English spelling on English pages, walked on the Worker.
// The seed is the criterion's: patient A «آرمان تستی» with the spelling Arman Testi, patient B
// «سارا نادری» without one, and for each a booking linked to no record, A's with the spelling. A
// server and database of this worker's own (cr11-c18-support.ts): the two names are fixed, so no
// other spec's records may meet them.
import { expect, test as base, type BrowserContext, type Page } from '@playwright/test'
import { startOwn, staff, guest, STAFF, type Own } from './cr11-c18-support.js'
import { clientAddress, csrfIn, freeSlot, mobile, otpIn, tokenIn, word } from './cr8-support.js'
import { must } from './cr2-support.js'

const A = { first: 'آرمان', last: 'تستی', first_en: 'Arman', last_en: 'Testi' }
const B = { first: 'سارا', last: 'نادری', first_en: '', last_en: '' }
const A_FA = 'آرمان تستی'
const A_EN = 'Arman Testi'
const B_FA = 'سارا نادری'
/** The second record of A, for the merge page. */
const DOCTOR = 'doctor1@example.com'

interface Seeded {
  id: number
  number: string
  login: number
  tel: string
  booking: number
  date: string
  reference: string
  confirmation: string
  /** The public visitor who booked: its cookie shows the name on the confirmation. */
  cookies: Awaited<ReturnType<BrowserContext['cookies']>>
}

interface Seed {
  site: Own
  a: Seeded
  b: Seeded
  /** A second record with A's two names, for the merge. */
  twin: string
}

const csrfOf = async (http: Awaited<ReturnType<typeof staff>>) =>
  csrfIn(await (await http.get('/password/')).text())

async function person(site: Own, who: typeof A): Promise<Seeded> {
  const desk = await staff(site, STAFF.assistant)
  const tel = mobile()
  const made = await desk.post('/staff/patients/new/', {
    form: { csrf: await csrfOf(desk), ...who, tel, consent: 'on', anyway: 'yes', login: 'new' },
    maxRedirects: 0,
  })
  expect(made.status(), 'the new record').toBe(200)
  const otp = otpIn(await made.text())
  const record = must(
    site.sql(
      `SELECT p.id AS id, n.number AS number, l.id AS login FROM patient p JOIN issued_number n ON n.patient_id = p.id JOIN login l ON l.sign_in = n.number WHERE p.last_name = '${who.last}'`,
    )[0],
    'the record',
  )

  // The patient's own first password, and a change request for the office's list.
  const own = await guest(site)
  const signIn = await own.post('/sign-in/', {
    form: { user: otp.signIn, pass: otp.password },
    maxRedirects: 0,
  })
  expect(signIn.status(), 'the first sign-in').toBe(303)
  const password = `pw-${word()}-${word()}`
  const csrf = csrfIn(await (await own.get('/password/')).text())
  const saved = await own.post('/password/', {
    form: { csrf, new: password, again: password, agree: 'on' },
    maxRedirects: 0,
  })
  expect(saved.status(), 'the own password').toBe(303)
  const changed = await own.post('/en/portal/details/change/', {
    form: { csrf: await csrfOf(own), tel: mobile() },
    maxRedirects: 0,
  })
  expect(changed.status(), 'the change request').toBe(303)
  await own.dispose()

  // A booking without an account, with the record's number: it is linked to no record.
  const visitor = await guest(site)
  const form = await (await visitor.get('/booking/')).text()
  const booked = await visitor.post('/booking/', {
    form: {
      form_token: tokenIn(form),
      slot: freeSlot(form),
      ...who,
      tel,
      child: 'no',
      reason: 'orbit',
      consent: 'on',
    },
    maxRedirects: 0,
  })
  expect(booked.status(), 'the booking').toBe(303)
  const confirmation = must(booked.headers().location, 'the confirmation')
  const row = must(
    site.sql(`SELECT id, reference FROM booking WHERE last_name = '${who.last}'`)[0],
    'the booking',
  )
  const cookies = (await visitor.storageState()).cookies
  await visitor.dispose()

  const asked = await guest(site)
  const request = await (await asked.get('/request/')).text()
  const sent = await asked.post('/request/', {
    form: {
      form_token: tokenIn(request),
      ...who,
      tel,
      consent: 'on',
      whom: 'doctor',
      reason: 'orbit',
    },
    maxRedirects: 0,
  })
  expect(sent.status(), 'the call request').toBe(303)
  await asked.dispose()

  // A message to the patient, and one to the colleagues about the patient.
  const talk = await desk.post(`/staff/patients/${String(record.id)}/talk/`, {
    form: { csrf: await csrfOf(desk), text: 'Sample message.' },
    maxRedirects: 0,
  })
  expect(talk.status(), 'the message to the patient').toBe(303)
  const about = await desk.post('/staff/messages/', {
    form: {
      csrf: await csrfOf(desk),
      to: 'all',
      patient: String(record.id),
      text: 'Sample note to colleagues.',
    },
    maxRedirects: 0,
  })
  expect(about.status(), 'the message to colleagues').toBe(303)
  await desk.dispose()

  // Today, later in the day: the staff home and the day list show today's visits.
  const at = Date.parse('2026-12-12T18:00:00+03:30') / 1000 + (who === A ? 0 : 900)
  site.sql(
    `UPDATE booking SET starts_at = ${String(at)}, ends_at = ${String(at + 900)} WHERE id = ${String(row.id)}`,
  )
  return {
    id: Number(record.id),
    number: String(record.number),
    login: Number(record.login),
    tel,
    booking: Number(row.id),
    date: '2026-12-12',
    reference: String(row.reference),
    confirmation,
    cookies,
  }
}

const test = base.extend<object, { seed: Seed }>({
  seed: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const site = await startOwn()
      try {
        const a = await person(site, A)
        const b = await person(site, B)
        const desk = await staff(site, STAFF.assistant)
        const twin = await desk.post('/staff/patients/new/', {
          form: {
            csrf: await csrfOf(desk),
            ...A,
            tel: mobile(),
            consent: 'on',
            anyway: 'yes',
          },
          maxRedirects: 0,
        })
        expect(twin.status(), 'the second record').toBe(303)
        const row = must(
          site.sql(
            `SELECT n.number AS number FROM patient p JOIN issued_number n ON n.patient_id = p.id WHERE p.last_name = '${A.last}' AND p.id <> ${String(a.id)}`,
          )[0],
          'the second record',
        )
        await desk.dispose()
        await use({ site, a, b, twin: String(row.number) })
      } finally {
        await site.stop()
      }
    },
    { scope: 'worker', timeout: 300_000 },
  ],
  baseURL: async ({ seed }, use) => {
    await use(seed.site.base)
  },
})

/** Signs this browser in (the context's requests share its cookies). */
async function signIn(page: Page, seed: Seed, user: string) {
  await page.context().clearCookies()
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
  const answer = await page.context().request.post('/sign-in/', {
    form: { user, pass: seed.site.password },
    headers: { Origin: seed.site.base, 'X-Forwarded-For': clientAddress() },
    maxRedirects: 0,
  })
  expect(answer.status(), `sign-in of ${user}`).toBe(303)
}

/** What the page's main part shows, every closed part opened. `beside` is the typed names that
 *  stand as a second name: Persian text marked `lang="fa" dir="rtl"`. `outside` is the page's words
 *  without the blocks of likely records (groups), where both names are due (DS-161, DS-202). */
async function read(page: Page) {
  const main = page.getByRole('main')
  await expect(main).toBeVisible()
  return main.evaluate((el) => {
    for (const d of el.querySelectorAll('details')) d.open = true
    const clean = (s: string) => s.replace(/[\u2066-\u2069\u200e\u200f]/g, '').replace(/\s+/g, ' ')
    const text = clean((el as HTMLElement).innerText)
    let outside = text
    for (const group of el.querySelectorAll<HTMLElement>('[role="group"]'))
      outside = outside.replace(clean(group.innerText), ' ')
    return {
      text,
      outside,
      beside: [...el.querySelectorAll('bdi[lang="fa"][dir="rtl"]')].map((b) =>
        clean(b.textContent).trim(),
      ),
      titles: [...el.querySelectorAll<HTMLElement>('h1, h2, h3, a')].map((h) => clean(h.innerText)),
    }
  })
}

// One part of a name in each script; the two whole names side by side are due where both show.
const MIXED = /Arman\s+تستی|آرمان\s+Testi/

type Shown = Awaited<ReturnType<typeof read>>

function oneScript(shown: Shown, where: string) {
  expect(shown.text, `${where}: no name with one part in each script`).not.toMatch(MIXED)
  for (const title of shown.titles)
    expect(
      title.includes(A_EN) && title.includes(A_FA),
      `${where}: a heading or link holds both names (${title})`,
    ).toBe(false)
}

/** A is named in English alone; a block of likely records may hold both. */
function aAlone(shown: Shown, where: string) {
  expect(shown.text, where).toContain(A_EN)
  expect(shown.outside, `${where}: the typed name`).not.toContain(A_FA)
  oneScript(shown, where)
}

/** Both of A's names, the typed one marked as Persian beside the English one. */
function aBoth(shown: Shown, where: string) {
  expect(shown.text, where).toContain(A_EN)
  expect(shown.beside, `${where}: the typed name beside`).toContain(A_FA)
  oneScript(shown, where)
}

const count = (text: string, part: string) => text.split(part).length - 1

/** B by the typed name, and never a second time beside itself. */
function bTyped(shown: Shown, where: string) {
  expect(shown.text, where).toContain(B_FA)
  expect(shown.beside, `${where}: B is not repeated beside`).not.toContain(B_FA)
}

async function open(page: Page, path: string): Promise<Shown> {
  const answer = await page.goto(path)
  expect(answer?.status(), path).toBe(200)
  return read(page)
}

test('BA-167: the public check page, the confirmation and its printed sheet', async ({
  page,
  seed,
}) => {
  for (const [who, name] of [
    [seed.a, A_EN],
    [seed.b, B_FA],
  ] as const) {
    await page.context().clearCookies()
    await page.context().addCookies(who.cookies)
    for (const lang of ['', '/en']) {
      const want = lang === '' && who === seed.a ? A_FA : name
      const done = await open(page, `${lang}${who.confirmation}`)
      expect(done.text, `${lang}/booking/done/`).toContain(want)
      oneScript(done, `${lang}/booking/done/`)
      await page.emulateMedia({ media: 'print' })
      const sheet = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
      await page.emulateMedia({ media: 'screen' })
      expect(sheet, `${lang} printed sheet`).toContain(want)
      expect(sheet, `${lang} printed sheet`).not.toMatch(MIXED)
      if (lang === '/en' && who === seed.a)
        for (const text of [done.text, sheet]) expect(text).not.toContain(A_FA)

      await page.goto(`${lang}/check/`)
      await page.locator('input[name="ref"]').fill(who.reference)
      await page.locator('input[name="tel"]').fill(who.tel)
      await page.getByRole('main').locator('form button[type="submit"]').first().click()
      await expect(page.locator('input[name="ref"][type="text"]')).toHaveCount(0)
      const checked = await read(page)
      expect(checked.text, `${lang}/check/`).toContain(want)
      oneScript(checked, `${lang}/check/`)
      if (lang === '/en' && who === seed.a) expect(checked.text).not.toContain(A_FA)
    }
  }
})

test('BA-167: the staff home, day list with its opened visit, move and close-day pages', async ({
  page,
  seed,
}) => {
  const { a, b } = seed
  const paths = (p: string) => [
    `${p}/staff/`,
    `${p}/staff/day/${a.date}/`,
    `${p}/staff/bookings/${String(a.booking)}/time/`,
    `${p}/staff/bookings/${String(b.booking)}/time/`,
    `${p}/staff/closures/${a.date}/1/close/`,
  ]
  await signIn(page, seed, STAFF.assistant)
  for (const path of paths('/en')) {
    const shown = await open(page, path)
    const onlyB = path.includes(`/bookings/${String(b.booking)}/`)
    const onlyA = path.includes(`/bookings/${String(a.booking)}/`)
    if (!onlyB) aAlone(shown, path)
    if (!onlyA) bTyped(shown, path)
  }
  // The opened visit's likely record names A both ways and B once.
  await page.goto(`/en/staff/day/${a.date}/`)
  const day = await read(page)
  expect(day.beside, 'the likely record of A').toContain(A_FA)
  const likely = page
    .getByRole('main')
    .getByRole('group')
    .filter({ hasText: B_FA })
    .filter({ visible: true })
    .first()
  expect(count(await likely.innerText(), B_FA), "B's name in its likely record").toBe(1)

  for (const path of paths('')) {
    const shown = await open(page, path)
    if (!path.includes(`/bookings/${String(b.booking)}/`)) {
      expect(shown.text, path).toContain(A_FA)
      expect(shown.outside, path).not.toContain(A_EN)
    }
    if (!path.includes(`/bookings/${String(a.booking)}/`)) expect(shown.text, path).toContain(B_FA)
  }
})

test('BA-167: the suggestions, the search results by either spelling, the similar and likely records', async ({
  page,
  seed,
}) => {
  await signIn(page, seed, STAFF.assistant)
  for (const [typed, both] of [
    ['Arman', true],
    ['آرمان', true],
    ['سارا', false],
  ] as const) {
    // Suggestions, as the office types.
    await page.goto('/en/staff/find/')
    await page.getByRole('combobox').fill(typed)
    const option = page
      .getByRole('option')
      .filter({ hasText: both ? seed.a.number : seed.b.number })
    await expect(option).toBeVisible()
    const words = await option.innerText()
    if (both) {
      expect(words, `suggestion for ${typed}`).toContain(A_EN)
      expect(words, `suggestion for ${typed}`).toContain(A_FA)
      await expect(option.locator('bdi[lang="fa"][dir="rtl"]')).toHaveText(A_FA)
      expect(words.indexOf(A_FA), 'the typed name before the number').toBeLessThan(
        words.indexOf(seed.a.number),
      )
    } else expect(count(words, B_FA), "B's name in its suggestion").toBe(1)

    // The search's own results.
    await page.getByRole('combobox').press('Escape')
    await page.getByRole('main').getByRole('button', { name: 'Search', exact: true }).click()
    await expect(page.getByRole('main')).toContainText(/patients? for/)
    const results = await read(page)
    if (both) aBoth(results, `search for ${typed}`)
    else {
      bTyped(results, `search for ${typed}`)
      expect(count(results.text, B_FA), 'B once in the results').toBe(1)
    }
  }

  // Similar records: a new record with a name and number that are there.
  for (const [who, fields] of [
    [seed.a, A],
    [seed.b, B],
  ] as const) {
    await page.goto('/en/staff/patients/new/')
    await page.locator('input[name="first"]').fill(fields.first)
    await page.locator('input[name="last"]').fill(fields.last)
    await page.locator('input[name="tel"]').fill(who.tel)
    await page.getByRole('button', { name: 'Create the record', exact: true }).click()
    await expect(page.getByRole('heading', { name: /similar details/i })).toBeVisible()
    const similar = await read(page)
    if (who === seed.a) aBoth(similar, 'similar records')
    else bTyped(similar, 'similar records')

    // Likely records, on the page that links the booking.
    const likely = await open(page, `/en/staff/bookings/${String(who.booking)}/link/`)
    if (who === seed.a) aBoth(likely, 'likely records')
    else bTyped(likely, 'likely records')
  }
})

test('BA-167: the top of the record on every tab', async ({ page, seed }) => {
  await signIn(page, seed, DOCTOR)
  for (const who of [seed.a, seed.b]) {
    const record = `/en/staff/patients/${String(who.id)}/`
    await page.goto(record)
    const links = await page
      .getByRole('main')
      .locator(`a[href^="${record}"]`)
      .evaluateAll((all) => all.map((a) => a.getAttribute('href') ?? ''))
    const tabs = [...new Set(links.map((h) => h.split('#')[0] ?? ''))].filter((h) =>
      /\/(details|visits|care|private|messages|talk|path|links)\/$/.test(h),
    )
    expect(tabs.length, 'the record’s tabs').toBeGreaterThanOrEqual(6)
    for (const tab of tabs) {
      const shown = await open(page, tab)
      if (who === seed.a) aBoth(shown, tab)
      else bTyped(shown, tab)
      const persian = await open(page, tab.replace(/^\/en/, ''))
      expect(persian.text, `fa ${tab}`).toContain(who === seed.a ? A_FA : B_FA)
      expect(persian.beside, `fa ${tab}: no second name`).toEqual([])
    }
  }
})

test('BA-167: the messages, the requests and the users', async ({ page, seed }) => {
  await signIn(page, seed, STAFF.assistant)
  for (const path of [
    '/staff/messages/',
    `/staff/messages/patient/${String(seed.a.id)}/`,
    '/staff/requests/',
    '/staff/change-requests/',
  ]) {
    const shown = await open(page, `/en${path}`)
    aAlone(shown, path)
    if (!path.includes('/patient/')) bTyped(shown, path)
    const persian = await open(page, path)
    expect(persian.text, `fa ${path}`).toContain(A_FA)
    expect(persian.text, `fa ${path}`).not.toContain(A_EN)
  }
  const thread = await open(page, `/en/staff/messages/patient/${String(seed.b.id)}/`)
  bTyped(thread, 'the thread with B')

  await signIn(page, seed, STAFF.admin)
  const users = await open(page, '/en/staff/admin/users/')
  aAlone(users, 'users')
  bTyped(users, 'users')
  const persian = await open(page, '/staff/admin/users/')
  expect(persian.text, 'fa users').toContain(A_FA)
  expect(persian.text, 'fa users').not.toContain(A_EN)
})

test('BA-167: the profile before acting, the merge and the delete pages', async ({
  page,
  seed,
}) => {
  await signIn(page, seed, STAFF.admin)
  for (const who of [seed.a, seed.b]) {
    for (const path of [
      `/staff/admin/act/${String(who.login)}/`,
      `/staff/admin/patients/${String(who.id)}/erase/`,
    ]) {
      const shown = await open(page, `/en${path}`)
      if (who === seed.a) aBoth(shown, path)
      else bTyped(shown, path)
      const persian = await open(page, path)
      expect(persian.text, `fa ${path}`).toContain(who === seed.a ? A_FA : B_FA)
      expect(persian.beside, `fa ${path}: no second name`).toEqual([])
    }
  }

  for (const [keep, other] of [
    [seed.a.number, seed.twin],
    [seed.a.number, seed.b.number],
  ] as const) {
    await page.goto('/en/staff/admin/merge/')
    // The two fields take a patient number as typed; the page compares without the script too.
    const answer = await page.context().request.post('/en/staff/admin/merge/compare/', {
      form: { csrf: await page.locator('input[name="csrf"]').first().inputValue(), keep, other },
      headers: { Origin: seed.site.base },
    })
    expect(answer.status(), 'the comparison').toBe(200)
    await page.setContent(await answer.text())
    const shown = await read(page)
    aBoth(shown, `merge of ${keep} and ${other}`)
    if (other === seed.b.number) bTyped(shown, 'merge with B')
  }
})
