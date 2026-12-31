// The bugs of build cycle 6 that had no test of their own on the Worker: cr-11-T121-regression-1
// (BA-14), cr-11-T37-techlead-1 (DS-52) and cr-8-audience-2-p3-1 (MK-47). The other three are held
// by cr11-phones (BA-95 fa, cr-11-T31-regression-1), cr8-admin-pages and cr8-c16 (BA-48,
// cr-11-T34-regression-1) and cr8-accounts (BA-44, DS-58, cr-11-T37-regression-1).
//
// cr-11 SIT round 2: the bugs of round 1 and of build cycle 7 that no test of this folder held:
// cr-11-sit1-accessibility-1 to -4, cr-11-sit1-mobile-2, cr-11-sit1-pen-01, cr-11-sit1-seo-1 and
// cr-11-T9-techlead-1. cr-11-sit1-mobile-1 shows in Safari's engine: cr11-retests-webkit.spec.ts.
//
// cr-11 SIT round 3 (the end of this file): cr-11-sit2-functional-01, cr-11-sit2-functional-02
// (the same fault as cr-11-T141-regression-1), cr-11-sit2-functional-2-03, cr-11-T94-regression-2,
// cr-11-T130-techlead-1, and the visits a closing form has shown (contract 1.27.8, `visits_shown`).
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import {
  Actor,
  BASE,
  SEEDED,
  SEED_PASSWORD,
  SERVER_TODAY,
  admin,
  assistant,
  clientAddress,
  freeSlot,
  handBackWebPlaces,
  loginIdOf,
  newPassword,
  newStaff,
  officeBooking,
  patientWithLogin,
  q,
  sideways,
  sql,
  uiSignIn,
  visitor,
  word,
  mobile,
} from './cr8-support.js'
import {
  ALL_LANGS,
  fixtureMobile,
  openOptional,
  pre,
  sendAbroad,
  sendBooking,
  sendRequest,
  type AllLang,
} from './cr11-support.js'
import { gotoInSiteFont } from './site-font.js'

test.use({ baseURL: BASE })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

/** The booking page at step 2, with one of its free times chosen. */
async function bookingStepTwo(page: Page, path: string) {
  handBackWebPlaces()
  await page.goto(path)
  const slot = freeSlot(await page.content())
  const label = page.locator(`label.slot:has(input[value="${slot}"])`)
  while (!(await label.isVisible())) await page.locator('[data-pager="next"]:visible').click()
  await label.click()
  const next = page.locator('[data-continue]')
  if (await next.isVisible()) await next.click()
}

/** A number in Iraq, built from the fixtures' range. */
const iraqi = () => {
  const own = fixtureMobile()
  return `+964 770 ${own.slice(-7, -4)} ${own.slice(-4)}`
}

for (const lang of ['fa', 'en', 'ar', 'tg'] as AllLang[]) {
  test(`BA-14, BA-137 (${lang}): the tick about the country is there while the number is typed, and the first press below it lands (bug cr-11-T121-regression-1)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    await bookingStepTwo(page, `${pre(lang)}/booking/`)
    const number = page.locator('#b-tel')
    const tick = page.locator('input[name="remember_country"]')
    await expect(tick).toBeHidden()
    await number.click()
    await number.pressSequentially(iraqi())
    // Still in the number field: the tick has its place before anything else is aimed at.
    await expect(number).toBeFocused()
    await expect(tick).toBeVisible()
    const no = page.locator('input[name="child"][value="no"]')
    await no.check()
    await expect(no).toBeChecked()
    await expect(number).not.toBeFocused()
  })
}

for (const lang of ['fa', 'en'] as const) {
  test(`BA-137 (${lang}): on the request page too the tick shows while the number is typed (bug cr-11-T121-regression-1)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    await page.goto(`${pre(lang)}/request/`)
    const number = page.locator('#r-tel')
    await number.click()
    await number.pressSequentially(iraqi())
    await expect(number).toBeFocused()
    await expect(page.locator('input[name="remember_country"]')).toBeVisible()
  })

  test(`DS-52 (${lang}): sign-up does not scroll sideways at 320 px with text at 200% (bug cr-11-T37-techlead-1)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await gotoInSiteFont(page, `${pre(lang)}/sign-up/`)
    expect(await sideways(page), 'at 100%').toBe(0)
    await page.evaluate(async () => {
      document.documentElement.style.fontSize = '200%'
      await document.fonts.ready
    })
    await expect(page.getByRole('banner')).toBeVisible()
    expect(await sideways(page), 'at 200%').toBe(0)
  })

  test(`MK-47 (${lang}): "Book this check-up" goes on to the times with the check-up chosen, and the visit is booked as one (bug cr-8-audience-2-p3-1)`, async ({
    page,
  }) => {
    const desk = await assistant()
    const p = await patientWithLogin(desk)
    await Promise.all([desk.close(), p.actor.close()])
    const doc = await Actor.signedIn(SEEDED.doctor, SEED_PASSWORD)
    const set = await doc.post(`/en/staff/patients/${String(p.id)}/path/next-step/`, {
      op: 'set',
      year: '2027',
      month: '1',
      day: '20',
    })
    expect(set.status(), 'the next check-up is set').toBe(303)
    await doc.close()

    const prefix = lang === 'en' ? '/en' : ''
    await page.setViewportSize({ width: 360, height: 640 })
    await uiSignIn(page, p.number, p.password, prefix)
    await page
      .getByRole('button', {
        name: lang === 'en' ? 'Book this check-up' : 'گرفتن نوبت این معاینه',
      })
      .click()
    // Step 2, not step 1 asking for a reason.
    await expect(page).toHaveURL(new RegExp(`${prefix}/portal/book/$`))
    await expect(page.getByRole('alert')).toHaveCount(0)
    await expect(page.locator('input[name="reason"][type="radio"]')).toHaveCount(0)
    await expect(page.locator('input[name="reason"]').first()).toHaveValue('post-op')
    await expect(page.locator('input[name="slot"]').first()).toBeAttached()
    expect(
      sql(`SELECT count(*) AS n FROM booking WHERE patient_id = ${String(p.id)}`)[0]?.n,
      'nothing is booked yet',
    ).toBe(0)
  })
}

// ---------------------------------------------------------------- test round 1, the pages

/** The page at this width with its text at this size, once the fonts are in. */
async function sized(page: Page, path: string, width: number, text = 200) {
  await page.setViewportSize({ width, height: 700 })
  await gotoInSiteFont(page, path)
  await page.evaluate(
    (size) => {
      document.documentElement.style.fontSize = size
    },
    `${String(text)}%`,
  )
}

/** How many characters of the reference lie outside its ticket, which hides what passes its edge. */
const cutFromReference = (page: Page) =>
  page.locator('.ticket__top .ref').evaluate((el) => {
    const top = el.closest('.ticket__top')
    if (top === null) return -1
    const box = top.getBoundingClientRect()
    let cut = 0
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    for (let node = walk.nextNode(); node !== null; node = walk.nextNode()) {
      const words = node.textContent ?? ''
      for (let i = 0; i < words.length; i++) {
        const range = document.createRange()
        range.setStart(node, i)
        range.setEnd(node, i + 1)
        const r = range.getBoundingClientRect()
        if (r.width > 0 && (r.left < box.left || r.right > box.right)) cut += 1
      }
    }
    return cut
  })

async function wholeReference(page: Page, path: string) {
  for (const width of [320, 360, 390]) {
    await sized(page, path, width)
    const reference = page.locator('.ticket__top .ref')
    await expect(reference).toBeVisible()
    expect((await reference.innerText()).replace(/\s/g, ''), path).toMatch(/^[0-9۰-۹]{8}$/)
    expect(await cutFromReference(page), `${path} at ${String(width)} px`).toBe(0)
  }
}

for (const lang of ['fa', 'en'] as const) {
  test(`WCAG 1.4.4 (${lang}): with text at 200% the whole reference is on the ticket of a booking and of "Check a booking" (bug cr-11-sit1-accessibility-1)`, async ({
    page,
  }) => {
    const tel = fixtureMobile()
    const sent = await sendBooking({ tel }, lang)
    expect(sent.status).toBe(303)
    await wholeReference(page, sent.location)
    const reference = (await page.locator('.ticket__top .ref').innerText()).replace(/\s/g, '')

    await sized(page, `${pre(lang)}/check/`, 320)
    await page.locator('#c-ref').fill(reference)
    await page.locator('#c-tel').fill(tel)
    await page.locator('#c-tel').press('Enter')
    await expect(page.locator('.ticket__top .ref')).toBeVisible()
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%'
    })
    expect(await cutFromReference(page), 'the looked-up booking at 320 px').toBe(0)
  })

  test(`WCAG 1.4.4 (${lang}): with text at 200% the whole reference is on the ticket of a call request and of an abroad question (bug cr-11-sit1-accessibility-1)`, async ({
    page,
  }) => {
    for (const sent of [await sendRequest({}, lang), await sendAbroad({}, lang)]) {
      expect(sent.status).toBe(303)
      await wholeReference(page, sent.location)
    }
  })

  test(`WCAG 1.4.10, DS-44 (${lang}): "My requests to the admin" does not scroll sideways at 320 px with text at 200% (bug cr-11-sit1-accessibility-3)`, async ({
    page,
  }) => {
    const prefix = lang === 'en' ? '/en' : ''
    await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, prefix)
    await expect(page).toHaveURL(new RegExp(`${prefix}/staff/`))
    await sized(page, `${prefix}/staff/admin-requests/`, 320)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    expect(await sideways(page)).toBe(0)
  })

  test(`success criterion 9 (${lang}): axe finds nothing of a public or a portal page outside its landmarks (bug cr-11-sit1-accessibility-4)`, async ({
    page,
  }) => {
    const outside = async (path: string) => {
      await page.goto(path)
      const { violations } = await new AxeBuilder({ page })
        .withRules(['region', 'landmark-unique', 'landmark-no-duplicate-banner'])
        .analyze()
      expect(
        violations.flatMap((v) => v.nodes.map((n) => `${v.id} ${n.target.join(' ')}`)),
        path,
      ).toEqual([])
    }
    const prefix = lang === 'en' ? '/en' : ''
    for (const path of ['/about/', '/office/', '/booking/', '/sign-in/'])
      await outside(`${prefix}${path}`)
    await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, prefix)
    await expect(page).toHaveURL(new RegExp(`${prefix}/staff/`))
    for (const path of ['/staff/', '/staff/day/', '/staff/admin-requests/'])
      await outside(`${prefix}${path}`)
  })
}

test('WCAG 1.4.10, DS-44: at 320 px with text at 200% every word of the two long English page heads is inside the screen (bug cr-11-sit1-accessibility-2)', async ({
  page,
}) => {
  for (const path of [
    '/en/articles/child-squint-anaesthesia/',
    '/en/cataract-lasik-glaucoma/cataract/',
  ]) {
    await sized(page, path, 320)
    const past = await page.locator('.phead').evaluate((head) => {
      const out: string[] = []
      const walk = document.createTreeWalker(head, NodeFilter.SHOW_TEXT)
      for (let node = walk.nextNode(); node !== null; node = walk.nextNode()) {
        if (node.parentElement?.closest('.vh, svg, .phead__dot') != null) continue
        const range = document.createRange()
        range.selectNodeContents(node)
        for (const r of range.getClientRects())
          if (r.width > 0 && (r.left < 0 || r.right > innerWidth)) out.push(node.textContent ?? '')
      }
      return out
    })
    expect(past, path).toEqual([])
  }
})

test('DS-98, DS-152: End and Home in the open list leave the page behind it where it was (bug cr-11-T9-techlead-1)', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  // The font is stored before the form is walked through: its later pages answer a form.
  await gotoInSiteFont(page, '/en/booking/')
  for (const [width, height] of [
    [1280, 900],
    [390, 844],
    [360, 740],
    [360, 568],
  ] as const) {
    await page.setViewportSize({ width, height })
    await bookingStepTwo(page, '/en/booking/')
    await openOptional(page)
    await page.evaluate(() => document.fonts.ready)
    const select = page.locator('select[name="source"]')
    await select.focus()
    await page.keyboard.press('Space')
    const options = select.locator('option')
    await expect(options.first()).toBeVisible()
    const place = () =>
      page.evaluate(async () => {
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
        return scrollY
      })
    const size = `${String(width)} x ${String(height)}`
    const before = await place()
    expect(before, size).toBeGreaterThan(0)
    for (const [key, option] of [
      ['End', options.last()],
      ['Home', options.first()],
      ['End', options.last()],
    ] as const) {
      await page.keyboard.press(key)
      await expect(option).toBeFocused()
      expect(await place(), `${size}: ${key}`).toBe(before)
      await expect(option, `${size}: ${key}`).toBeInViewport({ ratio: 1 })
    }
    await page.keyboard.press('Escape')
    expect(await place(), `${size}: closed`).toBe(before)
  }
})

// ---------------------------------------------------------------- the number in the bar

for (const lang of ALL_LANGS) {
  test(`DS-44 (${lang}): at 320 px the number in the bar at the foot stays on one line, also with text at 200% (bug cr-11-sit1-mobile-2)`, async ({
    page,
  }) => {
    for (const path of ['/about/', '/office/'])
      for (const text of [100, 200]) {
        await sized(page, `${pre(lang)}${path}`, 320, text)
        const number = page.locator('.bar__num')
        await expect(number).toBeAttached()
        const lines = await number.evaluate((el) => {
          const range = document.createRange()
          range.selectNodeContents(el)
          return new Set([...range.getClientRects()].map((r) => Math.round(r.top / 4))).size
        })
        expect(lines, `${path} at ${String(text)}%`).toBe(1)
      }
  })
}

// ---------------------------------------------------------------- the act's end line

/** The history's lines about acting as this login, oldest first. */
const actLines = (target: number) =>
  sql(
    `SELECT action, actor FROM audit WHERE target_login = ${String(target)}
       AND action IN ('act_start', 'act_end') ORDER BY id`,
  )

/** An admin of the test's own (or the seeded one) acting as a new assistant. */
async function acting(boss: Actor) {
  const staff = await newStaff('assistant')
  await staff.actor.close()
  const target = loginIdOf(staff.email)
  const started = await boss.post(`/en/staff/admin/act/${String(target)}/`, {
    reason: 'end line test',
  })
  expect(started.status(), 'the act starts').toBe(303)
  return { ...staff, target }
}

function oneEnd(target: number, admin: string) {
  const id = loginIdOf(admin)
  expect(actLines(target)).toEqual([
    { action: 'act_start', actor: id },
    { action: 'act_end', actor: id },
  ])
}

test('BA-111, BA-48, R58: signing in again in the same browser while acting writes the end of the act (bug cr-11-sit1-pen-01)', async () => {
  const boss = await admin()
  const staff = await acting(boss)
  expect((await boss.signIn(staff.email, staff.password)).status()).toBe(303)
  oneEnd(staff.target, SEEDED.admin)
  await boss.close()
})

test('BA-111, R58: an acting session left idle writes the end of the act once (bug cr-11-sit1-pen-01)', async () => {
  const boss = await admin()
  const staff = await acting(boss)
  sql(
    `UPDATE session SET last_seen_at = last_seen_at - 7300, created_at = created_at - 7300,
       acting_since = acting_since - 7300 WHERE acting_as = ${String(staff.target)}`,
  )
  await boss.get('/en/staff/day/')
  await boss.get('/en/staff/day/')
  oneEnd(staff.target, SEEDED.admin)
  await boss.close()
})

test('BA-111, R58: disabling the acting admin, and a new one-time password for them, each write the end of the act (bug cr-11-sit1-pen-01)', async () => {
  const office = await admin()
  for (const how of ['disable', 'password'] as const) {
    const own = await newStaff('admin')
    const staff = await acting(own.actor)
    const login = String(loginIdOf(own.email))
    const done =
      how === 'disable'
        ? await office.post(`/en/staff/admin/users/${login}/disable/`)
        : await office.post(`/en/staff/logins/${login}/password/`, {
            checked: 'yes',
            form_token: crypto.randomUUID(),
          })
    expect(done.status(), how).toBe(how === 'disable' ? 303 : 200)
    // The acting browser comes back.
    await own.actor.get('/en/staff/day/')
    oneEnd(staff.target, own.email)
    await own.actor.close()
  }
  await office.close()
})

test('BA-111, R58: the admin changing their password in another browser writes the end of the act (bug cr-11-sit1-pen-01)', async () => {
  const own = await newStaff('admin')
  const staff = await acting(own.actor)
  const elsewhere = await Actor.signedIn(own.email, own.password)
  const next = newPassword()
  const changed = await elsewhere.post('/en/password/', {
    current: own.password,
    new: next,
    again: next,
  })
  expect(changed.status(), 'the password is changed').toBe(303)
  oneEnd(staff.target, own.email)
  await Promise.all([own.actor.close(), elsewhere.close()])
})

// ---------------------------------------------------------------- unknown addresses

test('openapi rule 4: an address that is no page ends in 404 and does not redirect for ever (bug cr-11-sit1-seo-1)', async ({
  request,
}) => {
  for (const path of [
    '/404',
    '/404.html',
    '/404/',
    '/en/404',
    '/ar/404',
    '/500',
    '/about/index',
    '/ar/about/index',
  ]) {
    const answer = await request.get(path, { maxRedirects: 8 })
    expect(answer.status(), path).toBe(404)
  }
})

// ---------------------------------------------------------------- SIT round 3: the doctors' card

const MY_DAYS = { '': /^روزهای کاری من/, '/en': /^My working days/ } as const

for (const prefix of ['', '/en'] as const) {
  const lang = prefix === '' ? 'fa' : 'en'

  for (const who of ['doctor1', 'doctor2', 'optometrist'] as const) {
    test(`BA-106, BA-147 (${lang}): ${who}'s home has "My working days", and it opens the working days (bugs cr-11-sit2-functional-02, cr-11-T141-regression-1)`, async ({
      page,
    }) => {
      await uiSignIn(page, `${who}@example.com`, SEED_PASSWORD, prefix)
      await expect(page).toHaveURL(`${BASE}${prefix}/staff/`)
      await page.getByRole('main').getByRole('link', { name: MY_DAYS[prefix] }).click()
      await expect(page).toHaveURL(`${BASE}${prefix}/staff/closures/`)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    })

    test(`BA-106, BA-111 (${lang}): the admin acting as ${who} has the card and it opens the working days (bugs cr-11-sit2-functional-02, cr-11-T141-regression-1)`, async ({
      page,
    }) => {
      // An admin of the test's own: two tests acting at once from the seeded one would meet.
      const own = await newStaff('admin')
      await own.actor.close()
      await uiSignIn(page, own.email, own.password, '/en')
      await expect(page).toHaveURL(`${BASE}/en/staff/admin/`)
      await page.goto(`/en/staff/admin/act/${String(loginIdOf(`${who}@example.com`))}/`)
      await page.getByRole('textbox', { name: 'Reason (required)' }).fill('Working days card')
      await page.getByRole('main').getByRole('button', { name: 'Act as this user' }).click()
      await expect(page.getByRole('region', { name: 'Acting as another user' })).toBeVisible()
      await page.goto(`${prefix}/staff/`)
      await page.getByRole('main').getByRole('link', { name: MY_DAYS[prefix] }).click()
      await expect(page).toHaveURL(`${BASE}${prefix}/staff/closures/`)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    })
  }
}

// ---------------------------------------------------------------- SIT round 3: a calendar of its own

/** A doctor's login with a new calendar that works Mondays 10:00 to `closes`, half an hour a visit.
 *  Closing its days and filling its times touches no other spec. `remove` takes it all away. */
async function ownCalendar(closes: string) {
  const staff = await newStaff('doctor')
  await staff.actor.close()
  const id = Number(
    sql(`SELECT id FROM doctor WHERE login_id = ${String(loginIdOf(staff.email))}`)[0]?.id,
  )
  sql(
    `INSERT INTO doctor_hours (doctor_id, weekday, opens, closes, slot_minutes) VALUES (${String(id)}, 'mon', '10:00', '${closes}', 30)`,
  )
  const names: string[] = []
  const visit = async (desk: Actor, date: string, time: string) => {
    const name = `Sample ${word()}`
    names.push(name)
    const answer = await desk.post('/staff/bookings/', {
      slot: `${date}T${time}`,
      name,
      tel: mobile(),
      child: 'no',
      reason: 'orbit',
      doctor: String(id),
    })
    expect(answer.status(), `the booking of ${date} ${time}`).toBe(303)
    return name
  }
  const remove = () => {
    for (const name of names) sql(`DELETE FROM booking WHERE name = ${q(name)}`)
    sql(`DELETE FROM closure WHERE doctor_id = ${String(id)}`)
    sql(`DELETE FROM doctor_hours WHERE doctor_id = ${String(id)}`)
    sql(`UPDATE doctor SET active = 0, login_id = NULL WHERE id = ${String(id)}`)
  }
  return { id, visit, remove }
}

// April 2027, the Persian month Farvardin 1406: three Mondays of the calendar, one closed, one full,
// one free.
const CLOSED_DAY = '2027-04-05'
const FULL_DAY = '2027-04-12'
const DAY_NAMES = {
  '': {
    closed: 'دوشنبه ۱۶ فروردین',
    full: 'دوشنبه ۲۳ فروردین',
    free: 'دوشنبه ۳۰ فروردین',
    said: { closed: 'بسته', full: 'نوبت خالی ندارد' },
  },
  '/en': {
    closed: 'Monday 5 April',
    full: 'Monday 12 April',
    free: 'Monday 19 April',
    said: { closed: 'Closed', full: 'No free time' },
  },
} as const

for (const script of [true, false]) {
  test(`BA-150, DS-163, MK-92 (script ${script ? 'on' : 'off'}): on the phone booking a closed day and a full day stand in the month in words and cannot be opened (bug cr-11-sit2-functional-01)`, async ({
    browser,
  }) => {
    const desk = await assistant()
    const calendar = await ownCalendar('10:30')
    const context = await browser.newContext({
      ...visitor(),
      javaScriptEnabled: script,
      viewport: { width: 360, height: 740 },
    })
    try {
      const closed = await desk.post('/staff/closures/', {
        doctor: String(calendar.id),
        date: CLOSED_DAY,
        to_date: CLOSED_DAY,
        span: 'day',
      })
      expect(closed.status(), 'the day is closed').toBe(303)
      await calendar.visit(desk, FULL_DAY, '10:00')

      const page = await context.newPage()
      await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD)
      await expect(page).toHaveURL(`${BASE}/staff/`)
      for (const prefix of ['', '/en'] as const) {
        await page.goto(`${prefix}/staff/bookings/new/month/${CLOSED_DAY}/${String(calendar.id)}/`)
        const words = DAY_NAMES[prefix]
        const day = (name: string) =>
          page.getByRole('main').getByRole('listitem').filter({ hasText: name })
        for (const state of ['closed', 'full'] as const) {
          const line = day(words[state])
          await expect(line, `${words[state]} is listed`).toContainText(words.said[state])
          await line.getByText(words[state]).click()
          await expect(line.getByRole('radio', { includeHidden: true })).toHaveCount(0)
          await expect(line.getByRole('link')).toHaveCount(0)
          await expect(line.getByRole('button')).toHaveCount(0)
        }
        await expect(day(words.free).getByRole('radio', { includeHidden: true })).toHaveCount(1)
      }
      // Nor does a form sent directly take a time of the closed or of the full day.
      for (const date of [CLOSED_DAY, FULL_DAY]) {
        const refused = await desk.post('/staff/bookings/', {
          slot: `${date}T10:00`,
          name: `Sample ${word()}`,
          tel: mobile(),
          child: 'no',
          reason: 'orbit',
          doctor: String(calendar.id),
        })
        expect(refused.status(), date).toBe(409)
      }
    } finally {
      await context.close()
      calendar.remove()
      await desk.close()
    }
  })
}

test('BA-146, DS-169: a visit booked while the closing form is open, beside one already listed, is shown with it before anything closes (openapi visits_shown)', async ({
  page,
}) => {
  const desk = await assistant()
  const calendar = await ownCalendar('11:30')
  const day = '2027-05-03'
  const closures = () =>
    sql(`SELECT id FROM closure WHERE doctor_id = ${String(calendar.id)}`).length
  try {
    const first = await calendar.visit(desk, day, '10:00')
    await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, '/en')
    await expect(page).toHaveURL(`${BASE}/en/staff/`)
    await page.goto(`/en/staff/closures/${day}/${String(calendar.id)}/close/`)
    const main = page.getByRole('main')
    const visits = main.getByRole('listitem')
    const stand = main.getByRole('radio', { name: 'Yes, only stop new bookings' })
    const close = main.getByRole('button', { name: 'Close this day', exact: true })
    await expect(visits.filter({ hasText: first })).toBeVisible()
    await stand.check()
    const second = await calendar.visit(desk, day, '10:30')

    await close.click()
    await expect(visits.filter({ hasText: second })).toBeVisible()
    await expect(visits.filter({ hasText: first })).toBeVisible()
    expect(closures(), 'nothing closed on an answer about one visit of the two').toBe(0)

    // Answered again, about both.
    await stand.check()
    await close.click()
    await expect(page).toHaveURL(new RegExp(`/en/staff/closures/${day}/${String(calendar.id)}/`))
    await expect.poll(closures).toBe(1)
  } finally {
    calendar.remove()
    await desk.close()
  }
})

// ---------------------------------------------------------------- SIT round 3: the search limit

const LIMITED = {
  '': 'در زمان کوتاهی جست‌وجوهای زیادی انجام شده است؛ لطفاً کمی بعد دوباره جست‌وجو کنید.',
  '/en': 'There have been many searches in a short time; please search again a little later.',
} as const

for (const prefix of ['', '/en'] as const) {
  test(`BA-54, DS-148 (${prefix === '' ? 'fa' : 'en'}): the search over the limit on check-in says so in words and keeps what was typed (bug cr-11-sit2-functional-2-03)`, async ({
    page,
  }) => {
    const booking = await officeBooking()
    const desk = await newStaff('assistant')
    await desk.actor.close()
    const login = String(loginIdOf(desk.email))
    await uiSignIn(page, desk.email, desk.password, prefix)
    await expect(page).toHaveURL(`${BASE}${prefix}/staff/`)
    const typed = `Sample ${word()}`
    // Other specs empty the plain searches' count (handBackSearches), so the 30 are counted and the
    // 31st sent together, again if the count was emptied in between.
    await expect(async () => {
      await page.goto(`${prefix}/staff/bookings/${String(booking.id)}/link/`)
      sql(
        `INSERT INTO attempt (kind, subject, at)
         WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 30)
         SELECT 'search', ${q(login)}, ${String(Date.parse(`${SERVER_TODAY}T08:00:00+03:30`) / 1000)} FROM n`,
      )
      const field = page.getByRole('search').getByRole('combobox')
      await field.fill(typed)
      await field.press('Escape')
      await field.press('Enter')
      await expect(page.getByRole('main')).toContainText(LIMITED[prefix], { timeout: 3_000 })
    }).toPass({ timeout: 60_000 })
    await expect(page.getByRole('search').getByRole('combobox')).toHaveValue(typed)
    // The box that says it is the page's announced one (DS-148: the danger alert), and it is not empty.
    await expect(
      page.getByRole('main').getByRole('alert').filter({ hasText: LIMITED[prefix] }),
    ).toBeVisible()
    await expect(
      page
        .getByRole('main')
        .getByRole('alert')
        .filter({ hasText: /^\s*(خطا|Error):?\s*$/ }),
    ).toHaveCount(0)
  })
}

test('BA-130, R106: the line that says suggestions were paused says where, on the Patients page and at check-in (bug cr-11-T94-regression-2)', async () => {
  for (const place of ['find', 'check_in'] as const) {
    const desk = await newStaff('assistant')
    const csrf = await desk.actor.csrf()
    const ask = () => desk.actor.send('/en/staff/suggest/patients/', { csrf, q: 'Sample', place })
    for (let i = 1; i <= 60; i += 1)
      expect((await ask()).status(), `${place} ${String(i)}`).toBe(200)
    expect((await ask()).status(), `${place} 61`).toBe(429)
    const lines = sql(
      `SELECT at, fields FROM audit WHERE action = 'suggest_limit' AND actor = ${String(loginIdOf(desk.email))}`,
    )
    expect(lines.map((l) => l.fields)).toEqual([`place=${place}`])
    expect(lines[0]?.at).toEqual(expect.any(Number))
    await desk.actor.close()
  }
})

// ---------------------------------------------------------------- SIT round 3: another month

for (const prefix of ['', '/en'] as const) {
  test(`BA-150, DS-163 (${prefix === '' ? 'fa' : 'en'}): the phone booking opened from a day's free time leads to the month of that day (bug cr-11-T130-techlead-1)`, async ({
    page,
  }) => {
    const calendar = await ownCalendar('11:30')
    const day = '2027-05-10'
    try {
      await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, prefix)
      await expect(page).toHaveURL(`${BASE}${prefix}/staff/`)
      await page.goto(`${prefix}/staff/bookings/new/${day}/1000/${String(calendar.id)}/`)
      // A button of the form, so that what was typed goes with it (bug cr-11-sit3-functional-1).
      await page
        .getByRole('button', {
          name: prefix === '' ? 'انتخاب روز یا ساعت دیگر' : 'Choose another day or time',
        })
        .click()
      // The month of that day, of that calendar: its Monday, the only day it works, with its times.
      const thatDay = page.getByRole('group', {
        name: prefix === '' ? 'دوشنبه ۲۰ اردیبهشت' : 'Monday 10 May',
        exact: true,
      })
      await expect(thatDay).toBeAttached()
      await expect(thatDay.getByRole('radio', { includeHidden: true })).toHaveCount(3)
    } finally {
      calendar.remove()
    }
  })
}
