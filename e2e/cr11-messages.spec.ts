// (cr-11-T60) The messages as a messaging app (R102, BA-109; BA-69, R75 to R77) as each role, and
// BA-107 on every portal page type at 360, 768, 1024 and 1280 px in Persian and English. Every
// test makes the logins, records, bookings and messages it changes. No test here makes a doctor's
// login: every one adds a calendar, and past 100 calendars the booking pages fail (bug
// cr-11-T60-regression-1), so "the doctor" is the seeded one and the others are assistants.
//
// The server's clock stands still, so "newest first" needs times set in the database: a test puts
// its own lines a few seconds after the server's now, which also keeps them on the list's first
// page whatever the other tests have written, and moves them a day back when it ends, so that they
// push nobody else's off it.
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Browser, type Page } from '@playwright/test'
import {
  Actor,
  BASE,
  SEEDED,
  SEED_PASSWORD,
  assistant,
  doctor,
  freeSlot,
  loginIdOf,
  newPatient,
  newStaff,
  officeBooking,
  patientWithLogin,
  q,
  settled,
  sideways,
  sql,
  uiSignIn,
  visitor,
  word,
} from './cr8-support.js'
import { must } from './cr2-support.js'
import {
  bubble,
  conversation,
  conversationRows,
  layoutFaults,
  messageWords,
} from './portal-page.js'

test.use({ baseURL: BASE, locale: 'fa' })

type Lang = keyof typeof messageWords
const LANGS = ['fa', 'en'] as const
const WIDTHS = [360, 768, 1024, 1280] as const
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
/** The server's fixed clock (playwright.config.ts), in seconds. */
const NOW = Date.parse('2026-12-12T08:00:00+03:30') / 1000

async function signedIn(
  browser: Browser,
  user: string,
  password: string,
  lang: Lang,
  width = 1280,
  javaScriptEnabled = true,
) {
  const context = await browser.newContext({
    ...visitor(),
    viewport: { width, height: 800 },
    javaScriptEnabled,
  })
  const page = await context.newPage()
  const { prefix } = messageWords[lang]
  await uiSignIn(page, user, password, prefix)
  await expect(page).toHaveURL(new RegExp(`${prefix}/(staff|portal)/`))
  return { context, page }
}

/** The threads and records whose lines this test dated after now. */
const threads: number[] = []
const talks: number[] = []
/** The visits this test booked: the diary's first free times, which other specs' days are made of,
 *  so they are moved to the past when the test ends. */
const visits: number[] = []
async function booked() {
  const b = await officeBooking()
  visits.push(b.id)
  return b
}
test.afterEach(() => {
  for (const id of visits.splice(0)) {
    const at = Date.parse('2020-01-01T08:00:00+03:30') / 1000 + id
    sql(
      `UPDATE booking SET starts_at = ${String(at)}, ends_at = ${String(at + 1)} WHERE id = ${String(id)}`,
    )
  }
  const back = String(NOW - 86_400)
  for (const id of threads.splice(0)) moveMessages(`coalesce(thread_id, id) = ${String(id)}`, back)
  for (const id of talks.splice(0)) {
    sql(`UPDATE patient_message SET created_at = ${back} WHERE patient_id = ${String(id)}`)
    sql(`UPDATE patient SET last_message_at = ${back} WHERE id = ${String(id)}`)
  }
})

/** Moves a staff message in time, and its thread's latest time with it, as the trigger that sets it
 *  on a new message would have (migration 0020). */
function moveMessages(where: string, at: string) {
  sql(`UPDATE staff_message SET created_at = ${at} WHERE ${where}`)
  sql(`UPDATE staff_message SET last_at = ${at} WHERE thread_id IS NULL AND ${where}`)
}

/** A staff message sent by `from`, `seconds` after now (0: as sent); gives the thread's id. */
async function threadFrom(from: Actor, to: string, seconds: number, patient?: number) {
  const text = `Note ${word()}`
  const sent = await from.post('/en/staff/messages/', {
    to,
    text,
    ...(patient === undefined ? {} : { patient: String(patient) }),
  })
  expect(sent.status(), 'the message is sent').toBe(303)
  const id = Number(
    must(sql(`SELECT id FROM staff_message WHERE text = ${q(text)}`)[0], 'the message').id,
  )
  if (seconds > 0) {
    moveMessages(`id = ${String(id)}`, String(NOW + seconds))
    threads.push(id)
  }
  return { id, text }
}

/** A patient's reply on their own record, `seconds` after now. */
async function replyFrom(patient: { actor: Actor; id: number }, seconds: number) {
  const text = `Reply ${word()}`
  const sent = await patient.actor.post('/en/portal/record/reply/', { text })
  expect(sent.status(), 'the reply is sent').toBe(303)
  if (seconds > 0) {
    const at = String(NOW + seconds)
    sql(`UPDATE patient_message SET created_at = ${at} WHERE text = ${q(text)}`)
    sql(`UPDATE patient SET last_message_at = ${at} WHERE id = ${String(patient.id)}`)
    talks.push(patient.id)
  }
  return text
}

/** The seeded doctor, signed in. */
const seededDoctor = async () => ({
  email: SEEDED.doctor,
  password: SEED_PASSWORD,
  actor: await doctor(),
})

/** A doctor's own inbox: two threads with an assistant and one patient's reply between them in
 *  time, and a thread between two others that the doctor must not see. */
async function inbox() {
  const [desk, doc, other] = await Promise.all([
    newStaff('assistant'),
    seededDoctor(),
    newStaff('assistant'),
  ])
  const front = await assistant()
  const patient = await patientWithLogin(front)
  const to = String(loginIdOf(doc.email))
  const older = await threadFrom(desk.actor, to, 10)
  const talk = await replyFrom(patient, 20)
  const newer = await threadFrom(desk.actor, to, 30)
  const hidden = await threadFrom(desk.actor, String(loginIdOf(other.email)), 40)
  const close = () =>
    Promise.all([desk.actor, doc.actor, other.actor, front, patient.actor].map((a) => a.close()))
  return { desk, doc, other, patient, older, talk, newer, hidden, close }
}

// ---------------------------------------------------------------- BA-109

for (const lang of LANGS) {
  const w = messageWords[lang]

  test(`BA-109 (${lang}), doctor: at 1280 px the list is at the start side with names, first words, time and unread, newest first, and filters by kind`, async ({
    browser,
  }) => {
    const box = await inbox()
    const { context, page } = await signedIn(browser, box.doc.email, box.doc.password, lang)
    await page.goto(`${w.prefix}/staff/messages/`)
    const mine = conversationRows(
      page,
      new RegExp(`${box.older.text}|${box.newer.text}|${box.talk}`),
    )
    await expect(mine).toHaveCount(3)
    await expect(mine.nth(0)).toContainText(box.newer.text)
    await expect(mine.nth(1)).toContainText(box.talk)
    await expect(mine.nth(2)).toContainText(box.older.text)
    for (const [i, name, kind] of [
      [0, box.desk.name, w.colleague],
      [1, box.patient.last, w.patient],
      [2, box.desk.name, w.colleague],
    ] as const) {
      const row = mine.nth(i)
      await expect(row).toContainText(name)
      await expect(row).toContainText(kind)
      await expect(row).toContainText(w.unread)
      await expect(row.locator('time')).toBeVisible()
      await expect(row.locator('time')).not.toBeEmpty()
    }

    const filter = page.getByRole('navigation', { name: w.filter })
    await filter.getByRole('link', { name: new RegExp(`^${w.patients}`) }).click()
    await expect(page).toHaveURL(`${BASE}${w.prefix}/staff/messages/patients/`)
    await expect(conversationRows(page, box.talk)).toHaveCount(1)
    await expect(conversationRows(page, box.newer.text)).toHaveCount(0)
    await filter.getByRole('link', { name: new RegExp(`^${w.colleagues}`) }).click()
    await expect(conversationRows(page, box.newer.text)).toHaveCount(1)
    await expect(conversationRows(page, box.older.text)).toHaveCount(1)
    await expect(conversationRows(page, box.talk)).toHaveCount(0)
    await expect(
      filter.getByRole('link', { name: new RegExp(`^${w.colleagues}`) }),
    ).toHaveAttribute('aria-current', 'true')

    // Opening reads it: the mark goes from that row and no other.
    await conversationRows(page, box.newer.text).click()
    await expect(conversation(page, box.desk.name)).toBeVisible()
    await page.goto(`${w.prefix}/staff/messages/`)
    await expect(conversationRows(page, box.newer.text)).not.toContainText(w.unread)
    await expect(conversationRows(page, box.older.text)).toContainText(w.unread)
    await Promise.all([context.close(), box.close()])
  })

  for (const script of [true, false]) {
    test(`BA-109 (${lang}, script ${script ? 'on' : 'off'}), doctor: at 1280 px the conversation stands beside the list with its reply box in view; at 360 px one at a time, and back returns`, async ({
      browser,
    }) => {
      const box = await inbox()
      const { context, page } = await signedIn(
        browser,
        box.doc.email,
        box.doc.password,
        lang,
        1280,
        script,
      )
      await page.goto(`${w.prefix}/staff/messages/`)
      for (const [text, name] of [
        [box.newer.text, box.desk.name],
        [box.talk, box.patient.last],
      ] as const) {
        const row = conversationRows(page, text)
        await row.click()
        const open = conversation(page, new RegExp(name))
        await expect(open.getByRole('heading', { level: 2 })).toContainText(name)
        await expect(row).toHaveAttribute('aria-current', 'true')
        const reply = open.getByRole('textbox')
        await expect(reply).toBeInViewport({ ratio: 1 })
        await expect(open.getByRole('button', { name: w.send, exact: true })).toBeInViewport({
          ratio: 1,
        })
        await expect(open.getByText(text)).toBeInViewport()
        // Persian: the list on the right of the conversation. English: mirrored.
        const [list, thread] = [await row.boundingBox(), await open.boundingBox()]
        const [a, b] = [must(list, 'the row'), must(thread, 'the conversation')]
        if (lang === 'fa') expect(a.x).toBeGreaterThanOrEqual(b.x + b.width)
        else expect(a.x + a.width).toBeLessThanOrEqual(b.x)
        // The reply box is at the conversation's foot: nothing of the messages is under it.
        const said = must(await open.getByText(text).boundingBox(), 'the message')
        expect(must(await reply.boundingBox(), 'the box').y).toBeGreaterThan(said.y)
      }

      await page.setViewportSize({ width: 360, height: 740 })
      await page.goto(`${w.prefix}/staff/messages/`)
      await expect(conversationRows(page, box.newer.text)).toBeVisible()
      await expect(page.getByRole('main').getByRole('textbox')).toHaveCount(0)
      await conversationRows(page, box.newer.text).click()
      const open = conversation(page, box.desk.name)
      await expect(open.getByText(box.newer.text)).toBeInViewport()
      await expect(conversationRows(page, box.older.text)).toHaveCount(0)
      expect(await sideways(page)).toBe(0)
      await open.getByRole('link', { name: w.back }).click()
      await expect(page).toHaveURL(`${BASE}${w.prefix}/staff/messages/`)
      await expect(conversationRows(page, box.older.text)).toBeVisible()
      await expect(open).toHaveCount(0)
      await Promise.all([context.close(), box.close()])
    })
  }

  for (const role of ['assistant', 'doctor'] as const) {
    test(`BA-109, BA-69 (${lang}), ${role}: the list holds no conversation between two others, in any filter, and its address is not found`, async ({
      browser,
    }) => {
      const front = await assistant()
      const [me, one, two] = await Promise.all([
        role === 'doctor' ? seededDoctor() : newStaff('assistant'),
        newStaff('assistant'),
        newStaff('assistant'),
      ])
      const patient = await newPatient(front)
      const hidden = await threadFrom(one.actor, String(loginIdOf(two.email)), 50, patient.id)
      const own = await threadFrom(one.actor, String(loginIdOf(me.email)), 40)
      const { context, page } = await signedIn(browser, me.email, me.password, lang)
      for (const list of ['', 'colleagues/', 'patients/']) {
        await page.goto(`${w.prefix}/staff/messages/${list}`)
        await expect(conversationRows(page, own.text)).toHaveCount(list === 'patients/' ? 0 : 1)
        await expect(page.getByRole('main')).not.toContainText(hidden.text)
      }
      const got = await page.goto(`${w.prefix}/staff/messages/${String(hidden.id)}/`)
      expect(got?.status()).toBe(404)
      await expect(page.getByText(hidden.text)).toHaveCount(0)
      await Promise.all([
        context.close(),
        ...[front, me.actor, one.actor, two.actor].map((a) => a.close()),
      ])
    })
  }

  test(`BA-109 (${lang}), admin: conversations between others and patients' conversations are in one list, and each opens`, async ({
    browser,
  }) => {
    const box = await inbox()
    const { context, page } = await signedIn(browser, SEEDED.admin, SEED_PASSWORD, lang)
    await page.goto(`${w.prefix}/staff/messages/`)
    await expect(conversationRows(page, box.hidden.text)).toContainText(w.colleague)
    await expect(conversationRows(page, box.talk)).toContainText(w.patient)
    await conversationRows(page, box.hidden.text).click()
    await expect(page).toHaveURL(new RegExp(`${w.prefix}/staff/messages/${String(box.hidden.id)}/`))
    const open = conversation(page, new RegExp(box.desk.name))
    await expect(bubble(open, box.hidden.text)).toBeVisible()
    await expect(open).toContainText(box.other.name)
    await conversationRows(page, box.talk).click()
    await expect(bubble(conversation(page, new RegExp(box.patient.last)), box.talk)).toBeVisible()
    await Promise.all([context.close(), box.close()])
  })

  test(`BA-109, R75 (${lang}), assistant: a message's menu gives edit, earlier versions and withdraw by keyboard; another's message has no menu`, async ({
    browser,
  }) => {
    const [me, doc] = await Promise.all([newStaff('assistant'), newStaff('assistant')])
    const mine = await threadFrom(me.actor, String(loginIdOf(doc.email)), 60)
    const theirs = `Answer ${word()}`
    expect(
      (
        await doc.actor.post('/en/staff/messages/', { thread: String(mine.id), text: theirs })
      ).status(),
    ).toBe(303)
    const { context, page } = await signedIn(browser, me.email, me.password, lang)
    await page.goto(`${w.prefix}/staff/messages/${String(mine.id)}/`)
    const open = conversation(page, doc.name)
    await expect(bubble(open, theirs)).toBeVisible()
    await expect(bubble(open, theirs).getByLabel(w.menu)).toHaveCount(0)

    const changed = `Changed ${word()}`
    const own = bubble(open, mine.text)
    await own.getByLabel(w.menu).focus()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    const box = own.getByRole('textbox', { name: w.edit })
    await expect(box).toBeVisible()
    await page.keyboard.press('Tab')
    await expect(box).toBeFocused()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type(changed)
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    const edited = bubble(open, changed)
    await expect(edited).toBeVisible()
    await expect(open.getByText(mine.text)).toHaveCount(0)

    await edited.getByLabel(w.menu).focus()
    await page.keyboard.press('Enter')
    const versions = edited.getByRole('link', { name: w.versions })
    await versions.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('main')).toContainText(mine.text)
    await page.goBack()

    await edited.getByLabel(w.menu).focus()
    if (!(await edited.getByRole('button', { name: w.withdraw }).isVisible()))
      await page.keyboard.press('Enter')
    await edited.getByRole('button', { name: w.withdraw }).focus()
    await page.keyboard.press('Enter')
    await expect(bubble(open, changed)).toContainText(w.withdrawn)
    await expect(bubble(open, changed).getByRole('button', { name: w.withdraw })).toHaveCount(0)
    await page.goto(`${w.prefix}/staff/messages/`)
    await expect(conversationRows(page, doc.name)).toBeVisible()
    await Promise.all([context.close(), me.actor.close(), doc.actor.close()])
  })

  test(`BA-109, R102 (${lang}), patient: with one record the conversation is there at once, with its reply box and no list`, async ({
    browser,
  }) => {
    const [front, doc] = await Promise.all([assistant(), doctor()])
    const patient = await patientWithLogin(front)
    const asked = `Question ${word()}`
    expect(
      (
        await doc.post(`/en/staff/patients/${String(patient.id)}/talk/`, {
          text: asked,
          question: 'yes',
        })
      ).status(),
    ).toBe(303)
    for (const width of [360, 1280]) {
      const { context, page } = await signedIn(
        browser,
        patient.number,
        patient.password,
        lang,
        width,
      )
      await page.goto(`${w.prefix}/portal/record/`)
      const main = page.getByRole('main')
      await expect(main.getByText(asked).first()).toBeVisible()
      await expect(main.getByRole('textbox')).toBeVisible()
      await expect(page.getByRole('navigation', { name: w.filter })).toHaveCount(0)
      // The staff's Messages page is not theirs.
      await page.goto(`${w.prefix}/staff/messages/`)
      await expect(page).toHaveURL(`${BASE}${w.prefix}/portal/`)
      await context.close()
    }
    await Promise.all([front.close(), doc.close(), patient.actor.close()])
  })
}

// ---------------------------------------------------------------- What a row of the list says (1.27.7)

const rowWords = {
  en: { yesterday: 'Yesterday', about: 'about', other: { code: 'fa', name: 'Persian' } },
  fa: { yesterday: 'دیروز', about: 'درباره\u0654', other: { code: 'en', name: 'انگلیسی' } },
} as const

/** A row's time of day, in either figures. */
const CLOCK = /[\d۰-۹]{1,2}:[\d۰-۹]{2}/

for (const lang of LANGS) {
  const w = messageWords[lang]
  const said = rowWords[lang]

  test(`BA-109, DS-145 (${lang}): a row shows the time for today, "yesterday" from the last minute of the day before, else the day`, async ({
    browser,
  }) => {
    const [me, from] = await Promise.all([newStaff('assistant'), newStaff('assistant')])
    const to = String(loginIdOf(me.email))
    const midnight = Date.parse('2026-12-12T00:00:00+03:30') / 1000
    const made = []
    for (const at of [midnight, midnight - 60, midnight - 5 * 86_400]) {
      const thread = await threadFrom(from.actor, to, 0)
      moveMessages(`id = ${String(thread.id)}`, String(at))
      made.push(thread)
    }
    const [today, yesterday, older] = made
    const { context, page } = await signedIn(browser, me.email, me.password, lang)
    await page.goto(`${w.prefix}/staff/messages/colleagues/`)
    const time = (text = '') => conversationRows(page, text).locator('time')
    await expect(time(today?.text)).toHaveText(CLOCK)
    await expect(time(yesterday?.text)).toHaveText(said.yesterday)
    await expect(time(older?.text)).not.toHaveText(CLOCK)
    await expect(time(older?.text)).not.toHaveText(said.yesterday)
    await expect(time(older?.text)).toHaveText(lang === 'en' ? /7\s+Dec/ : /آذر/)
    await Promise.all([context.close(), me.actor.close(), from.actor.close()])
  })

  test(`BA-109, BA-69 (${lang}): a colleagues' conversation names the patient it is about, and not one whose record the reader may not open`, async ({
    browser,
  }) => {
    const [me, from, front] = await Promise.all([
      newStaff('assistant'),
      newStaff('assistant'),
      assistant(),
    ])
    const patient = await newPatient(front)
    const thread = await threadFrom(from.actor, String(loginIdOf(me.email)), 0, patient.id)
    const { context, page } = await signedIn(browser, me.email, me.password, lang)
    const row = conversationRows(page, thread.text)
    await page.goto(`${w.prefix}/staff/messages/colleagues/`)
    await expect(row).toContainText(`${said.about} ${patient.first} ${patient.last}`)

    // A deleted and sealed record (R103) is opened by no assistant: the thread stays, and says
    // nothing of the patient.
    sql(`UPDATE patient SET deleted_at = ${String(NOW)} WHERE id = ${String(patient.id)}`)
    try {
      await page.reload()
      await expect(row).toBeVisible()
      await expect(row).not.toContainText(patient.last)
      await expect(row).not.toContainText(said.about)
      const record = await page.request.get(`${w.prefix}/staff/patients/${String(patient.id)}/`)
      expect(record.status(), 'the record is not the reader’s to open').toBe(404)
    } finally {
      sql(`UPDATE patient SET deleted_at = NULL WHERE id = ${String(patient.id)}`)
    }
    await Promise.all([context.close(), ...[me.actor, from.actor, front].map((a) => a.close())])
  })

  test(`BA-109, R2b (${lang}): a patient's row says when their account is in the other language, and the first words run in their own direction`, async ({
    browser,
  }) => {
    const [me, front] = await Promise.all([newStaff('assistant'), assistant()])
    const patient = await patientWithLogin(front)
    const english = await replyFrom(patient, 70)
    const { context, page } = await signedIn(browser, me.email, me.password, lang)
    const row = conversationRows(page, patient.last)
    const language = (code: string) =>
      sql(`UPDATE patient SET lang = ${code} WHERE id = ${String(patient.id)}`)
    const direction = (text: string) =>
      row.getByText(text).evaluate((el) => getComputedStyle(el).direction)

    language(q(said.other.code))
    await page.goto(`${w.prefix}/staff/messages/patients/`)
    await expect(row).toContainText(`${w.patient} · ${said.other.name}`)
    expect(await direction(english), 'English words run left to right').toBe('ltr')

    for (const same of [q(lang), 'NULL']) {
      language(same)
      await page.reload()
      await expect(row).toBeVisible()
      await expect(row).not.toContainText(said.other.name)
    }

    const persian = `سلام ${word()}`
    sql(`UPDATE patient_message SET text = ${q(persian)} WHERE text = ${q(english)}`)
    await page.reload()
    expect(await direction(persian), 'Persian words run right to left').toBe('rtl')
    await Promise.all([context.close(), me.actor.close(), front.close(), patient.actor.close()])
  })

  test(`BA-107 (${lang}): a refused new message keeps buttons, links and fields as they should be at the four widths`, async ({
    browser,
  }) => {
    test.setTimeout(300_000)
    const { context, page } = await signedIn(browser, SEEDED.assistant, SEED_PASSWORD, lang)
    await page.goto(`${w.prefix}/staff/messages/new/`)
    await page
      .getByRole('main')
      .getByRole('button', { name: lang === 'en' ? 'Send message' : 'فرستادن پیام', exact: true })
      .click()
    await expect(page.getByRole('main').getByRole('combobox').first()).toHaveAttribute(
      'aria-invalid',
      'true',
    )
    await drawnHolds(page, 'the refused new message')
    await context.close()
  })
}

// ---------------------------------------------------------------- BA-107

/** What every portal page type owes at each of the four widths, and every link on it leads to a
 *  page (`followed` spares asking twice for one address). */
async function holds(page: Page, path: string, followed = new Set<string>()) {
  await page.setViewportSize({ width: 1280, height: 800 })
  const got = await page.goto(path)
  expect.soft(got?.status(), path).toBe(200)
  expect.soft(new URL(page.url()).pathname, 'the page itself, not a redirect').toBe(path)
  const links = await page
    .locator('a[href^="/"]')
    .evaluateAll((all) => all.map((a) => (a.getAttribute('href') ?? '').split('#')[0] ?? ''))
  for (const href of links) {
    // Opening a conversation marks it read and changes nothing else; a download is not a page.
    if (followed.has(href)) continue
    followed.add(href)
    const there = await page.request.get(href)
    expect.soft(there.status(), `${path}: the link to ${href}`).toBeLessThan(400)
  }
  await drawnHolds(page, path)
}

/** The same for the page as it stands, one that a form's answer drew included. */
async function drawnHolds(page: Page, path: string) {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 })
    await settled(page)
    const where = `${path} at ${String(width)} px`
    expect.soft(await sideways(page), `${where}: sideways scroll`).toBe(0)
    expect.soft(await layoutFaults(page), where).toEqual([])
    const axe = await new AxeBuilder({ page }).withTags(WCAG).analyze()
    expect
      .soft(
        axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join()}`),
        `${where}: axe`,
      )
      .toEqual([])
  }
}

test('BA-107: the check of buttons, links, plain text and the header can fail', async ({
  page,
}) => {
  await page.setContent(`<header><input type="search"><button style="border:1px solid">Search</button></header>
    <main><a>Nowhere</a><button style="border:0;background:none">Save</button>
    <p style="text-decoration:underline">Plain</p><span style="cursor:pointer">Press</span>
    <div onclick="1">Acts</div><form method="post" action="/x/"><input name="a"></form></main>`)
  const found = (await layoutFaults(page)).join('\n')
  for (const fault of [
    'a link that leads nowhere',
    'something else that acts as a button',
    'a button not drawn as one: button "Save"',
    'plain text underlined',
    'plain text with a pointer',
    'a form with no button to send it',
    'a field in the header',
    'a search control in the header',
  ])
    expect(found).toContain(fault)
})

/** A record with a booking, a note, a message about it and a line of its conversation. */
async function filled() {
  const [front, doc] = await Promise.all([assistant(), seededDoctor()])
  const patient = await patientWithLogin(front)
  const booking = await booked()
  expect(
    (
      await front.post(`/staff/bookings/${String(booking.id)}/link/`, {
        patient: String(patient.id),
      })
    ).status(),
  ).toBe(303)
  const noted = word()
  expect(
    (
      await doc.actor.post(`/en/staff/patients/${String(patient.id)}/care/`, { text: noted })
    ).status(),
  ).toBe(303)
  const note = Number(must(sql(`SELECT id FROM note WHERE text = ${q(noted)}`)[0], 'the note').id)
  const thread = await threadFrom(front, String(loginIdOf(doc.email)), 0, patient.id)
  for (const [actor, path] of [
    [doc.actor, `/en/staff/notes/${String(note)}/edit/`],
    [front, `/en/staff/messages/${String(thread.id)}/edit/`],
  ] as const)
    expect((await actor.post(path, { text: word() })).status(), path).toBe(303)
  await replyFrom(patient, 0)
  const close = () => Promise.all([front, doc.actor, patient.actor].map((a) => a.close()))
  return { front, doc, patient, booking, note, thread, close }
}

type Filled = Awaited<ReturnType<typeof filled>>

const record = (f: Filled, section = '') =>
  `/staff/patients/${String(f.patient.id)}/${section === '' ? '' : `${section}/`}`

/** The staff's page types, in groups that each fit one test. */
const STAFF_PAGES: Record<string, (f: Filled) => string[] | Promise<string[]>> = {
  'the homes and the lists': () => [
    '/staff/admin/',
    '/staff/day/',
    '/staff/find/',
    '/staff/follow-ups/',
    '/staff/profile/',
    '/password/',
  ],
  'the messages': (f) => [
    '/staff/messages/',
    '/staff/messages/colleagues/',
    '/staff/messages/patients/',
    '/staff/messages/new/',
    `/staff/messages/${String(f.thread.id)}/`,
    `/staff/messages/patient/${String(f.patient.id)}/`,
    `/staff/messages/${String(f.thread.id)}/versions/`,
    `/staff/notes/${String(f.note)}/versions/`,
  ],
  'a record and its sections': (f) => [
    '/staff/patients/new/',
    ...['details', 'visits', 'care', 'private', 'messages', 'talk', 'path', 'links'].map((s) =>
      record(f, s),
    ),
  ],
  'a visit: booking it and linking it to a record': async (f) => {
    const slot = freeSlot(await (await f.front.get('/booking/')).text())
    const [date = '', time = ''] = slot.split('T')
    // (Checking in is a POST: for a booking with no record it answers with the link page.)
    const open = await booked()
    return [
      `/staff/bookings/new/${date}/${time.replace(':', '')}/`,
      `/staff/bookings/${String(open.id)}/link/`,
      `/staff/bookings/${String(open.id)}/new-patient/`,
    ]
  },
  'the calendars and the services': () => [
    '/staff/doctors/',
    // Every weekly-hours page but doctor 1's, which has none (R68a): one is enough.
    `/staff/doctors/${String(must(sql('SELECT id FROM doctor WHERE id <> 1 ORDER BY id LIMIT 1')[0], 'a second calendar').id)}/hours/`,
    '/staff/closures/',
    '/staff/switches/',
  ],
  'the requests': () => ['/staff/requests/', '/staff/change-requests/', '/staff/admin-requests/'],
  "the admin's pages": (f) => [
    '/staff/admin/users/',
    '/staff/admin/users/new/',
    '/staff/admin/act/',
    `/staff/admin/act/${String(loginIdOf(f.doc.email))}/`,
    '/staff/admin/merge/',
    '/staff/admin/audit/',
    '/staff/admin/figures/',
  ],
}

for (const lang of LANGS) {
  const { prefix } = messageWords[lang]

  for (const [group, pages] of Object.entries(STAFF_PAGES)) {
    test(`BA-107 (${lang}), admin: ${group}, at 360, 768, 1024 and 1280 px`, async ({
      browser,
    }) => {
      test.setTimeout(420_000)
      const f = await filled()
      const paths = await pages(f)
      const followed = new Set<string>()
      const { context, page } = await signedIn(browser, SEEDED.admin, SEED_PASSWORD, lang)
      for (const path of paths) await holds(page, `${prefix}${path}`, followed)
      await Promise.all([context.close(), f.close()])
    })
  }

  for (const role of ['assistant', 'doctor'] as const) {
    test(`BA-107 (${lang}), ${role}: home, today, Patients, messages and a record, with the ${role}'s header, at the four widths`, async ({
      browser,
    }) => {
      test.setTimeout(300_000)
      const f = await filled()
      const who = role === 'doctor' ? f.doc : { email: SEEDED.assistant, password: SEED_PASSWORD }
      const { context, page } = await signedIn(browser, who.email, who.password, lang)
      for (const path of [
        '/staff/',
        '/staff/day/',
        '/staff/find/',
        '/staff/messages/new/',
        `/staff/messages/${String(f.thread.id)}/`,
        record(f, 'details'),
      ])
        await holds(page, `${prefix}${path}`)
      await Promise.all([context.close(), f.close()])
    })
  }

  test(`BA-107 (${lang}), patient: every page of the patient's side at the four widths`, async ({
    browser,
  }) => {
    test.setTimeout(420_000)
    const f = await filled()
    const { context, page } = await signedIn(browser, f.patient.number, f.patient.password, lang)
    for (const path of [
      '/portal/',
      '/portal/book/',
      '/portal/visits/',
      '/portal/record/',
      '/portal/details/',
      '/portal/details/change/',
      '/portal/people/new/',
      '/portal/profile/',
      '/password/',
    ])
      await holds(page, `${prefix}${path}`)
    await Promise.all([context.close(), f.close()])
  })

  test(`BA-107, R62, R99 (${lang}): the Patients page has one patient search that says it finds patients, "include archived" beside the results, and the home's patients card opens it`, async ({
    browser,
  }) => {
    const front = await assistant()
    const patient = await newPatient(front)
    await front.close()
    const en = lang === 'en'
    const { context, page } = await signedIn(browser, SEEDED.assistant, SEED_PASSWORD, lang)
    await page.goto(`${prefix}/staff/`)
    await page
      .getByRole('main')
      .getByRole('link', { name: en ? /^Patients/ : /^بیماران/ })
      .click()
    await expect(page).toHaveURL(`${BASE}${prefix}/staff/find/`)
    const main = page.getByRole('main')
    const field = main.getByRole('combobox').or(main.getByRole('searchbox'))
    await expect(field).toHaveCount(1)
    await expect(field).toHaveAccessibleName(en ? /patient/i : /بیمار/)
    await field.fill(patient.last)
    await field.press('Escape')
    sql("DELETE FROM attempt WHERE kind = 'search'")
    await main.getByRole('button', { name: en ? 'Search' : 'جست‌وجو', exact: true }).click()
    await expect(main.getByRole('link').filter({ hasText: patient.last })).toBeVisible()
    await expect(main.getByRole('checkbox', { name: en ? /archived/i : /بایگانی/ })).toBeVisible()
    expect(page.url(), 'nothing typed in the address').not.toContain(patient.last)
    await drawnHolds(page, 'the Patients page with a result')
    await context.close()
  })
}

/** Submits a form with a field left empty, and gives the fields that were in one row before and
 *  are no longer level. */
async function rowsAfterRefusal(page: Page, fill: () => Promise<void>, button: string | RegExp) {
  const boxes = () =>
    page.getByRole('main').evaluate((main) =>
      [...main.querySelectorAll<HTMLInputElement>('input, select, textarea')]
        .filter((e) => !['hidden', 'radio', 'checkbox'].includes(e.type) && e.checkVisibility())
        .map((e) => {
          const r = e.getBoundingClientRect()
          return { key: `${e.name}|${e.id}`, x: r.x, y: r.y + window.scrollY, w: r.width }
        }),
    )
  await fill()
  await page.evaluate(() => {
    for (const form of document.querySelectorAll('form')) form.noValidate = true
  })
  const before = await boxes()
  await page.getByRole('main').getByRole('button', { name: button }).click()
  await expect(page.getByRole('alert').first()).toBeVisible()
  await settled(page)
  const after = new Map((await boxes()).map((b) => [b.key, b]))
  const off: string[] = []
  let pairs = 0
  before.forEach((a, i) => {
    for (const b of before.slice(i + 1)) {
      const beside = a.x + a.w <= b.x + 1 || b.x + b.w <= a.x + 1
      if (Math.abs(a.y - b.y) > 1 || !beside) continue
      const [c, d] = [after.get(a.key), after.get(b.key)]
      if (c === undefined || d === undefined) continue
      pairs += 1
      if (Math.abs(c.y - d.y) > 1) off.push(`${a.key} and ${b.key}: ${String(c.y - d.y)} px`)
    }
  })
  return { off, pairs }
}

for (const lang of LANGS) {
  test(`BA-107 (${lang}): fields in one row keep the same top edge when one shows an error, at the four widths`, async ({
    browser,
  }) => {
    test.setTimeout(300_000)
    const { prefix } = messageWords[lang]
    const { context, page } = await signedIn(browser, SEEDED.admin, SEED_PASSWORD, lang)
    let seen = 0
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 })
      await page.goto(`${prefix}/staff/patients/new/`)
      const { off, pairs } = await rowsAfterRefusal(
        page,
        async () => {
          await page.getByRole('main').getByRole('textbox').first().fill('Sample')
        },
        lang === 'en' ? /^Create the record/ : /ساختن پرونده/,
      )
      seen += pairs
      expect.soft(off, `the new record at ${String(width)} px`).toEqual([])
    }
    expect(seen, 'some fields stood in one row').toBeGreaterThan(0)
    await context.close()
  })
}
