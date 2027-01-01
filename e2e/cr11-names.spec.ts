// cr-11-T31: names in two parts (BA-91, BA-92, BA-93; R2b) and codes written as one run (BA-94;
// R2a), on the Worker.
import { expect, test, type Page } from '@playwright/test'
import {
  Actor,
  BASE,
  SEED_PASSWORD,
  SEEDED,
  admin,
  assistant,
  firstSignIn,
  freeSlot,
  handBackWebPlaces,
  latinDigits,
  mobile,
  newPatient,
  otpIn,
  patientByLast,
  patientWithLogin,
  q,
  sql,
  tokenIn,
  uiSignIn,
  visitor,
  word,
} from './cr8-support.js'
import {
  ALL_LANGS,
  fixtureMobile,
  pre,
  refusal,
  sendAbroad,
  sendBooking,
  sendRequest,
  stored,
  textOf,
  valueIn,
  type AllLang,
  type Fields,
  openOptional,
} from './cr11-support.js'
import { must } from './cr2-support.js'

test.use({ baseURL: BASE })

/** [first as typed, last as typed, first as stored, last as stored] */
const ACCEPTED: [string, string, string, string][] = [
  ['علی‌رضا', 'رضایی‌نژاد', 'علی‌رضا', 'رضایی‌نژاد'],
  ['Anne-Marie', "O'Brien", 'Anne-Marie', "O'Brien"],
  ['José', 'García', 'José', 'García'],
  ['أم\u064Aنة', 'الطائ\u064A', 'أمینة', 'الطائی'],
  ['فؤاد', 'إسماع\u064Aل', 'فؤاد', 'إسماعیل'],
  ['سارا', 'الطائ\u064A', 'سارا', 'الطائی'],
  ['عل\u064A', 'محمّد', 'علی', 'محمد'],
]

type Code = 'required' | 'chars' | 'script' | 'too_long'
const REFUSED: { first: string; last: string; on: 'first' | 'last'; code: Code }[] = [
  { first: 'Ali2', last: 'Ahmadi', on: 'first', code: 'chars' },
  { first: 'علی!', last: 'رضایی', on: 'first', code: 'chars' },
  { first: 'Sample\u{1F600}', last: 'Tester', on: 'first', code: 'chars' },
  { first: 'Алишер', last: 'Tester', on: 'first', code: 'chars' },
  { first: 'Sample', last: '', on: 'last', code: 'required' },
  { first: 'Sample', last: 'a'.repeat(41), on: 'last', code: 'too_long' },
  { first: 'علی', last: 'Ahmadi', on: 'last', code: 'script' },
]

const SAID: Record<AllLang, Partial<Record<Code, RegExp>>> = {
  fa: {
    chars: /فقط با حروف فارسی، عربی یا انگلیسی/,
    required: /نام خانوادگی را بنویسید/,
    too_long: /نام خانوادگی بیش از/,
    script: /با یک نوع حروف/,
  },
  en: {
    chars: /Use only Persian, Arabic or English letters/,
    required: /Enter the last name/,
    too_long: /The last name is longer than/,
    script: /both Persian or both English/,
  },
  ar: { chars: /بحروف عرب\u064Aة أو فارس\u064Aة أو إنجل\u064Aز\u064Aة/, script: /بالحروف نفسها/ },
  tg: { chars: /бо ҳарфҳои лотинӣ ё форсӣ/ },
}

const nameOf = (row: Record<string, unknown>) => [row.first_name, row.last_name]

// ---------- BA-91: the server's rule, on every form ----------

test('BA-91: the public booking takes these names as typed and keeps the Arabic letters; the Arabic kaf and yeh become Persian', async () => {
  for (const [first, last, keptFirst, keptLast] of ACCEPTED) {
    const sent = await sendBooking({ first, last })
    const row = stored('booking', sent)
    expect(nameOf(row), `${first} / ${last}`).toEqual([keptFirst, keptLast])
  }
})

test('BA-91: the public booking refuses these beside the field and keeps what was typed', async () => {
  for (const bad of REFUSED) {
    const answer = await sendBooking({ first: bad.first, last: bad.last, tel: mobile() })
    const label = `${bad.first} / ${bad.last}`
    expect(answer.status, label).toBe(422)
    expect(refusal(answer.html, `b-${bad.on}`), label).toMatch(must(SAID.fa[bad.code], bad.code))
    expect(valueIn(answer.html, 'b-first'), label).toBe(bad.first)
    expect(valueIn(answer.html, 'b-last'), label).toBe(bad.last)
    if (bad.last !== '')
      expect(
        sql(
          `SELECT id FROM booking WHERE first_name = ${q(bad.first)} AND last_name = ${q(bad.last)}`,
        ),
        label,
      ).toEqual([])
  }
})

test('BA-91: the Arabic pair is taken by the booking and abroad forms of all four languages and by the request forms', async () => {
  for (const lang of ALL_LANGS) {
    const booked = stored(
      'booking',
      await sendBooking({ first: 'أم\u064Aنة', last: 'الطائ\u064A' }, lang),
    )
    expect(nameOf(booked), `booking ${lang}`).toEqual(['أمینة', 'الطائی'])
    const abroad = stored(
      'request',
      await sendAbroad({ first: 'أم\u064Aنة', last: 'الطائ\u064A' }, lang),
    )
    expect(nameOf(abroad), `abroad ${lang}`).toEqual(['أمینة', 'الطائی'])
  }
  for (const lang of ['fa', 'en'] as const) {
    const row = stored(
      'request',
      await sendRequest({ first: 'أم\u064Aنة', last: 'الطائ\u064A' }, lang),
    )
    expect(nameOf(row), `request ${lang}`).toEqual(['أمینة', 'الطائی'])
  }
})

test('BA-91: the request and abroad forms refuse digits and two scripts, in the page’s language', async () => {
  const bad: [Fields, 'first' | 'last', Code][] = [
    [{ first: 'Ali2' }, 'first', 'chars'],
    [{ first: 'علی', last: 'Ahmadi' }, 'last', 'script'],
  ]
  for (const [fields, on, code] of bad) {
    for (const lang of ['fa', 'en'] as const) {
      const answer = await sendRequest({ ...fields, tel: mobile() }, lang)
      expect(answer.status, `request ${lang}`).toBe(422)
      expect(refusal(answer.html, `r-${on}`)).toMatch(must(SAID[lang][code], code))
    }
    for (const lang of ALL_LANGS) {
      const said = SAID[lang][code]
      if (said === undefined) continue
      const answer = await sendAbroad(fields, lang)
      expect(answer.status, `abroad ${lang}`).toBe(422)
      expect(refusal(answer.html, `a-${on}`), `abroad ${lang}`).toMatch(said)
    }
  }
})

test('BA-91: the Tajik booking form asks for Latin or Persian letters before typing and when it refuses Cyrillic', async () => {
  const hint = /Бо ҳарфҳои лотинӣ, мисли шиноснома, ё бо ҳарфҳои форсӣ/
  const page = await (await (await Actor.make()).get('/tg/booking/')).text()
  expect(textOf(page)).toMatch(hint)
  const refused = await sendBooking({ first: 'Алишер', last: 'Tester' }, 'tg')
  expect(refused.status).toBe(422)
  expect(refusal(refused.html, 'b-first')).toMatch(must(SAID.tg.chars, 'chars'))
  expect(valueIn(refused.html, 'b-first')).toBe('Алишер')
  for (const [first, last] of [
    ['Alisher', 'Tester'],
    ['علیشیر', 'رضایی'],
  ] as const) {
    const row = stored('booking', await sendBooking({ first, last }, 'tg'))
    expect(nameOf(row)).toEqual([first, last])
  }
})

/** Sends one form of the portal with this pair; says whether the server took it. */
interface PortalForm {
  name: string
  send: (first: string, last: string) => Promise<{ status: number; html: string }>
  kept: (first: string, last: string) => Record<string, unknown>[]
}

async function portalForms() {
  const desk = await assistant()
  const boss = await admin()
  const holder = await patientWithLogin(desk)
  const record = await newPatient(desk)
  const answer = async (p: ReturnType<Actor['post']>) => {
    const a = await p
    return { status: a.status(), html: await a.text() }
  }
  const pair = (a: string, b: string, table: string, f: string, l: string) =>
    sql(`SELECT 1 AS found FROM ${table} WHERE ${f} = ${q(a)} AND ${l} = ${q(b)}`)
  const forms: PortalForm[] = [
    {
      name: 'sign-up',
      send: async (first, last) => {
        const guest = await Actor.make()
        const html = await (await guest.get('/sign-up/')).text()
        const sent = await answer(
          guest.send('/sign-up/', {
            form_token: tokenIn(html),
            first,
            last,
            tel: fixtureMobile(),
            consent: 'on',
          }),
        )
        await guest.close()
        return sent
      },
      kept: (a, b) => pair(a, b, 'patient', 'first_name', 'last_name'),
    },
    {
      name: 'add a person',
      send: (first, last) =>
        answer(
          holder.actor.post('/portal/people/new/', {
            first,
            last,
            rel: 'child',
            birth_year: '1395',
            birth_month: '2',
            birth_day: '10',
          }),
        ),
      kept: (a, b) => pair(a, b, 'patient', 'first_name', 'last_name'),
    },
    {
      name: 'patient record',
      send: (first, last) =>
        answer(
          desk.post(`/staff/patients/${String(record.id)}/details/`, {
            first,
            last,
            tel: record.tel,
          }),
        ),
      kept: (a, b) => pair(a, b, 'patient', 'first_name', 'last_name'),
    },
    {
      name: 'emergency contact',
      send: (first, last) =>
        answer(
          desk.post(`/staff/patients/${String(record.id)}/details/`, {
            first: 'Sample',
            last: record.last,
            tel: record.tel,
            em_first: first,
            em_last: last,
          }),
        ),
      kept: (a, b) => pair(a, b, 'patient', 'em_first', 'em_last'),
    },
    {
      name: 'phone booking',
      send: async (first, last) => {
        const slot = freeSlot(await (await desk.get('/booking/')).text())
        return answer(
          desk.post('/staff/bookings/', {
            slot,
            first,
            last,
            tel: mobile(),
            child: 'no',
            reason: 'orbit',
          }),
        )
      },
      kept: (a, b) => pair(a, b, 'booking', 'first_name', 'last_name'),
    },
    {
      name: 'staff account',
      send: (first, last) =>
        answer(
          boss.post('/staff/admin/users/new/', {
            role: 'assistant',
            first_fa: first,
            last_fa: last,
            first_en: 'Sample',
            last_en: word(),
            email: `${word()}@example.com`,
          }),
        ),
      // The account still keeps one text (both pairs on its page are a later task).
      kept: (a, b) => sql(`SELECT 1 AS found FROM login WHERE name_fa = ${q(`${a} ${b}`)}`),
    },
  ]
  return { forms, close: () => Promise.all([desk, boss, holder.actor].map((a) => a.close())) }
}

test('BA-91: sign-up, add a person, the record, the emergency contact, the phone booking and the staff account hold the same rule', async () => {
  const { forms, close } = await portalForms()
  for (const [n, form] of forms.entries()) {
    // A pair of its own for each form, so "kept" cannot be met by another form's row.
    const tail = 'ب'.repeat(n + 2)
    const typed = [`أم\u064Aنة${tail}`, `الطائ\u064A${tail}`] as const
    const kept = [`أمینة${tail}`, `الطائی${tail}`] as const
    const taken = await form.send(...typed)
    expect([200, 303], `${form.name}: ${String(taken.status)}`).toContain(taken.status)
    expect(form.kept(...kept).length, `${form.name} keeps the pair`).toBeGreaterThan(0)

    const last = word()
    const digits = await form.send('Ali2', last)
    expect(digits.status, `${form.name} refuses a digit`).toBe(422)
    // The words beside the field are asserted where the page already has its two fields; the
    // portal's and the office's pages get theirs with later tasks.
    if (form.name === 'sign-up')
      expect(textOf(digits.html), form.name).toMatch(must(SAID.fa.chars, 'chars'))
    expect(form.kept('Ali2', last), form.name).toEqual([])

    const mixed = await form.send('علی', last)
    expect(mixed.status, `${form.name} refuses two scripts`).toBe(422)
    if (form.name === 'sign-up')
      expect(textOf(mixed.html), form.name).toMatch(must(SAID.fa.script, 'script'))
    expect(form.kept('علی', last), form.name).toEqual([])
  }
  await close()
})

// ---------- BA-92: the English spelling ----------

/** Chooses one of the page's free times at random: the first is what every other test takes. */
async function chooseSlot(page: Page) {
  const slot = freeSlot(await page.content())
  const label = page.locator(`[data-form-region="booking"] label.slot:has(input[value="${slot}"])`)
  while (!(await label.isVisible())) await page.locator('[data-pager="next"]:visible').click()
  await label.click()
}

async function toDetails(page: Page) {
  await page.goto('/booking/')
  await chooseSlot(page)
  const next = page.locator('[data-continue]')
  if (await next.isVisible()) await next.click()
}

/** Fills and sends the booking form until its time is taken by this test: the free times are one
 *  pool for every spec, so another may book the chosen one between the page and the send. */
async function untilBooked(page: Page, attempt: () => Promise<void>) {
  await expect(async () => {
    await attempt()
    await page.locator('[data-form-region="booking"] button[type="submit"]').click()
    await expect(
      page.locator('.ticket__when').or(page.locator('[data-focus="taken"]')),
    ).toBeVisible()
    expect(page.url(), 'the time was still free').toMatch(/\/booking\/done\//)
  }).toPass({ timeout: 90_000 })
}

const englishFields = (page: Page) => page.locator('input[name="first_en"], input[name="last_en"]')

for (const script of [true, false])
  test(`BA-92: on the Persian booking form the English spelling is closed at first and not needed (script ${script ? 'on' : 'off'})`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ ...visitor(), javaScriptEnabled: script })
    const page = await context.newPage()
    // A name of this run's own: the row is looked up by it.
    const mark = Array.from({ length: 5 }, () => 'بتجدرسصطعف'[Math.floor(Math.random() * 10)])
    const last = `بی‌املا${script ? 'یک' : 'دو'}${mark.join('')}`
    await untilBooked(page, async () => {
      if (script) await toDetails(page)
      else await page.goto('/booking/')
      // (cr-11-T119) On booking the spelling is one of the fields of the closed optional group.
      for (const field of await englishFields(page).all()) await expect(field).toBeHidden()

      if (!script)
        await page
          .locator(`label.slot:has(input[value="${freeSlot(await page.content())}"])`)
          .click()
      await page.locator('input[name="first"]').fill('سارا')
      await page.locator('input[name="last"]').fill(last)
      await page.locator('input[name="tel"]').fill(mobile())
      await page.locator('input[name="child"][value="no"]').check()
      await page.locator('input[name="reason"][value="orbit"]').check()
      await page.locator('input[name="consent"]').check()
    })
    handBackWebPlaces()
    expect(
      sql(`SELECT first_name_en, last_name_en FROM booking WHERE last_name = ${q(last)}`),
    ).toEqual([{ first_name_en: '', last_name_en: '' }])
    await context.close()
  })

test('BA-92: a name typed in Latin letters takes the English spelling control away', async ({
  browser,
}) => {
  const context = await browser.newContext(visitor())
  const page = await context.newPage()
  await toDetails(page)
  await openOptional(page)
  const first = englishFields(page).first()
  await expect(first).toBeVisible()
  await page.locator('input[name="first"]').fill('Sample')
  await expect(first).toBeHidden()
  await page.locator('input[name="first"]').fill('سارا')
  await expect(first).toBeVisible()
  await context.close()
})

/** A made-up Persian last name, so no other record counts as similar. */
const faLast = () =>
  `نمونه${Array.from({ length: 7 }, () => 'بتجدرسصطعف'[Math.floor(Math.random() * 10)]).join('')}`

test('BA-92: a filled English spelling is kept with the booking, shows on the record made from it and on every English portal page', async ({
  browser,
}) => {
  const context = await browser.newContext(visitor())
  const page = await context.newPage()
  const english = `Spelled${word()}`
  const last = faLast()
  const tel = mobile()
  await untilBooked(page, async () => {
    await toDetails(page)
    await page.locator('input[name="first"]').fill('مریم')
    await page.locator('input[name="last"]').fill(last)
    await openOptional(page)
    await page.locator('input[name="first_en"]').fill('Maryam')
    await page.locator('input[name="last_en"]').fill(english)
    await page.locator('input[name="tel"]').fill(tel)
    await page.locator('input[name="child"][value="no"]').check()
    await page.locator('input[name="reason"][value="orbit"]').check()
    await page.locator('input[name="consent"]').check()
  })
  handBackWebPlaces()
  const booking = must(
    sql(`SELECT id, first_name_en, first_name FROM booking WHERE last_name_en = ${q(english)}`)[0],
    'the booking',
  )
  expect([booking.first_name_en, booking.first_name]).toEqual(['Maryam', 'مریم'])
  await context.close()

  // The office makes the record from the booking: the spelling comes with it.
  const office = await browser.newContext(visitor())
  const desk = await office.newPage()
  await uiSignIn(desk, SEEDED.assistant, SEED_PASSWORD, '/en')
  await expect(desk).toHaveURL(/\/en\/staff\//)
  await desk.goto(`/en/staff/bookings/${String(booking.id)}/new-patient/`)
  await desk.locator('input[name="login"][value="new"]').check()
  await desk
    .getByRole('main')
    .getByRole('button', { name: /record/i })
    .click()
  await expect(desk.locator('[data-otp]')).toBeVisible()
  const otp = otpIn(await desk.content())
  const made = must(patientByLast(last)[0], 'the record made from the booking')
  expect([made.first_name_en, made.last_name_en]).toEqual(['Maryam', english])
  const name = `Maryam ${english}`
  await desk.goto(`/en/staff/patients/${String(made.id)}/details/`)
  await expect(desk.getByRole('main').getByRole('heading', { level: 1 })).toContainText(name)
  await office.close()

  // A child on the same account, so the home is the cards and booking is for two.
  const staff = await assistant()
  const childLast = `Child${word()}`
  const child = await newPatient(staff, {
    first: 'سینا',
    last: faLast(),
    first_en: 'Sina',
    last_en: childLast,
  })
  const linked = await staff.post(`/staff/patients/${String(child.id)}/links/`, {
    op: 'add',
    login: otp.signIn,
    rel: 'child',
  })
  expect(linked.status(), 'the child is linked').toBe(303)
  await staff.close()
  const own = await firstSignIn(otp.signIn, otp.password)
  await own.actor.close()

  const mine = await browser.newContext(visitor())
  const portal = await mine.newPage()
  await uiSignIn(portal, otp.signIn, own.password, '/en')
  await expect(portal).toHaveURL(/\/en\/portal\//)
  const typed = new RegExp(`${last}|${child.last}`)
  /** The page shows these names in English and no name as typed; its headings too. */
  const inEnglish = async (where: string, ...names: string[]) => {
    for (const n of names) await expect(portal.getByRole('main'), where).toContainText(n)
    // Two places state what is stored beside the spelling: the details' row "Name", followed by
    // "Name in English", and the soft line "… · Patient" under the own profile's heading. Those
    // may be the name as typed; nothing else may.
    const words = (await portal.locator('body').innerText())
      .replace(new RegExp(`\\bName\\s+مریم ${last}\\s+(?=Name in English)`), '')
      .replace(new RegExp(`(?<=${name}\\s+)مریم ${last}(?= · Patient)`), '')
    expect(words, `${where}: no name as typed`).not.toMatch(typed)
  }
  const childName = `Sina ${childLast}`

  await portal.goto('/en/portal/')
  await inEnglish('the cards of the home', name, childName)
  for (const path of ['visits', 'record', 'details']) {
    await portal.goto(`/en/portal/${path}/`)
    await inEnglish(path, name)
    await expect(portal.getByRole('main').getByRole('heading', { level: 1 }), path).toContainText(
      english,
    )
  }
  // The record holds the messages (R75): its heading is the one above.
  await portal.goto('/en/portal/profile/')
  await inEnglish('profile', name)

  // Booking, for both of them.
  await portal.goto('/en/portal/book/')
  await inEnglish('booking: whom', name, childName)
  for (const who of [english, childLast])
    await portal.getByRole('checkbox', { name: new RegExp(who) }).check()
  await portal.getByRole('radio', { name: 'Something else, or not sure' }).check()
  await portal.locator('main form.form button[type="submit"]').click()
  await expect(portal.getByRole('combobox', { name: new RegExp(childLast) })).toBeVisible()
  await inEnglish('booking: the times of both', name, childName)
  await mine.close()
})

// ---------- BA-93 ----------

test('BA-93: the public forms and sign-up have a first and a last name and no field for a whole name', async () => {
  // The portal's and the office's pages that still show one field are not built yet.
  const guest = await Actor.make()
  for (const path of [
    ...ALL_LANGS.flatMap((lang) => [`${pre(lang)}/booking/`, `${pre(lang)}/abroad/`]),
    '/request/',
    '/en/request/',
    '/sign-up/',
    '/en/sign-up/',
  ]) {
    const answer = await guest.get(path)
    expect(answer.status(), path).toBe(200)
    const names = [...(await answer.text()).matchAll(/<input\b[^>]*>/g)].map(
      (m) => /\bname="([^"]*)"/.exec(m[0])?.[1] ?? '',
    )
    for (const whole of ['name', 'em_name']) expect(names, path).not.toContain(whole)
    expect(names, path).toEqual(expect.arrayContaining(['first', 'last']))
  }
  await guest.close()
})

test('BA-93: the day list, the record and the users export show the first name and then the last', async () => {
  const desk = await assistant()
  const boss = await admin()
  const [first, last] = [`Given${word()}`, `Family${word()}`]
  const made = await newPatient(desk, { first, last })
  const record = await (await desk.get(`/en/staff/patients/${String(made.id)}/details/`)).text()
  expect(textOf(record)).toContain(`${first} ${last}`)

  const slot = freeSlot(await (await desk.get('/booking/')).text())
  const booked = await desk.post('/staff/bookings/', {
    slot,
    first,
    last,
    tel: mobile(),
    child: 'no',
    reason: 'orbit',
  })
  expect(booked.status()).toBe(303)
  const day = await (await desk.get(`/en/staff/day/${slot.slice(0, 10)}/`)).text()
  expect(textOf(day)).toContain(`${first} ${last}`)

  const email = `${word()}@example.com`
  const added = await boss.post('/staff/admin/users/new/', {
    role: 'assistant',
    first_fa: 'سارا',
    last_fa: 'رضایی',
    first_en: first,
    last_en: last,
    email,
  })
  expect(added.status()).toBe(200)
  const csv = (await (await boss.post('/en/staff/admin/users/export/')).body()).toString('utf8')
  const line = must(
    csv.split('\n').find((l) => l.includes(email)),
    'the exported line',
  )
  expect(line).toMatch(
    new RegExp(`${first} ${last}|${first}"?,"?${last}|سارا رضایی|سارا"?,"?رضایی`),
  )
  await Promise.all([desk.close(), boss.close()])
})

// ---------- BA-94: a code is one run ----------

/** The code stands in the text as one run, and in no broken form. */
function oneRun(text: string, code: string, where: string) {
  const plain = latinDigits(text)
  expect(plain, where).toContain(code)
  const broken = new RegExp(Array.from(code).join('[\\s\\u00a0\\u200c\\-]?'), 'g')
  for (const [found] of plain.matchAll(broken)) expect(found, where).toBe(code)
}

/** What a person gets who selects the element and copies it. */
const selected = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => {
      const range = document.createRange()
      range.selectNodeContents(el)
      const selection = window.getSelection()
      selection?.removeAllRanges()
      selection?.addRange(range)
      return selection?.toString().trim() ?? ''
    })

test('BA-94: the reference is one run on the confirmation, the check page and the staff list, and is found when typed in two groups', async ({
  browser,
}) => {
  const tel = fixtureMobile()
  const sent = await sendBooking({ tel, first: 'Sample', last: `Coded${word()}` })
  const row = stored('booking', sent)
  const reference = String(row.reference)
  expect(reference).toMatch(/^\d{8}$/)

  const context = await browser.newContext(visitor())
  const page = await context.newPage()
  for (const prefix of ['', '/en']) {
    await page.goto(`${prefix}${sent.location.replace(/^\/en/, '')}`)
    oneRun(await page.locator('main').innerText(), reference, `confirmation ${prefix}`)
  }
  for (const typed of [
    `${reference.slice(0, 4)} ${reference.slice(4)}`,
    `${reference.slice(0, 4)}-${reference.slice(4)}`,
  ]) {
    await page.goto('/check/')
    await page.locator('#c-ref').fill(typed)
    await page.locator('#c-tel').fill(tel)
    await page.locator('main form button[type="submit"]').click()
    await expect(page.locator('#c-ref')).toHaveCount(0)
    oneRun(await page.locator('main').innerText(), reference, `check page, typed "${typed}"`)
  }
  await context.close()
  const desk = await assistant()
  const day = new Date(Number(row.starts_at) * 1000 + 210 * 60_000).toISOString().slice(0, 10)
  const list = textOf(await (await desk.get(`/en/staff/day/${day}/`)).text())
  if (list.includes(reference)) oneRun(list, reference, 'the staff day list')
  const found = await desk.post('/en/staff/find/', { q: reference })
  oneRun(textOf(await found.text()), reference, 'the staff search result')
  await desk.close()
})

test('BA-94: the references of a call request and an abroad request are one run on their confirmations', async ({
  browser,
}) => {
  const context = await browser.newContext(visitor())
  const page = await context.newPage()
  for (const sent of [await sendRequest({}), await sendRequest({}, 'en'), await sendAbroad({})]) {
    const row = stored('request', sent)
    await page.goto(sent.location)
    oneRun(await page.locator('main').innerText(), String(row.reference), sent.location)
  }
  await context.close()
})

test('BA-94: the patient number and one-time password are one run when read, selected and copied', async ({
  browser,
}) => {
  const context = await browser.newContext({
    ...visitor(),
    permissions: ['clipboard-read', 'clipboard-write'],
  })
  const page = await context.newPage()
  await page.goto('/sign-up/')
  const last = `Numbered${word()}`
  await page.locator('input[name="first"]').fill('Sample')
  await page.locator('input[name="last"]').fill(last)
  await page.locator('input[name="tel"]').fill(mobile())
  await page.locator('input[name="consent"]').check()
  await page.getByRole('button', { name: 'ساختن حساب' }).click()
  await expect(page.locator('[data-otp]')).toBeVisible()
  const record = must(patientByLast(last)[0], 'the record')
  const number = String(record.number)

  const password = await selected(page, '[data-otp]')
  expect(password, 'selected password').toMatch(/^[a-z0-9]{10}$/)
  expect(latinDigits(await selected(page, '[data-otp-number]'))).toBe(number)
  expect(await page.locator('[data-otp]').innerText()).toBe(password)
  await page.locator('[data-copy]').click()
  await expect(page.locator('[data-copy-status]')).not.toBeEmpty()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(password)
  await context.close()

  const desk = await assistant()
  for (const path of [
    `/en/staff/patients/${String(record.id)}/details/`,
    `/staff/patients/${String(record.id)}/details/`,
  ])
    oneRun(textOf(await (await desk.get(path)).text()), number, path)
  const search = await desk.post('/en/staff/find/', { q: last })
  oneRun(textOf(await search.text()), number, 'the patient list')
  await desk.close()
})

test('BA-94: the slip the office prints writes the number and the password as one run each', async ({
  browser,
}) => {
  const context = await browser.newContext(visitor())
  const page = await context.newPage()
  await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, '/en')
  await expect(page).toHaveURL(/\/en\/staff\//)
  await page.goto('/en/staff/patients/new/')
  const last = `Slip${word()}`
  await page.locator('input[name="first"]').fill('Sample')
  await page.locator('input[name="last"]').fill(last)
  await page.locator('input[name="tel"]').fill(mobile())
  await page.locator('input[name="login"][value="new"]').check()
  await page.getByRole('button', { name: /^(Create|Save)/ }).click()
  await expect(page.locator('[data-otp]')).toBeVisible()
  const password = await selected(page, '[data-otp]')
  expect(password).toMatch(/^[a-z0-9]{10}$/)
  const number = String(must(patientByLast(last)[0], 'the record').number)
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('.slip')).toBeVisible()
  const slip = await page.locator('.slip').innerText()
  oneRun(slip, number, 'the slip’s number')
  expect(slip).toContain(password)
  await context.close()
})

test('BA-94: the portal pages and the users export write the patient number as one run', async () => {
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  oneRun(textOf(await (await p.actor.get('/portal/')).text()), p.number, 'the portal')
  const boss = await admin()
  const csv = (await (await boss.post('/en/staff/admin/users/export/')).body()).toString('utf8')
  oneRun(csv, p.number, 'the export')
  await Promise.all([desk, boss, p.actor].map((a) => a.close()))
})
