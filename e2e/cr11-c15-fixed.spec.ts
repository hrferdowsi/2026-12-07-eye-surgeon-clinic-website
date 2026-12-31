// cr-11, build cycle 15: end-to-end tests of the fixes on sit b33288c (cr-11 T61), all through the
// real Worker. Phones in three parts without script (sit7-functional-3-01), a deletion's stamp and
// the login taken off before it (sit7-pen-01), a move without `was` and writes beside a deletion
// (sit7-pen-02), a number typed with "+" in every search (sit8-pen-03), the focus after a new
// password (sit7-accessibility-2-1), and four fixed bugs that no test named. Every test makes its
// own records. The optometrist's hours and the call switch of arch-2 are set on a private server.
import { expect, test, type Browser, type Page } from '@playwright/test'
import { must } from './cr2-support.js'
import {
  BASE,
  DESKTOP_VIEW,
  PHONE_VIEW,
  SEEDED,
  SEED_PASSWORD,
  Actor,
  admin,
  assistant,
  doctor,
  faDigits,
  handBackSearches,
  handBackWebPlaces,
  freeSlot,
  latinDigits,
  loginIdOf,
  mobile,
  newPassword,
  newPatient,
  newStaff,
  officeBooking,
  patientWithLogin,
  q,
  sideways,
  sql,
  uiSignIn,
  visitor,
  word,
  type Patient,
} from './cr8-support.js'
import { WORDS, deskOnScreen, lookup, prefix } from './cr11-lookup-support.js'
import {
  desk as siteDesk,
  handBack,
  newPatient as sitePatient,
  signInPage,
} from './cr11-patient-support.js'
import { allOn, test as siteTest, turnOff } from './cr11-switches-support.js'

const MODES = [
  { name: 'script off', javaScriptEnabled: false },
  { name: 'script on', javaScriptEnabled: true },
]

/** A browser of its own on the portal server, with its own client address. */
async function open(browser: Browser, javaScriptEnabled: boolean, viewport = PHONE_VIEW) {
  const context = await browser.newContext({ ...visitor(), viewport, javaScriptEnabled })
  return { context, page: await context.newPage() }
}

async function signedInPage(
  browser: Browser,
  javaScriptEnabled: boolean,
  user: string,
  password = SEED_PASSWORD,
  pre = '/en',
) {
  const made = await open(browser, javaScriptEnabled)
  await uiSignIn(made.page, user, password, pre)
  await expect(made.page).not.toHaveURL(/\/sign-in\//)
  return made
}

const linesAbout = (action: string, patient: number) =>
  sql(
    `SELECT id FROM audit WHERE action = ${q(action)} AND patient_id = ${String(patient)} ORDER BY id`,
  ).map((r) => Number(r.id))

// The tests of the portal's server. Those of a server of their own stand after this block.
test.describe(() => {
  test.use({ baseURL: BASE })

  // ------------------------------------------------------------ phones (sit7-functional-3-01)

  const part = (page: Page) => ({
    country: page.locator('[name="tel_country"]'),
    code: page.locator('[name="tel_cc"]'),
    number: page.locator('[name="tel"]'),
    was: page.locator('[name="tel_was"]'),
  })

  const digits = (n: number) => String(Math.floor(Math.random() * 10 ** n)).padStart(n, '0')
  /** A German mobile and an Iranian one of made-up digits: the typed number and what is stored. */
  const german = () => {
    const n = `1511${digits(7)}`
    return { typed: n, stored: `+49${n}` }
  }
  const iranian = () => {
    const n = mobile()
    return { typed: n, stored: `+98${n.slice(1)}` }
  }

  /** The tick that keeps the number's country. Its box is hidden on a page served with Iran, and
   *  without script nothing shows it, so it is ticked in the page itself. */
  const remember = (page: Page) =>
    page.locator('input[name="remember_country"]').evaluate((input) => {
      ;(input as HTMLInputElement).checked = true
    })

  /** Fills what a public form asks beside the phone. The time is set in the page itself: which week
   *  is open is not under test. */
  async function fillRest(page: Page, form: 'booking' | 'sign-up', last: string) {
    await page.locator('input[name="first"]').fill('Sample')
    await page.locator('input[name="last"]').fill(last)
    await page.locator('input[name="consent"]').check()
    if (form === 'sign-up') return
    await page.locator('input[name="child"][value="no"]').check()
    const reason = page.locator('[name="reason"]')
    if ((await reason.first().evaluate((e) => e.tagName)) === 'SELECT')
      await reason.selectOption('orbit')
    else await page.locator('[name="reason"][value="orbit"]').check()
    const slot = freeSlot(await page.content())
    await page.locator(`input[name="slot"][value="${slot}"]`).evaluate((input) => {
      ;(input as HTMLInputElement).checked = true
    })
  }

  /** Sends a public form until it is accepted (a time another test took is chosen again), and gives
   *  the number stored for this last name. Gives the time and the day's sign-up place back. */
  async function sendPublic(
    page: Page,
    form: 'booking' | 'sign-up',
    last: string,
    phone: () => Promise<void>,
  ) {
    const path = `/en/${form}/`
    for (let attempt = 0; attempt < 6; attempt += 1) {
      if (form === 'booking') handBackWebPlaces()
      await page.goto(path)
      await fillRest(page, form, last)
      await phone()
      const answer = page.waitForResponse(
        (r) => r.request().method() === 'POST' && new URL(r.url()).pathname.startsWith(path),
      )
      await page
        .locator(`form[method="post"]:has([name="tel"]) button[type="submit"]:not([name])`)
        .last()
        .click()
      const status = (await answer).status()
      if (status === 409) continue
      expect(status, 'the form is accepted').toBeLessThan(400)
      break
    }
    if (form === 'sign-up') {
      sql(
        `DELETE FROM attempt WHERE rowid = (SELECT max(rowid) FROM attempt WHERE kind = 'signup' AND subject LIKE 'day|%')`,
      )
      return sql(`SELECT mobile AS phone FROM patient WHERE last_name = ${q(last)}`)[0]?.phone
    }
    handBackWebPlaces()
    const row = sql(`SELECT id, phone FROM booking WHERE name = ${q(`Sample ${last}`)}`)[0]
    // The time is free again for the other tests.
    if (row) sql(`UPDATE booking SET status = 'cancelled' WHERE id = ${String(row.id)}`)
    return row?.phone
  }

  for (const form of ['booking', 'sign-up'] as const) {
    test(`cr-11-sit7-functional-3-01 (BA-140, R20b, ${form}): script off, a form that opens with a remembered German number's country saves what it shows when only one part is changed`, async ({
      browser,
    }) => {
      const { context, page } = await open(browser, false)
      const p = part(page)
      // The tick stores Germany in this browser.
      const first = german()
      expect(
        await sendPublic(page, form, word(), async () => {
          await p.country.selectOption('DE')
          await p.number.fill(first.typed)
          await remember(page)
        }),
      ).toBe(first.stored)

      const de = german()
      const ir = iranian()
      const kw = `5${digits(7)}`
      for (const [what, choose, cc, typed, stored] of [
        ['the number alone', null, null, de.typed, de.stored],
        ['the country alone, to Iran', 'IR', null, ir.typed, ir.stored],
        ['the country alone, to Kuwait', 'KW', null, kw, `+965${kw}`],
        ['the code alone', null, '98', ir.typed, ir.stored],
      ] as const) {
        const got = await sendPublic(page, form, word(), async () => {
          await expect(p.country).toHaveValue('DE')
          await expect(p.code).toHaveValue('49')
          await expect(p.was).toHaveValue('DE')
          if (choose !== null) await p.country.selectOption(choose)
          if (cc !== null) await p.code.fill(cc)
          await p.number.fill(typed)
          await remember(page)
        })
        expect(got, what).toBe(stored)
        const again = german()
        expect(
          await sendPublic(page, form, word(), async () => {
            await p.country.selectOption('DE')
            await p.code.fill('49')
            await p.number.fill(again.typed)
            await remember(page)
          }),
          'Germany again',
        ).toBe(again.stored)
      }
      await context.close()
    })
  }

  test("cr-11-sit7-functional-3-01 (BA-140, R20b, a person's details): script off, a stored German number of which only one part is changed is saved as shown", async ({
    browser,
  }) => {
    const desk = await assistant()
    const person = await newPatient(desk)
    const { context, page } = await signedInPage(browser, false, SEEDED.assistant)
    const p = part(page)
    const was = german()
    const de = german()
    const ir = iranian()
    const iq = `770${digits(7)}`
    for (const [what, choose, cc, typed, stored] of [
      ['nothing', null, null, null, was.stored],
      ['the number alone', null, null, de.typed, de.stored],
      ['the country alone', 'IR', null, ir.typed, ir.stored],
      ['the code alone', null, '964', iq, `+964${iq}`],
    ] as const) {
      sql(`UPDATE patient SET mobile = '${was.stored}' WHERE id = ${String(person.id)}`)
      await page.goto(`/en/staff/patients/${String(person.id)}/details/`)
      await page.getByText('Edit details', { exact: true }).click()
      await expect(p.country).toHaveValue('DE')
      await expect(p.code).toHaveValue('49')
      await expect(p.number).toHaveValue(was.typed)
      if (choose !== null) await p.country.selectOption(choose)
      if (cc !== null) await p.code.fill(cc)
      if (typed !== null) await p.number.fill(typed)
      const answer = page.waitForResponse((r) => r.request().method() === 'POST')
      await page.getByRole('button', { name: 'Save changes', exact: true }).click()
      expect((await answer).status(), what).toBe(303)
      expect(
        sql(`SELECT mobile FROM patient WHERE id = ${String(person.id)}`)[0]?.mobile,
        what,
      ).toBe(stored)
    }
    await context.close()
    await desk.close()
  })

  // ------------------------------------------------------------ the deletion (sit7-pen-01)

  const erasePath = (pid: number) => `/en/staff/admin/patients/${String(pid)}/erase/`

  async function answerErase(page: Page, number: string) {
    await page.getByRole('radio', { name: 'By phone', exact: true }).check()
    await page.getByRole('checkbox', { name: 'I have checked who is asking.', exact: true }).check()
    await page.getByLabel('To confirm, enter the patient number.', { exact: true }).fill(number)
    await page.getByRole('button', { name: 'Delete for good', exact: true }).click()
  }

  for (const mode of MODES) {
    test(`cr-11-sit7-pen-01 (BA-104, contract Q11 d, ${mode.name}): an erase without "shown" is refused and writes nothing, and the page that comes back deletes`, async ({
      browser,
    }) => {
      const desk = await assistant()
      const made = await patientWithLogin(desk)
      const stored = () =>
        sql(
          `SELECT deleted_at, first_name, last_name, mobile FROM patient WHERE id = ${String(made.id)}`,
        )[0]
      const before = stored()
      const { context, page } = await signedInPage(browser, mode.javaScriptEnabled, SEEDED.admin)
      await page.goto(erasePath(made.id))
      const shown = page.locator('input[name="shown"]')
      await expect(shown).toHaveCount(1)
      await shown.evaluate((e) => {
        e.remove()
      })
      const refused = page.waitForResponse((r) => r.request().method() === 'POST')
      await answerErase(page, made.number)
      expect((await refused).status()).toBe(409)
      await expect(page.getByRole('alert')).toContainText('nothing has been deleted')
      expect(stored(), 'nothing written').toEqual(before)
      expect(linesAbout('patient_erase', made.id)).toEqual([])
      expect((await made.actor.get('/en/portal/')).status(), 'the login stands').toBe(200)

      // The page that came back carries its own `shown`.
      await answerErase(page, made.number)
      await expect(page).toHaveURL(/\/en\/staff\/admin\/(#done)?$/)
      expect(stored()?.deleted_at).not.toBeNull()
      expect(linesAbout('patient_erase', made.id)).toHaveLength(1)
      await context.close()
      await Promise.all([desk.close(), made.actor.close()])
    })
  }

  for (const child of [false, true]) {
    test(`cr-11-sit7-pen-01 (BA-104, R103, Q11 f): a login taken off the record before the deletion loses the email${child ? ', and still opens the child' : ' and the number'}`, async () => {
      const [desk, boss] = await Promise.all([assistant(), admin()])
      const made = await patientWithLogin(desk)
      const email = `${word()}@example.com`
      const login = loginIdOf(made.number)
      sql(`UPDATE patient SET email = ${q(email)} WHERE id = ${String(made.id)}`)
      sql(`UPDATE login SET email = ${q(email)} WHERE id = ${String(login)}`)
      const links = `/en/staff/patients/${String(made.id)}/links/`
      if (child) {
        const other = await newPatient(desk)
        const added = await desk.post(`/en/staff/patients/${String(other.id)}/links/`, {
          op: 'add',
          login: made.number,
          rel: 'child',
        })
        expect(added.status(), 'the child is linked').toBe(303)
      }
      expect(
        (await desk.post(links, { op: 'remove', login: String(login) })).status(),
        'the link is removed',
      ).toBe(303)

      const page = await (await boss.get(erasePath(made.id))).text()
      const shown = must(/name="shown" value="([^"]+)"/.exec(page)?.[1], "the page's shown")
      const erased = await boss.post(erasePath(made.id), {
        asked_by: 'phone',
        checked: 'yes',
        patient_no: made.number,
        shown,
      })
      expect(erased.status()).toBe(303)

      const row = JSON.stringify(sql(`SELECT * FROM login WHERE id = ${String(login)}`))
      expect(row, 'the email is in no login').not.toContain(email)
      expect(sql(`SELECT id FROM login WHERE email = ${q(email)}`)).toEqual([])
      const visitorClient = await Actor.make()
      expect((await visitorClient.signIn(email, made.password)).status(), 'by email').toBe(401)
      const byNumber = await visitorClient.signIn(made.number, made.password)
      if (child) {
        expect(byNumber.status(), "the child's account still opens").toBe(303)
      } else {
        expect(byNumber.status(), 'by number, as an unknown account').toBe(401)
        expect(sql(`SELECT id FROM login WHERE sign_in = ${q(made.number)}`)).toEqual([])
      }
      await Promise.all([desk.close(), boss.close(), made.actor.close(), visitorClient.close()])
    })
  }

  // ------------------------------------------------------------ the move's `was` (sit7-pen-02)

  const bookingRow = (id: number) =>
    must(sql(`SELECT starts_at, doctor_id FROM booking WHERE id = ${String(id)}`)[0], 'the booking')
  const moveLines = (id: number) =>
    sql(
      `SELECT id FROM audit WHERE action = 'booking_move'
         AND patient_id = (SELECT patient_id FROM booking WHERE id = ${String(id)})`,
    )

  /** Opens the day that holds one of the free times, chooses it and saves. */
  async function moveToAnother(page: Page) {
    const slot = freeSlot(await page.content())
    const choice = page.locator(`input[name="slot"][value="${slot}"]`)
    const days = page.locator('details').filter({ has: choice })
    // A day can be open already: pressing its line again would close it.
    for (const day of await days.all()) {
      if ((await day.getAttribute('open')) === null) await day.locator('summary').first().click()
    }
    await page.locator('label').filter({ has: choice }).click()
    await expect(choice).toBeChecked()
    const answer = page.waitForResponse((r) => r.request().method() === 'POST')
    await page.getByRole('button', { name: 'Save the new time', exact: true }).click()
    return { status: (await answer).status(), slot }
  }

  for (const mode of MODES) {
    test(`cr-11-sit7-pen-02 (BA-158, contract Q22, ${mode.name}): a move without "was" is refused and writes nothing, and the page that comes back moves`, async ({
      browser,
    }) => {
      const desk = await assistant()
      const p = await newPatient(desk)
      const visit = await officeBooking(`Sample ${p.last}`, p.tel)
      const linked = await desk.post(`/staff/bookings/${String(visit.id)}/link/`, {
        patient: String(p.id),
      })
      expect(linked.status()).toBe(303)
      const before = bookingRow(visit.id)
      const { context, page } = await signedInPage(
        browser,
        mode.javaScriptEnabled,
        SEEDED.assistant,
      )
      const path = `/en/staff/bookings/${String(visit.id)}/time/`
      await page.goto(path)
      const was = page.locator('input[name="was"]')
      await expect(was).toHaveCount(1)
      await was.evaluate((e) => {
        e.remove()
      })
      expect((await moveToAnother(page)).status).toBe(409)
      await expect(page.getByRole('alert')).toContainText('Nothing was')
      expect(bookingRow(visit.id), 'nothing written').toEqual(before)
      expect(moveLines(visit.id)).toEqual([])

      // The ordinary way, from the page that came back.
      await expect(was).toHaveCount(1)
      let moved = await moveToAnother(page)
      for (let i = 0; i < 3 && moved.status === 409; i += 1) moved = await moveToAnother(page)
      expect(moved.status).toBeLessThan(400)
      await expect.poll(() => bookingRow(visit.id).starts_at).not.toBe(before.starts_at)
      expect(moveLines(visit.id)).toHaveLength(1)
      await context.close()
      await desk.close()
    })
  }

  // ------------------------------------------------------------ writes beside a deletion

  /** A record with one visit seen on a day of its own, its payment of 1000, and a shared-able
   *  general note; and the admin's answers to its erase page, ready to send. */
  async function beside(desk: Actor, doc: Actor, boss: Actor) {
    const p = await newPatient(desk)
    const visit = await officeBooking(`Sample ${p.last}`, p.tel)
    const linked = await desk.post(`/staff/bookings/${String(visit.id)}/link/`, {
      patient: String(p.id),
    })
    expect(linked.status()).toBe(303)
    const at = Date.parse('2026-12-07T05:00:00+03:30') / 1000 + visit.id
    sql(
      `UPDATE booking SET starts_at = ${String(at)}, ends_at = ${String(at + 1)},
         visit_state = 'seen', arrived_at = ${String(at)}, seen_at = ${String(at)}
       WHERE id = ${String(visit.id)}`,
    )
    const pay = (amount: string) =>
      desk.post(`/en/staff/bookings/${String(visit.id)}/payment/`, {
        paid: 'paid',
        amount,
        pay_method: 'cash',
      })
    expect((await pay('1000')).status(), 'the first payment').toBe(303)
    const text = `Sample note ${word()}`
    const written = await doc.post(`/en/staff/patients/${String(p.id)}/care/`, { text })
    expect(written.status(), 'the note').toBe(303)
    const note = Number(
      must(sql(`SELECT id FROM note WHERE patient_id = ${String(p.id)}`)[0], 'the note').id,
    )
    const path = erasePath(p.id)
    const html = await (await boss.get(path)).text()
    const form = {
      csrf: await boss.csrf(),
      asked_by: 'phone',
      checked: 'yes',
      patient_no: p.number,
      shown: must(/name="shown" value="([^"]+)"/.exec(html)?.[1], "the page's shown"),
    }
    const money = () =>
      sql(`SELECT amount FROM payment WHERE booking_id = ${String(visit.id)}`)[0]?.amount
    const row = () => must(sql(`SELECT * FROM note WHERE id = ${String(note)}`)[0], 'note')
    return {
      p,
      pay,
      share: () => doc.post(`/en/staff/notes/${String(note)}/share/`),
      erase: () => boss.send(path, form),
      money,
      row,
    }
  }

  test('cr-11-sit7-pen-02 (contract Q11 d, P14): a payment and a sharing sent for a record that is deleted write nothing', async () => {
    const [desk, doc, boss] = await Promise.all([assistant(), doctor(), admin()])
    const s = await beside(desk, doc, boss)
    expect((await s.erase()).status()).toBe(303)
    const note = s.row()
    expect((await s.pay('2000')).status(), 'the payment').toBe(404)
    expect((await s.share()).status(), 'the sharing').toBe(404)
    expect(s.money()).toBe(1000)
    expect(s.row()).toEqual(note)
    expect(linesAbout('payment_correct', s.p.id)).toEqual([])
    expect(linesAbout('note_share', s.p.id)).toEqual([])
    await Promise.all([desk.close(), doc.close(), boss.close()])
  })

  test('cr-11-sit7-pen-02 (contract Q11 d, P14): a payment and a sharing sent at the same moment as the deletion write nothing after it', async () => {
    const [desk, doc, boss] = await Promise.all([assistant(), doctor(), admin()])
    let deleted = 0
    // How long after the deletion the two writes leave, in ms: the input of the race, not a wait.
    // Whichever comes first, the assertions hold.
    for (const lag of [0, 3, 8, 15, 30, 400]) {
      const s = await beside(desk, doc, boss)
      const later = <T>(send: () => Promise<T>) =>
        new Promise<T>((resolve, reject) => {
          setTimeout(() => void send().then(resolve, reject), lag)
        })
      const [erased, paid, shared] = await Promise.all([
        s.erase(),
        later(() => s.pay('2000')),
        later(s.share),
      ])
      for (const answer of [erased, paid, shared]) expect(answer.status()).toBeLessThan(500)
      const gone = linesAbout('patient_erase', s.p.id)[0]
      if (gone !== undefined) deleted += 1
      const paidLines = linesAbout('payment_correct', s.p.id)
      const sharedLines = linesAbout('note_share', s.p.id)
      for (const line of [...paidLines, ...sharedLines])
        expect(line, `no line after the deletion (lag ${String(lag)})`).toBeLessThan(
          gone ?? Infinity,
        )
      // What has no history line was not written.
      expect(s.money(), `the payment, lag ${String(lag)}`).toBe(paidLines.length ? 2000 : 1000)
      expect(Boolean(s.row().shared_at), `the sharing, lag ${String(lag)}`).toBe(
        sharedLines.length > 0,
      )
    }
    expect(deleted, 'the deletion went through in at least one round').toBeGreaterThan(0)
    await Promise.all([desk.close(), doc.close(), boss.close()])
  })

  // ------------------------------------------------------------ "+" and digits (sit8-pen-03)

  test('cr-11-sit8-pen-03 (BA-124, Q15): "+" with four, five and six digits answers in every search, with the right people', async () => {
    test.setTimeout(240_000)
    const desk = await assistant()
    const boss = await newStaff('admin')
    const who = boss.actor
    const [one, two] = [await newPatient(desk), await newPatient(desk)]
    // Numbers under a code no other test stores, different from the fourth digit on.
    const d = Math.floor(Math.random() * 5)
    const tail = digits(6)
    const mine = `883${String(d)}55${tail}`
    const other = `883${String(d + 5)}55${tail}`
    sql(`UPDATE patient SET mobile = '+${mine}' WHERE id = ${String(one.id)}`)
    sql(`UPDATE patient SET mobile = '+${other}' WHERE id = ${String(two.id)}`)
    const visit = await officeBooking()
    const login = loginIdOf(boss.email)

    const searches: [string, (text: string) => ReturnType<Actor['post']>][] = [
      ['the Patients page', (t) => who.post('/en/staff/find/', { q: t })],
      ['link a visit', (t) => who.post(`/en/staff/bookings/${String(visit.id)}/link/`, { q: t })],
      [
        'a phone booking',
        (t) => who.post('/en/staff/bookings/', { find: 'patient', patient_q: t }),
      ],
      ['merge', (t) => who.post('/en/staff/admin/merge/compare/', { find: 'keep', keep_q: t })],
      [
        'a new message',
        (t) => who.post('/en/staff/messages/new/', { find: 'patient', patient_q: t }),
      ],
      ...['find', 'visit', 'check_in', 'merge', 'message'].map(
        (place): [string, (text: string) => ReturnType<Actor['post']>] => [
          `suggestions, ${place}`,
          (t) => who.post('/en/staff/suggest/patients/', { q: t, place }),
        ],
      ),
    ]
    for (const [where, search] of searches) {
      const spaced = `+${mine.slice(0, 2)} ${mine.slice(2, 3)}-${mine.slice(3, 5)}`
      for (const typed of [
        `+${mine.slice(0, 4)}`,
        `+${mine.slice(0, 5)}`,
        `+${mine.slice(0, 6)}`,
        `+${faDigits(mine.slice(0, 5))}`,
        spaced,
      ]) {
        handBackSearches()
        sql(`DELETE FROM attempt WHERE kind = 'suggest' AND subject = '${String(login)}'`)
        const answer = await search(typed)
        const said = `${where}, typed ${latinDigits(typed)}`
        expect(answer.status(), said).toBe(200)
        const html = await answer.text()
        expect(html, said).toContain(one.last)
        expect(html, said).not.toContain(two.last)
      }
    }
    await Promise.all([desk.close(), who.close()])
  })

  // ------------------------------------------------------------ focus (sit7-accessibility-2-1)

  for (const mode of MODES) {
    for (const lang of ['fa', 'en'] as const) {
      test(`cr-11-sit7-accessibility-2-1 (WCAG 2.4.3, 4.1.3, ${lang}, ${mode.name}): after "Save the new password" by keyboard the focus is on the success message`, async ({
        browser,
      }) => {
        const desk = await assistant()
        const me = await patientWithLogin(desk)
        const { context, page } = await signedInPage(
          browser,
          mode.javaScriptEnabled,
          me.number,
          me.password,
          prefix(lang),
        )
        await page.goto(`${prefix(lang)}/password/`)
        const form = page.getByRole('main').locator('form:has(input[type="password"])')
        const fields = form.locator('input[type="password"]')
        await expect(fields).toHaveCount(3)
        const next = newPassword()
        await fields.nth(0).fill(me.password)
        await fields.nth(1).fill(next)
        await fields.nth(2).fill(next)
        const save = form.locator('button[type="submit"]')
        for (let i = 0; i < 6; i += 1) {
          await page.keyboard.press('Tab')
          if (await save.evaluate((e) => e === document.activeElement)) break
        }
        await expect(save).toBeFocused()
        await page.keyboard.press('Enter')
        await expect(page).toHaveURL(/\/portal\/#done$/)
        await expect(page.locator('#done')).toBeFocused()
        await expect(page.locator('#done')).toHaveRole('status')
        expect(await sideways(page)).toBe(0)
        await context.close()
        await Promise.all([desk.close(), me.actor.close()])
      })
    }
  }

  // ------------------------------------------------------------ four bugs no test named

  for (const lang of ['fa', 'en'] as const) {
    test(`cr-11-sit4-functional-3-01 (BA-130, R106, ${lang}): at the hourly limit the look-up says suggestions are paused "for now", not for a minute, and Search works`, async ({
      page,
    }) => {
      await page.setViewportSize(DESKTOP_VIEW)
      const desk = await deskOnScreen(page, 'assistant', lang)
      const office = await assistant()
      const p = await newPatient(office)
      // 600 look-ups of this login, ten minutes before the server's fixed clock: past the minute's
      // limit's window and inside the hour's.
      const at = Date.parse('2026-12-12T08:00:00+03:30') / 1000 - 600
      sql(
        `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 600)
         INSERT INTO attempt (kind, subject, at) SELECT 'suggest', '${String(desk.id)}', ${String(at)} FROM n`,
      )
      await page.goto(`${prefix(lang)}/staff/find/`)
      const { field } = lookup(page, lang, 'find')
      await field.pressSequentially(p.last.slice(0, 4))
      const main = page.getByRole('main')
      await expect(main.getByRole('status').filter({ hasText: /\S/ })).toHaveText(
        WORDS[lang].paused,
      )
      await expect(main).not.toContainText(lang === 'en' ? 'for a minute' : 'برای یک دقیقه')
      await field.fill(p.last)
      await field.press('Escape')
      await main.getByRole('button', { name: WORDS[lang].search, exact: true }).click()
      await expect(main.getByRole('listitem').filter({ hasText: p.last })).toHaveCount(1)
      sql(`DELETE FROM attempt WHERE kind = 'suggest' AND subject = '${String(desk.id)}'`)
      await office.close()
      await desk.actor.close()
    })
  }

  for (const mode of MODES) {
    test(`cr-11-sit7-accessibility-1 (DS-111, ${mode.name}): the erase page's red button is described by the "cannot be undone" line`, async ({
      browser,
    }) => {
      const desk = await assistant()
      const p = await newPatient(desk)
      for (const [lang, pre, button, words] of [
        ['en', '/en', 'Delete for good', /This cannot be undone\./],
        ['fa', '', 'پاک کردن برای همیشه', /این کار برگشت ندارد\./],
      ] as const) {
        const { context, page } = await signedInPage(
          browser,
          mode.javaScriptEnabled,
          SEEDED.admin,
          SEED_PASSWORD,
          pre,
        )
        await page.goto(`${pre}/staff/admin/patients/${String(p.id)}/erase/`)
        await expect(
          page.getByRole('button', { name: button, exact: true }),
          lang,
        ).toHaveAccessibleDescription(words)
        await context.close()
      }
      await desk.close()
    })
  }

  for (const lang of ['fa', 'en'] as const) {
    test(`cr-11-sit5-accessibility-2-2 (WCAG 2.4.3, ${lang}): "Compare the two records", sent by keyboard, opens with the focus on the heading`, async ({
      page,
    }) => {
      const desk = await assistant()
      const [keep, other]: Patient[] = [await newPatient(desk), await newPatient(desk)]
      await uiSignIn(page, SEEDED.admin, SEED_PASSWORD, prefix(lang))
      await expect(page).toHaveURL(/\/staff\//)
      await page.goto(`${prefix(lang)}/staff/admin/merge/`)
      const boxes = page.getByRole('main').getByRole('combobox')
      for (const record of [must(keep, 'keep'), must(other, 'other')]) {
        const name = must(
          await boxes.first().evaluate((e) => (e as HTMLInputElement).labels?.[0]?.textContent),
          "the look-up's label",
        )
        const box = page.getByRole('combobox', { name: name.trim(), exact: true })
        await box.fill(record.number)
        const shownNumber = lang === 'fa' ? faDigits(record.number) : record.number
        await page.getByRole('option').filter({ hasText: shownNumber, visible: true }).click()
        await expect(box).toBeHidden()
      }
      const compare = page
        .getByRole('main')
        .locator('form:has([name="keep"]) button[type="submit"]:not([name]):not([aria-hidden])')
      await compare.focus()
      await page.keyboard.press('Enter')
      const heading = page.getByRole('heading', { level: 1 })
      await expect(page.getByRole('main')).toContainText(must(keep, 'keep').last)
      await expect(page.getByRole('main')).toContainText(must(other, 'other').last)
      await expect(heading).toBeFocused()
      await desk.close()
    })
  }
})

// ------------------------------------------------------------ a booking sent again (arch-2)

siteTest(
  'cr-11-arch-2 (contract Q20, BA-148): an optometrist booking sent again is answered "already sent", also with the optometrist inactive and call requests off, and makes no second booking',
  async ({ site, page }) => {
    siteTest.setTimeout(300_000)
    const office = await siteDesk(site)
    const me = await sitePatient(site, office)
    await office.dispose()
    // Doctor 3 is the seeded optometrist: hours of its own, every day of the week.
    const days = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
    site.sql(
      `INSERT INTO doctor_hours (id, doctor_id, weekday, opens, closes, slot_minutes) VALUES ${days
        .map((d, i) => `(${String(930_000 + i)}, 3, '${d}', '09:00', '12:00', 30)`)
        .join(', ')}`,
    )
    const bookings = () =>
      Number(
        site.sql(`SELECT count(*) AS n FROM booking WHERE patient_id = ${String(me.id)}`)[0]?.n,
      )
    try {
      await signInPage(page, me, 'en')
      await page.goto('/en/portal/book/')
      await page.getByRole('radio', { name: /^The optometrist/ }).check()
      await page.locator('main form button[type="submit"]').click()
      const form = page.locator('main form[data-weeks][action*="/portal/book/confirm/"]')
      const slot = form.locator('input[type="radio"][name="slot"]:not([disabled])').last()
      await slot.evaluate((input) => {
        ;(input as HTMLInputElement).checked = true
      })
      const sent = await form.evaluate((f) =>
        Object.fromEntries(
          [...new FormData(f as HTMLFormElement)].map(([k, v]) => [k, v as string]),
        ),
      )
      const send = () =>
        page.request.post('/en/portal/book/confirm/', {
          form: sent,
          headers: { Origin: site.base },
          maxRedirects: 0,
        })
      const first = await send()
      expect(first.status(), 'the booking').toBe(303)
      expect(bookings()).toBe(1)

      const again = async (when: string) => {
        const answer = await send()
        expect(answer.status(), when).toBe(409)
        const html = await answer.text()
        expect(html, when).toContain('already sent')
        expect(bookings(), when).toBe(1)
      }
      await again('sent again')
      site.sql('UPDATE doctor SET active = 0 WHERE id = 3')
      await again('the optometrist inactive')
      await turnOff(site, 'call.public')
      await again('and call requests off')
    } finally {
      allOn(site)
      site.sql('UPDATE doctor SET active = 1 WHERE id = 3')
      site.sql('DELETE FROM doctor_hours WHERE id BETWEEN 930000 AND 930006')
      handBack(site)
    }
  },
)
