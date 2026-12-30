// cr-11-T94: the look-up by keyboard, on the Patients page and the phone visit, in Persian and
// English, BA-123 to BA-130 (R106). Every test signs in a staff login of its own (the limit of
// suggestion requests is per login) and makes the records it looks for. A visit that is saved has
// a day and time of its own, from the list below; the choice of month and day is not tested here.
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { WCAG_TAGS } from '../web/e2e/support/page-check.js'
import {
  Actor,
  BASE,
  DESKTOP_VIEW,
  PHONE_VIEW,
  SEEDED,
  SEED_PASSWORD,
  VIEWS,
  admin,
  assistant,
  clientAddress,
  faDigits,
  loginIdOf,
  mobile,
  nationalCode,
  newPatient,
  newStaff,
  patientWithLogin,
  q,
  settled,
  sideways,
  sql,
  uiSignIn,
  word,
} from './cr8-support.js'
import {
  LANGS,
  WORDS,
  actorOfDesk,
  choose,
  deskOnScreen,
  faWord,
  lookup,
  prefix,
  typeAndAnswer,
  visitPath,
  type Lang,
} from './cr11-lookup-support.js'

test.use({ baseURL: BASE, locale: 'fa' })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

/** The times this spec books, on office days of late 2027 that no other spec uses. */
const TIMES = {
  chosen: {
    fa: ['2027-10-02', '1600'],
    en: ['2027-10-02', '1615'],
  },
  noScript: {
    fa: ['2027-10-02', '1630'],
    en: ['2027-10-02', '1645'],
  },
  /** Nothing is saved at these two. */
  look: ['2027-10-06', '1600'],
  refused: ['2027-10-06', '1615'],
} as const

/** The day of a saved visit: one week later for each repetition of a run with `--repeat-each`,
 *  which shares the database. */
const dayFor = (date: string, repeat: number) =>
  new Date(Date.parse(date) + repeat * 7 * 86_400_000).toISOString().slice(0, 10)

const findPath = (lang: Lang) => `${prefix(lang)}/staff/find/`
const main = (page: Page) => page.getByRole('main')
const axe = async (page: Page) => {
  await settled(page)
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze()
  return violations.map((v) => `${v.id}: ${v.nodes.map((n) => String(n.target)).join(', ')}`)
}

/** `count` records that share a surname no other test has. */
async function records(count: number, fields: Record<string, string> = {}) {
  const desk = await assistant()
  const last = fields.last ?? word()
  const made = []
  for (let i = 0; i < count; i += 1) made.push(await newPatient(desk, { ...fields, last }))
  await desk.close()
  return { last, made }
}

const bookingAt = (date: string, time: string) =>
  sql(
    `SELECT patient_id, name, phone FROM booking WHERE status = 'booked' AND starts_at = unixepoch('${date} ${time.slice(0, 2)}:${time.slice(2)}:00', '-210 minutes')`,
  )

async function fillRest(page: Page) {
  await page
    .getByRole('group', { name: 'Is this booking for a child?' })
    .getByRole('radio', { name: 'No', exact: true })
    .check()
  await page.getByLabel('Reason for the visit').selectOption('orbit')
}

// ---------- BA-123: what is shown ----------

for (const role of ['admin', 'assistant', 'doctor'] as const) {
  test(`BA-123: signed in as ${role}, a suggestion and the server's answer hold the name, number, birth year, last four digits and marks, and nothing else`, async ({
    page,
  }) => {
    const nid = nationalCode()
    const tel = mobile()
    const landline = `021${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`
    const email = `${word()}@example.com`
    const address = `Sample ${word()} street`
    const insurance = `77${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`
    const last = word()
    const desk = await assistant()
    const dated = await newPatient(desk, {
      first: 'Dated',
      last,
      tel,
      nid,
      landline,
      email,
      address,
      insurance_no: insurance,
      birth_day: '10',
      birth_month: '5',
      birth_year: '1350',
    })
    const undated = await newPatient(desk, { first: 'Undated', last })
    await desk.close()
    await deskOnScreen(page, role)
    await page.goto(findPath('en'))
    const { field, options } = lookup(page, 'en', 'find')
    const { status, body } = await typeAndAnswer(page, field, last)
    expect(status).toBe(200)
    await expect(options).toHaveCount(2)
    const year = String(
      sql(`SELECT birth_date FROM patient WHERE id = ${String(dated.id)}`)[0]?.birth_date,
    ).slice(0, 4)
    await expect(options.filter({ hasText: dated.number })).toHaveAccessibleName(
      new RegExp(
        `^Dated ${last} ${WORDS.en.number} ${dated.number} ${WORDS.en.born} ${year} ${WORDS.en.tel} ${tel.slice(-4)}( ${WORDS.en.unverified})?$`,
      ),
    )
    await expect(options.filter({ hasText: undated.number })).toHaveAccessibleName(
      new RegExp(
        `^Undated ${last} ${WORDS.en.number} ${undated.number} ${WORDS.en.tel} ${undated.tel.slice(-4)}( ${WORDS.en.unverified})?$`,
      ),
    )
    for (const secret of [tel, tel.slice(1), landline, email, nid, address, insurance]) {
      expect(body, `the answer holds ${secret}`).not.toContain(secret)
    }
    // Beside the words, an option holds only the record's id.
    const attributes = [...body.matchAll(/\sdata-[a-z-]+="([^"]*)"/g)].map((m) => m[1] ?? '')
    expect(
      attributes.filter(
        (v) => /^\d{4,}$/.test(v) && v !== String(dated.id) && v !== String(undated.id),
      ),
    ).toEqual([])
  })
}

test('BA-123: a patient login, and a request with no session, get a refusal and no names', async () => {
  const desk = await assistant()
  const target = await newPatient(desk)
  const patient = await patientWithLogin(desk)
  await desk.close()
  for (const place of ['find', 'visit']) {
    const form = { q: target.last, place }
    const asPatient = await patient.actor.post('/en/staff/suggest/patients/', form)
    expect(asPatient.status(), place).toBe(403)
    expect(await asPatient.text()).not.toContain(target.number)
    const nobody = await Actor.make()
    const answer = await nobody.send('/en/staff/suggest/patients/', { csrf: 'none', ...form })
    expect([303, 401, 403], place).toContain(answer.status())
    expect(await answer.text()).not.toContain(target.last)
    await nobody.close()
  }
  await patient.actor.close()
})

test('BA-123: a doctor, who does not book by phone, gets no names for the phone visit', async () => {
  const { last, made } = await records(1)
  const staff = await newStaff('doctor')
  const answer = await staff.actor.post('/en/staff/suggest/patients/', { q: last, place: 'visit' })
  expect(answer.status()).toBe(403)
  expect(await answer.text()).not.toContain(made[0]?.number ?? 'no record')
  await staff.actor.close()
})

// ---------- BA-124: when it suggests and what it finds ----------

test('BA-124: one letter or three digits suggest nothing; a name in either script and the digits of a number, a phone and a national code find the record', async ({
  page,
}) => {
  const suffix = faWord()
  const latin = word()
  const tel = mobile()
  const nid = nationalCode()
  const desk = await assistant()
  // Not newPatient(): the server stores these letters in their Persian form.
  const made = await desk.post('/staff/patients/new/', {
    first: 'أم\u064aنة',
    last: `الطائ\u064a ${suffix}`,
    first_en: 'Amina',
    last_en: `Altaei ${latin}`,
    tel,
    nid,
    consent: 'on',
    anyway: 'yes',
  })
  expect(made.status()).toBe(303)
  await desk.close()
  const [p] = sql(`SELECT id FROM patient WHERE national_code = ${q(nid)}`)
  // A number of its own start, so that the other tests' records do not fill the eight places.
  const number = `88${String(Math.floor(Math.random() * 1e5)).padStart(5, '0')}`
  sql(`UPDATE issued_number SET number = ${q(number)} WHERE patient_id = ${String(p?.id)}`)
  await deskOnScreen(page)
  await page.goto(findPath('en'))
  const { field, list, options } = lookup(page, 'en', 'find')
  const asked: string[] = []
  page.on('request', (r) => {
    if (r.url().includes('/staff/suggest/')) {
      asked.push(new URLSearchParams(r.postData() ?? '').get('q') ?? '')
    }
  })
  for (const short of ['ا', number.slice(0, 3)]) {
    await field.fill(short)
    await expect(field).toHaveAttribute('aria-expanded', 'false')
    await expect(list).toBeHidden()
  }
  const hers = options.filter({ hasText: number })
  const finds = [
    'امی',
    suffix.slice(0, 6),
    `Altaei ${latin}`,
    number.slice(0, 4),
    tel.slice(-4),
    faDigits(tel.slice(-4)),
    tel.slice(0, 7),
    nid,
  ]
  for (const term of finds) {
    await typeAndAnswer(page, field, term)
    await expect(hers, term).toHaveCount(1)
  }
  // Nothing was asked for the two texts that are too short.
  expect(asked).toEqual(finds)
  // Its first four digits do not find a phone, and nine digits of a national code find nobody.
  for (const term of [tel.slice(0, 4), nid.slice(0, 9)]) {
    const { body } = await typeAndAnswer(page, field, term)
    expect(body, term).not.toContain(latin)
    expect(body, term).not.toContain(suffix)
  }
})

test('BA-124: with 12 matches, 8 show and a line says that Search shows them all', async ({
  page,
}) => {
  const { last } = await records(12)
  await deskOnScreen(page)
  await page.goto(findPath('en'))
  const { field, options } = lookup(page, 'en', 'find')
  await field.fill(last)
  await expect(options).toHaveCount(8)
  await expect(main(page).getByText('The first 8. Press Search to see all.').first()).toBeVisible()
  await field.press('Enter')
  await expect(main(page).getByRole('listitem').filter({ hasText: last })).toHaveCount(12)
})

test('BA-124: an archived record is suggested only on the Patients page with "include archived" on, a sealed or deleted one never', async ({
  page,
}) => {
  const { last, made } = await records(3)
  const [archived, sealed, deleted] = made
  sql(`UPDATE patient SET archived_at = 1 WHERE id = ${String(archived?.id)}`)
  // A sealed record is a deleted one that keeps who it was (R103).
  sql(
    `UPDATE patient SET sealed_at = 1, deleted_at = 1, archived_at = 1 WHERE id = ${String(sealed?.id)}`,
  )
  sql(`UPDATE patient SET deleted_at = 1 WHERE id = ${String(deleted?.id)}`)
  await deskOnScreen(page)
  await page.goto(findPath('en'))
  const { field, options } = lookup(page, 'en', 'find')
  const off = await typeAndAnswer(page, field, last)
  // The answer repeats what was typed, so the records are told by their numbers.
  for (const record of made) expect(off.body).not.toContain(record.number)
  await expect(options.filter({ hasText: last })).toHaveCount(0)

  await field.fill('')
  await page.getByRole('checkbox', { name: WORDS.en.archived }).press('Space')
  await typeAndAnswer(page, field, last)
  await expect(options.filter({ hasText: last })).toHaveCount(1)
  await expect(options.filter({ hasText: archived?.number ?? '' })).toContainText(
    WORDS.en.archivedMark,
  )

  await page.goto(visitPath('en', ...TIMES.look))
  const pick = lookup(page, 'en', 'pick')
  const visit = await typeAndAnswer(page, pick.field, last)
  expect(visit.status).toBe(200)
  expect(visit.body).not.toContain(archived?.number ?? '')
})

test('BA-124: while the admin acts as an assistant, the look-up gives what the assistant gets', async () => {
  const { last, made } = await records(1)
  sql(`UPDATE patient SET archived_at = 1 WHERE id = ${String(made[0]?.id)}`)
  const other = await records(1, { last: word() })
  const staff = await newStaff('assistant')
  const boss = await admin()
  const started = await boss.post(`/en/staff/admin/act/${String(loginIdOf(staff.email))}/`, {
    reason: 'Checking the look-up',
  })
  expect(started.status()).toBe(303)
  for (const [term, place] of [
    [last, 'visit'],
    [other.last, 'find'],
    [other.last, 'visit'],
  ] as const) {
    const form = { q: term, place }
    const asAssistant = await staff.actor.post('/en/staff/suggest/patients/', form)
    const asActing = await boss.post('/en/staff/suggest/patients/', form)
    expect(asActing.status()).toBe(asAssistant.status())
    expect(await asActing.text(), `${term} ${place}`).toBe(await asAssistant.text())
  }
  await Promise.all([boss.close(), staff.actor.close()])
})

// ---------- BA-125, BA-127, BA-128: keyboard, names, choosing ----------

for (const lang of LANGS) {
  for (const view of VIEWS) {
    test(`BA-127, BA-128, BA-125 (${lang}, ${view.name}): the keys move, close and choose in the Patients page's list, the field names what is highlighted, and Enter opens the record`, async ({
      page,
    }) => {
      await page.setViewportSize(view.viewport)
      const { last, made } = await records(10)
      await deskOnScreen(page, 'assistant', lang)
      await page.goto(findPath(lang))
      const { field, list, options } = lookup(page, lang, 'find')
      await expect(field).toHaveAttribute('aria-expanded', 'false')
      await field.focus()
      await field.fill(last)
      await expect(options).toHaveCount(8)
      await expect(field).toHaveAttribute('aria-expanded', 'true')
      await expect(field).toHaveAttribute('aria-controls', (await list.getAttribute('id')) ?? '-')
      await expect(field).not.toHaveAttribute('aria-activedescendant')
      await expect(page.getByRole('status').filter({ hasText: /\S/ })).toHaveText(
        lang === 'en' ? /^The first 8\. Press Search to see all\. / : /^۸ مورد اول\./,
      )
      // The option's name: name, number, then the last four digits, in the page's language.
      const shown = (s: string) => (lang === 'fa' ? faDigits(s) : s)
      const newest = made[9]
      await expect(options.filter({ hasText: shown(newest?.number ?? '') })).toHaveAccessibleName(
        new RegExp(
          `^Sample ${last} ${WORDS[lang].number} ${shown(newest?.number ?? '')} ${WORDS[lang].tel} ${shown(newest?.tel.slice(-4) ?? '')}( ${WORDS[lang].unverified})?$`,
        ),
      )

      const inView = async (at: number) => {
        const option = options.nth(at)
        await expect(field).toBeFocused()
        await expect(field).toHaveAttribute(
          'aria-activedescendant',
          (await option.getAttribute('id')) ?? '-',
        )
        await expect(list.getByRole('option', { selected: true })).toHaveCount(1)
        await expect(option).toBeInViewport({ ratio: 0.99 })
      }
      for (let i = 0; i < 8; i += 1) {
        await field.press('ArrowDown')
        await inView(i)
      }
      for (let i = 6; i >= 0; i -= 1) {
        await field.press('ArrowUp')
        await inView(i)
      }
      // Marked by more than colour: an outline, at least 3:1 against the ground of the others.
      const mark = await options.nth(0).evaluate((el) => {
        const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number)
        const lum = (c: string) => {
          const [r = 0, g = 0, b = 0] = rgb(c)
            .slice(0, 3)
            .map((v) => v / 255)
            .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
          return 0.2126 * r + 0.7152 * g + 0.0722 * b
        }
        const style = getComputedStyle(el)
        let ground: Element | null = el.nextElementSibling
        while (ground && (rgb(getComputedStyle(ground).backgroundColor)[3] ?? 1) === 0) {
          ground = ground.parentElement
        }
        const a = lum(style.outlineColor)
        const b = lum(ground ? getComputedStyle(ground).backgroundColor : 'rgb(255, 255, 255)')
        return {
          style: style.outlineStyle,
          width: parseFloat(style.outlineWidth),
          contrast: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
        }
      })
      expect(mark.style).not.toBe('none')
      expect(mark.width).toBeGreaterThanOrEqual(2)
      expect(mark.contrast).toBeGreaterThanOrEqual(3)

      // Home, End, Left and Right move in the text: the script keeps none of them from the field.
      const caret = () => field.evaluate((el) => (el as HTMLInputElement).selectionStart)
      await field.evaluate((el) => {
        const kept: string[] = []
        ;(window as unknown as { kept: string[] }).kept = kept
        el.addEventListener('keydown', (e) => {
          const { key, defaultPrevented } = e as KeyboardEvent
          if (defaultPrevented) kept.push(key)
        })
      })
      const [back, on] = lang === 'fa' ? ['ArrowRight', 'ArrowLeft'] : ['ArrowLeft', 'ArrowRight']
      await field.press(back)
      expect(await caret()).toBe(last.length - 1)
      await field.press(on)
      expect(await caret()).toBe(last.length)
      // On macOS a text field does not move the caret by Home and End.
      await field.press('Home')
      if (process.platform !== 'darwin') expect(await caret()).toBe(0)
      await field.press('End')
      expect(await caret()).toBe(last.length)
      expect(await page.evaluate(() => (window as unknown as { kept: string[] }).kept)).toEqual([])
      await expect(field).toBeFocused()
      await expect(list).toBeVisible()

      await field.press('Escape')
      await expect(list).toBeHidden()
      await expect(field).toHaveAttribute('aria-expanded', 'false')
      await expect(field).not.toHaveAttribute('aria-activedescendant')
      await expect(field).toHaveValue(last)
      await field.press('ArrowDown')
      await expect(list).toBeVisible()

      // Tab closes, chooses nothing and goes to the next control: the clear button, the archived tick, then Search.
      await field.press('ArrowDown')
      await field.press('Tab')
      await expect(list).toBeHidden()
      await expect(page.getByRole('button', { name: WORDS[lang].clear })).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(main(page).getByRole('checkbox')).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(
        main(page).getByRole('button', { name: WORDS[lang].search, exact: true }),
      ).toBeFocused()
      await expect(page).toHaveURL(new RegExp(`${findPath(lang)}$`))

      await field.focus()
      await field.fill('')
      await field.fill(last)
      await expect(options).toHaveCount(8)
      const wanted = made[8]
      await choose(page, field, list, shown(wanted?.number ?? ''))
      await expect(page).toHaveURL(
        new RegExp(`${prefix(lang)}/staff/patients/${String(wanted?.id)}/(details/)?$`),
      )
    })
  }

  test(`BA-125, BA-127 (${lang}): on the phone visit Enter fills the field with name and number, focus is on "change", change empties it again, and the visit is saved for that record`, async ({
    page,
  }, info) => {
    const { last, made } = await records(2)
    const wanted = made[0]
    const [day, time] = TIMES.chosen[lang]
    const date = dayFor(day, info.repeatEachIndex)
    await deskOnScreen(page, 'assistant', lang)
    await page.goto(visitPath(lang, date, time))
    const { field, list } = lookup(page, lang, 'pick')
    const shown = (s: string) => (lang === 'fa' ? faDigits(s) : s)
    const change = page.getByRole('button', { name: WORDS[lang].change, exact: true })
    const chosen = page.getByRole('group', { name: WORDS[lang].pick, exact: true })
    await field.fill(last)
    await choose(page, field, list, shown(wanted?.number ?? ''))
    await expect(change).toBeFocused()
    await expect(chosen).toContainText(`Sample ${last}`)
    await expect(chosen).toContainText(shown(wanted?.number ?? ''))
    await expect(field).toBeHidden()
    await change.press('Enter')
    await expect(field).toBeFocused()
    await expect(field).toHaveValue('')
    await expect(chosen).toBeHidden()

    await field.fill(last)
    await choose(page, field, list, shown(wanted?.number ?? ''))
    await expect(change).toBeFocused()
    if (lang === 'en') await fillRest(page)
    else {
      await page
        .getByRole('group', { name: 'این نوبت برای کودک است؟' })
        .getByRole('radio', { name: 'خیر', exact: true })
        .check()
      await page.getByLabel('علت مراجعه').selectOption('orbit')
    }
    await page
      .getByRole('button', { name: lang === 'en' ? 'Save the booking' : 'ثبت نوبت', exact: true })
      .press('Enter')
    await expect(page).toHaveURL(new RegExp(`${prefix(lang)}/staff/day/${date}/`))
    expect(bookingAt(date, time).map((b) => b.patient_id)).toEqual([wanted?.id])
  })
}

test('BA-125: Enter with nothing highlighted runs the search and chooses nobody, also when one suggestion shows', async ({
  page,
}) => {
  const { last, made } = await records(1)
  await deskOnScreen(page)
  await page.goto(findPath('en'))
  const find = lookup(page, 'en', 'find')
  await find.field.fill(last)
  await expect(find.options).toHaveCount(1)
  await find.field.press('Enter')
  await expect(main(page).getByRole('listitem').filter({ hasText: last })).toBeVisible()
  await expect(page).toHaveURL(/\/en\/staff\/find\/$/)

  await page.goto(visitPath('en', ...TIMES.look))
  const pick = lookup(page, 'en', 'pick')
  await pick.field.fill(last)
  await expect(pick.options).toHaveCount(1)
  await pick.field.press('Enter')
  const row = page.getByRole('radio', { name: new RegExp(made[0]?.number ?? '') })
  await expect(row).toBeVisible()
  await expect(row).not.toBeChecked()
  await expect(page.getByRole('button', { name: WORDS.en.change })).toBeHidden()
})

test('BA-125: text typed and not chosen is refused on saving, beside the field, and the rest of the form stays; a record that does not exist is refused by the server', async ({
  page,
}) => {
  const [date, time] = TIMES.refused
  const desk = await deskOnScreen(page)
  await page.goto(visitPath('en', date, time))
  const pick = lookup(page, 'en', 'pick')
  const first = page.getByLabel("Patient's first name")
  const last = page.getByLabel("Patient's last name")
  const name = word()
  await pick.field.fill('zzqx')
  await first.fill('Sample')
  await last.fill(name)
  await page.getByRole('group', { name: 'Phone number' }).getByRole('textbox').last().fill(mobile())
  await fillRest(page)
  await page.getByRole('button', { name: 'Save the booking' }).press('Enter')
  await expect(pick.field).toHaveAttribute('aria-invalid', 'true')
  await expect(pick.field).toHaveAccessibleDescription(new RegExp(WORDS.en.choose))
  await expect(pick.field).toHaveValue('zzqx')
  await expect(last).toHaveValue(name)
  await expect(page.getByLabel('Reason for the visit')).toHaveValue('orbit')
  expect(bookingAt(date, time)).toEqual([])

  const actor = await actorOfDesk(desk)
  const answer = await actor.post('/en/staff/bookings/', {
    slot: `${date}T${time.slice(0, 2)}:${time.slice(2)}`,
    patient: '999999999',
    child: 'no',
    reason: 'orbit',
  })
  expect(answer.status()).toBe(422)
  expect(bookingAt(date, time)).toEqual([])
  await actor.close()
})

test('BA-128: the status says the number of suggestions once typing stops, not at each key', async ({
  page,
}) => {
  const { last } = await records(2)
  await page.clock.install()
  await deskOnScreen(page)
  await page.goto(findPath('en'))
  const { field, options } = lookup(page, 'en', 'find')
  await main(page)
    .getByRole('status')
    .evaluate((el) => {
      const said: string[] = []
      ;(window as unknown as { said: string[] }).said = said
      new MutationObserver(() => {
        const text = el.textContent.trim()
        if (text !== '') said.push(text)
      }).observe(el, { childList: true, characterData: true, subtree: true })
    })
  // The page's clock is held, so the gaps between the keys are exactly these on any machine.
  await page.clock.pauseAt(Date.now() + 60_000)
  await field.focus()
  for (const letter of last) {
    await page.keyboard.type(letter)
    await page.clock.runFor(200)
  }
  const said = () => page.evaluate(() => (window as unknown as { said: string[] }).said)
  expect(await said(), 'while the keys go on').toEqual([])
  await page.clock.runFor(100)
  await expect(options).toHaveCount(2)
  await page.clock.runFor(500)
  const status = main(page).getByRole('status')
  await expect(status).toHaveText('2 patients found. Use the up and down arrow keys to choose.')
  await expect(field).toBeFocused()
  expect(await said()).toEqual(['2 patients found. Use the up and down arrow keys to choose.'])
})

// ---------- BA-126: nothing found ----------

for (const lang of LANGS) {
  for (const role of ['admin', 'assistant'] as const) {
    test(`BA-126 (${lang}, ${role}): nobody found is said in words; the Patients page offers a new record with the typed name, which is not in the address`, async ({
      page,
    }) => {
      await deskOnScreen(page, role, lang)
      await page.goto(findPath(lang))
      const { field, list, options } = lookup(page, lang, 'find')
      const typed = `zzqx ${word()}`
      await field.fill(typed)
      await expect(
        main(page)
          .getByText(lang === 'en' ? `No patient found for "${typed}".` : `«${typed}» پیدا نشد`)
          .first(),
      ).toBeVisible()
      await expect(options).toHaveCount(1)
      // (BA-128) The status says it too.
      await expect(main(page).getByRole('status').filter({ hasText: /\S/ })).toContainText(typed)
      await choose(page, field, list, WORDS[lang].create)
      await expect(page).toHaveURL(new RegExp(`${prefix(lang)}/staff/patients/new/$`))
      const values = await main(page)
        .getByRole('textbox')
        .evaluateAll((all) => all.map((el) => (el as HTMLInputElement).value))
      expect(values.join(' ')).toContain(typed.split(' ')[1])
      expect(decodeURIComponent(page.url())).not.toContain('zzqx')
    })
  }

  test(`BA-126 (${lang}): the phone visit offers to continue without a record and keeps what was typed`, async ({
    page,
  }) => {
    await deskOnScreen(page, 'assistant', lang)
    await page.goto(visitPath(lang, ...TIMES.look))
    const { field, list, options } = lookup(page, lang, 'pick')
    const name = page.getByLabel(lang === 'en' ? "Patient's last name" : 'نام خانوادگی بیمار')
    const kept = lang === 'en' ? word() : faWord()
    await name.fill(kept)
    await field.fill('zzqx')
    await expect(options).toHaveCount(1)
    await expect(list.getByRole('option', { name: WORDS[lang].create })).toHaveCount(0)
    await choose(page, field, list, WORDS[lang].carryOn)
    await expect(list).toBeHidden()
    await expect(name).toHaveValue(kept)
    await expect(field).toHaveValue('')
    expect(decodeURIComponent(page.url())).not.toContain('zzqx')
  })
}

test('BA-126: a doctor is offered no new record', async ({ page }) => {
  await deskOnScreen(page, 'doctor')
  await page.goto(findPath('en'))
  const { field, options } = lookup(page, 'en', 'find')
  await field.fill('zzqx')
  await expect(main(page).getByText('No patient found for "zzqx".').first()).toBeVisible()
  await expect(options).toHaveCount(0)
  await expect(field).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByRole('option', { name: WORDS.en.create })).toHaveCount(0)
})

// ---------- BA-128, BA-129: axe, size, zoom, direction ----------

for (const lang of LANGS) {
  for (const where of ['find', 'pick'] as const) {
    const path = where === 'find' ? findPath(lang) : visitPath(lang, ...TIMES.look)

    test(`BA-128 (${lang}, ${where}): axe finds nothing with the list open, with nothing found and with a patient chosen`, async ({
      page,
    }) => {
      const { last, made } = await records(3)
      await deskOnScreen(page, 'assistant', lang)
      await page.goto(path)
      const { field, list, options } = lookup(page, lang, where)
      // The field's name is a label that shows.
      await expect(
        main(page).locator('label').filter({ hasText: WORDS[lang][where] }),
      ).toBeVisible()
      await field.fill(last)
      await expect(options).toHaveCount(3)
      await field.press('ArrowDown')
      expect(await axe(page), 'the open list').toEqual([])
      await field.fill('zzqx')
      await expect(options).toHaveCount(1)
      expect(await axe(page), 'nothing found').toEqual([])
      if (where === 'find') return
      await field.fill(last)
      await expect(options).toHaveCount(3)
      const number = made[0]?.number ?? ''
      await choose(page, field, list, lang === 'fa' ? faDigits(number) : number)
      await expect(page.getByRole('button', { name: WORDS[lang].change })).toBeFocused()
      expect(await axe(page), 'a patient chosen').toEqual([])
    })

    for (const size of [
      { name: '360 by 640', width: 360, height: 640, text: '100%' },
      { name: '320 px', width: 320, height: 568, text: '100%' },
      { name: '320 px with text at 200%', width: 320, height: 568, text: '200%' },
    ]) {
      test(`BA-129 (${lang}, ${where}, ${size.name}): suggestions are at least 44 px high, not cut, as wide as the field, inside the screen, and read in the right direction`, async ({
        page,
      }) => {
        const family = 'Smith'
        const last = `${word()} ${family}`
        const { made } = await records(3, { last })
        await page.setViewportSize(size)
        await deskOnScreen(page, 'assistant', lang)
        await page.goto(path)
        await page.evaluate((text) => {
          document.documentElement.style.fontSize = text
        }, size.text)
        const { field, list, options } = lookup(page, lang, where)
        await field.fill(last)
        await expect(options).toHaveCount(3)
        await settled(page)
        const fieldBox = await field.boundingBox()
        const listBox = await list.boundingBox()
        expect(Math.abs((listBox?.width ?? 0) - (fieldBox?.width ?? -99))).toBeLessThanOrEqual(4)
        expect(listBox?.x ?? -1).toBeGreaterThanOrEqual(0)
        expect((listBox?.x ?? 0) + (listBox?.width ?? 999)).toBeLessThanOrEqual(size.width)
        expect(await sideways(page)).toBe(0)
        for (const option of await options.all()) {
          const box = await option.evaluate((el) => ({
            height: el.getBoundingClientRect().height,
            cut: [el, ...el.querySelectorAll('*')].some(
              (n) =>
                getComputedStyle(n).overflowX !== 'visible' && n.scrollWidth > n.clientWidth + 1,
            ),
            spill: el.scrollWidth - el.clientWidth,
            direction: getComputedStyle(el).direction,
          }))
          expect(box.height).toBeGreaterThanOrEqual(44)
          expect(box.cut).toBe(false)
          expect(box.spill).toBeLessThanOrEqual(1)
          expect(box.direction).toBe(lang === 'fa' ? 'rtl' : 'ltr')
        }
        const text = await options.first().innerText()
        // The Latin name keeps its own order inside the row, and the digits are the page's.
        expect(text).toContain(last)
        const number = made[2]?.number ?? ''
        expect(text).toContain(lang === 'fa' ? faDigits(number) : number)
        if (lang === 'fa') expect(text).not.toMatch(/\d/)
      })
    }
  }
}

test.describe('on a phone with the keyboard open', () => {
  test.use({ viewport: { width: 360, height: 300 }, hasTouch: true, isMobile: true })

  for (const lang of LANGS) {
    for (const where of ['find', 'pick'] as const) {
      const open = async (page: Page) => {
        const { last } = await records(8)
        await deskOnScreen(page, 'assistant', lang)
        const path = where === 'find' ? findPath(lang) : visitPath(lang, ...TIMES.look)
        await page.goto(path)
        const found = lookup(page, lang, where)
        await found.field.tap()
        await found.field.fill(last)
        await expect(found.options).toHaveCount(8)
        await settled(page)
        return { ...found, path }
      }

      test(`BA-129 (${lang}, ${where}): with 300 px of height the field and two suggestions are visible`, async ({
        page,
      }) => {
        const { field, options } = await open(page)
        await expect(field).toBeInViewport({ ratio: 1 })
        await expect(options.nth(0)).toBeInViewport({ ratio: 0.95 })
        await expect(options.nth(1)).toBeInViewport({ ratio: 0.95 })
      })

      test(`BA-129 (${lang}, ${where}): the other suggestions scroll, and dragging the list chooses nothing`, async ({
        page,
      }) => {
        const { list, path } = await open(page)
        const box = await list.boundingBox()
        const touch = await page.context().newCDPSession(page)
        // A finger, step by step: a made-up scroll gesture moves nothing on the Linux runner.
        const x = Math.round((box?.x ?? 0) + 60)
        const y = Math.round((box?.y ?? 0) + 70)
        const finger = (type: 'touchStart' | 'touchMove', at: number) =>
          touch.send('Input.dispatchTouchEvent', { type, touchPoints: [{ x, y: at }] })
        await finger('touchStart', y)
        for (let up = 10; up <= 80; up += 10) {
          await finger('touchMove', y - up)
          await page.waitForTimeout(20)
        }
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
        await expect(list).toBeVisible()
        await expect(page).toHaveURL(new RegExp(`${path}$`))
        await expect(page.getByRole('button', { name: WORDS[lang].change })).toBeHidden()
      })
    }
  }
})

test('BA-129: a press outside closes the list and chooses nothing', async ({ page }) => {
  const { last } = await records(2)
  await page.setViewportSize(PHONE_VIEW)
  await deskOnScreen(page)
  await page.goto(findPath('en'))
  const { field, list, options } = lookup(page, 'en', 'find')
  await field.fill(last)
  await expect(options).toHaveCount(2)
  await main(page).getByRole('heading', { level: 1 }).click()
  await expect(list).toBeHidden()
  await expect(field).toHaveValue(last)
  await expect(page).toHaveURL(/\/en\/staff\/find\/$/)
})

// ---------- BA-130: without script, on failure, limits, history ----------

test.describe('with scripts off', () => {
  test.use({ javaScriptEnabled: false })

  for (const lang of LANGS) {
    test(`BA-130 (${lang}): the Patients page is a plain field with a Search button, and a result opens the record, by keyboard`, async ({
      page,
    }) => {
      const { last, made } = await records(1)
      await deskOnScreen(page, 'assistant', lang)
      await page.goto(findPath(lang))
      const { plain } = lookup(page, lang, 'find')
      await plain.fill(last)
      await plain.press('Tab')
      await expect(main(page).getByRole('checkbox')).toBeFocused()
      await page.keyboard.press('Tab')
      const search = main(page).getByRole('button', { name: WORDS[lang].search, exact: true })
      await expect(search).toBeFocused()
      await search.press('Enter')
      const result = main(page).getByRole('link', { name: new RegExp(last) })
      await result.focus()
      await result.press('Enter')
      await expect(page).toHaveURL(
        new RegExp(`${prefix(lang)}/staff/patients/${String(made[0]?.id)}/(details/)?$`),
      )
    })
  }

  for (const lang of LANGS) {
    test(`BA-130, BA-125 (${lang}): on the phone visit Search gives a row to choose, the rest of the form stays and the visit is saved for that record`, async ({
      page,
    }, info) => {
      const { last, made } = await records(1)
      const [day, time] = TIMES.noScript[lang]
      const date = dayFor(day, info.repeatEachIndex)
      await deskOnScreen(page, 'assistant', lang)
      await page.goto(visitPath(lang, date, time))
      const { plain } = lookup(page, lang, 'pick')
      const note = page.getByRole('textbox', { name: lang === 'en' ? /^Note/ : /^یادداشت/ })
      await note.fill('Sample note')
      await plain.fill(last)
      await main(page).getByRole('button', { name: WORDS[lang].search, exact: true }).press('Enter')
      const number = made[0]?.number ?? ''
      const row = page.getByRole('radio', {
        name: new RegExp(lang === 'fa' ? faDigits(number) : number),
      })
      await expect(row).not.toBeChecked()
      await row.press('Space')
      await expect(row).toBeChecked()
      await expect(note).toHaveValue('Sample note')
      if (lang === 'en') await fillRest(page)
      else {
        await page
          .getByRole('group', { name: 'این نوبت برای کودک است؟' })
          .getByRole('radio', { name: 'خیر', exact: true })
          .check()
        await page.getByLabel('علت مراجعه').selectOption('orbit')
      }
      await page
        .getByRole('button', { name: lang === 'en' ? 'Save the booking' : 'ثبت نوبت', exact: true })
        .press('Enter')
      await expect(page).toHaveURL(new RegExp(`${prefix(lang)}/staff/day/${date}/`))
      expect(bookingAt(date, time).map((b) => b.patient_id)).toEqual([made[0]?.id])
    })
  }
})

test('BA-130: suggestions show within 1 second of the last key', async ({ page }) => {
  const { last } = await records(2)
  await deskOnScreen(page)
  await page.goto(findPath('en'))
  const { field, options } = lookup(page, 'en', 'find')
  // The machine is shared with other suites, so the best of a few look-ups counts.
  await expect(async () => {
    await field.fill('')
    await expect(options).toHaveCount(0)
    const from = Date.now()
    await field.fill(last)
    await expect(options).toHaveCount(2, { timeout: 1_000 })
    expect(Date.now() - from).toBeLessThan(1_000)
  }).toPass({ timeout: 30_000 })
})

for (const lang of LANGS) {
  for (const how of ['blocked', 'slower than 3 seconds'] as const) {
    test(`BA-130 (${lang}): with the suggestion request ${how}, the page says so and Search works, on both places`, async ({
      page,
    }) => {
      const { last, made } = await records(1)
      await deskOnScreen(page, 'assistant', lang)
      let release = (): void => undefined
      const held = new Promise<void>((resolve) => (release = resolve))
      await page.route('**/staff/suggest/**', async (route) => {
        if (how === 'blocked') return route.abort()
        await held
        await route.abort().catch(() => undefined)
      })
      for (const where of ['find', 'pick'] as const) {
        await page.goto(where === 'find' ? findPath(lang) : visitPath(lang, ...TIMES.look))
        const { field } = lookup(page, lang, where)
        await field.fill(last)
        await expect(main(page).getByText(WORDS[lang].failed).first()).toBeVisible({
          timeout: 10_000,
        })
        await field.press('Enter')
        const number = made[0]?.number ?? ''
        await expect(
          where === 'find'
            ? main(page).getByRole('link', { name: new RegExp(last) })
            : page.getByRole('radio', {
                name: new RegExp(lang === 'fa' ? faDigits(number) : number),
              }),
        ).toBeVisible()
      }
      release()
    })
  }
}

test('BA-130: an answer that arrives late never replaces the list of a newer text', async ({
  page,
}) => {
  const older = await records(1)
  const newer = await records(2)
  await deskOnScreen(page)
  await page.goto(findPath('en'))
  const { field, options } = lookup(page, 'en', 'find')
  let release = (): void => undefined
  const held = new Promise<void>((resolve) => (release = resolve))
  let delivered = (): void => undefined
  const late = new Promise<void>((resolve) => (delivered = resolve))
  await page.route('**/staff/suggest/patients/', async (route) => {
    if (new URLSearchParams(route.request().postData() ?? '').get('q') !== older.last) {
      return route.continue()
    }
    const response = await route.fetch()
    await held
    // The page may have given this request up already, which is as good.
    await route.fulfill({ response }).catch(() => undefined)
    delivered()
  })
  const sent = page.waitForRequest('**/staff/suggest/patients/')
  await field.fill(older.last)
  await sent
  await field.fill(newer.last)
  await expect(options.filter({ hasText: newer.last })).toHaveCount(2)
  release()
  await late
  await page.evaluate(
    () =>
      new Promise((done) => {
        requestAnimationFrame(() => {
          done(null)
        })
      }),
  )
  await expect(options.filter({ hasText: newer.last })).toHaveCount(2)
  await expect(options.filter({ hasText: older.last })).toHaveCount(0)
})

test('BA-130: the 61st request in a minute gets no names, the page says suggestions are paused, Search still works, one history line, and suggestions return', async ({
  page,
}) => {
  const { last } = await records(1)
  await page.clock.install()
  const desk = await deskOnScreen(page)
  const actor = await actorOfDesk(desk)
  const csrf = await actor.csrf()
  const ask = () => actor.send('/en/staff/suggest/patients/', { csrf, q: last, place: 'find' })
  for (let i = 1; i <= 60; i += 1) expect((await ask()).status(), `request ${String(i)}`).toBe(200)
  await page.goto(findPath('en'))
  const { field, options } = lookup(page, 'en', 'find')
  const { status, body } = await typeAndAnswer(page, field, last)
  expect(status).toBe(429)
  expect(body).not.toContain(last)
  await expect(main(page).getByText(WORDS.en.paused).first()).toBeVisible()
  await expect(main(page).getByRole('status').filter({ hasText: /\S/ })).toHaveText(WORDS.en.paused)
  await expect(options).toHaveCount(0)
  expect((await ask()).status()).toBe(429)
  const lines = sql(
    `SELECT at, fields, patient_id, target_login FROM audit WHERE action = 'suggest_limit' AND actor = ${String(desk.id)}`,
  )
  expect(lines).toHaveLength(1)
  expect(lines[0]?.at).toEqual(expect.any(Number))
  expect(JSON.stringify(lines)).not.toContain(last)
  await field.press('Enter')
  await expect(main(page).getByRole('link', { name: new RegExp(last) })).toBeVisible()

  // A minute later. The server's clock stands still, so this login's counted tries are aged.
  sql(`UPDATE attempt SET at = at - 61 WHERE kind = 'suggest' AND subject = '${String(desk.id)}'`)
  await page.clock.fastForward('01:01')
  await field.fill('')
  await field.fill(last)
  await page.clock.runFor(1_000)
  await expect(options.filter({ hasText: last })).toHaveCount(1)
  await actor.close()
})

test('BA-130: after a look-up nothing typed is in an address, in the browser or in the history; opening the record adds one line', async ({
  page,
}) => {
  const { last, made } = await records(1)
  await page.setViewportSize(DESKTOP_VIEW)
  const desk = await deskOnScreen(page)
  await page.goto(findPath('en'))
  const addresses: string[] = []
  page.on('request', (r) => addresses.push(decodeURIComponent(r.url())))
  const { field, list, options } = lookup(page, 'en', 'find')
  const lines = () =>
    sql(`SELECT action, patient_id, fields FROM audit WHERE actor = ${String(desk.id)} ORDER BY id`)
  const before = lines().length
  await field.fill(last)
  await expect(options).toHaveCount(1)
  expect(lines()).toHaveLength(before)
  await expect(field).toHaveAttribute('autocomplete', 'off')
  await choose(page, field, list, last)
  await expect(page).toHaveURL(new RegExp(`/en/staff/patients/${String(made[0]?.id)}/(details/)?$`))
  const added = lines().slice(before)
  expect(added.map((l) => l.patient_id)).toEqual([made[0]?.id])
  expect(JSON.stringify(added)).not.toContain(last)
  expect(addresses.filter((a) => a.includes(last))).toEqual([])
  const stored = await page.evaluate(async () =>
    JSON.stringify({
      local: Object.entries(localStorage),
      session: Object.entries(sessionStorage),
      cookie: document.cookie,
      databases: (await indexedDB.databases()).map((d) => d.name),
      caches: await caches.keys(),
    }),
  )
  expect(stored).not.toContain(last)
  await page.goBack()
  await expect(lookup(page, 'en', 'find').field).toHaveValue('')
})

test('BA-130: signed out, the look-up asks for nothing and shows no name', async ({ page }) => {
  await uiSignIn(page, SEEDED.assistant, SEED_PASSWORD, '/en')
  await expect(page).toHaveURL(/\/en\/staff\/$/)
  const { last } = await records(1)
  await page.goto(findPath('en'))
  await page.context().clearCookies()
  const { field, options } = lookup(page, 'en', 'find')
  await field.fill(last)
  await expect(main(page).getByText(WORDS.en.failed).first()).toBeVisible()
  await expect(options).toHaveCount(0)
})
