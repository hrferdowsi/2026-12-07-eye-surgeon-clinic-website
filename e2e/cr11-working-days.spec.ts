// cr-11-T141: working days, the weekly hours and the staff phone booking (R33a, R33b, R68a, R20f;
// BA-145 to BA-147, BA-150, BA-157; DS-163, DS-169), on a private server with a fixed clock of
// Saturday 12 December 2026. Every test makes its own logins, calendars and visits and takes them
// away again, so the office is never left closed for another spec of the same worker.
// Not here: what the patient and the staff homes show of a visit whose time must change
// (cr-11-T131; web/e2e/cr-11-c9-must-change.spec.ts), and moving a visit (cr-11-T143).
import AxeBuilder from '@axe-core/playwright'
import type { Browser, Page } from '@playwright/test'
import { WCAG_TAGS } from '../web/e2e/support/page-check.js'
import { must, ownClient } from './cr2-support.js'
import { expect, test, type Clinic } from './cr7-support.js'
import { faDigits, latinDigits, mobile, otpIn, settled, sideways, word } from './cr8-support.js'
import { fillName } from './names.js'

type Lang = 'fa' | 'en'
const PREFIX: Record<Lang, string> = { fa: '', en: '/en' }
const PHONE = { width: 360, height: 740 }
const DESKTOP = { width: 1280, height: 900 }
const FIRST_DOCTOR: Record<Lang, string> = { fa: 'دکتر احمدعلی فردوسی', en: 'Dr Ahmadali Ferdousi' }

// ---------- Dates ----------

const parts = (date: string, locale: string) => {
  const p = new Intl.DateTimeFormat(locale, {
    timeZone: 'Asia/Tehran',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).formatToParts(new Date(`${date}T08:30:00Z`))
  const get = (type: string) => p.find((x) => x.type === type)?.value ?? ''
  return { weekday: get('weekday'), day: get('day'), month: get('month'), year: get('year') }
}
const LOCALE: Record<Lang, string> = { fa: 'fa-IR-u-ca-persian', en: 'en-GB' }
/** "شنبه ۲۱ آذر", "Saturday 12 December". */
const dayName = (date: string, lang: Lang = 'fa') => {
  const p = parts(date, LOCALE[lang])
  return `${p.weekday} ${p.day} ${p.month}`
}
const monthName = (date: string, lang: Lang = 'fa') => {
  const p = parts(date, LOCALE[lang])
  return `${p.month} ${p.year}`
}

// ---------- People and data ----------

interface Member {
  page: Page
  user: string
  loginId: number
  /** The calendar of a doctor or an optometrist. */
  doctorId: number
  name: Record<Lang, string>
}

interface Team {
  join: (
    role: 'admin' | 'assistant' | 'first' | 'optometrist',
    opts?: { viewport?: typeof PHONE; js?: boolean; lang?: Lang },
  ) => Promise<Member>
  /** A visitor's page of the public site, its own cookies and address. */
  visitor: (viewport?: typeof PHONE) => Promise<Page>
}

const q = (v: string) => `'${v.replaceAll("'", "''")}'`
let made = 0

async function newPage(browser: Browser, clinic: Clinic, viewport: typeof PHONE, js = true) {
  const context = await browser.newContext({
    baseURL: clinic.base,
    viewport,
    locale: 'fa',
    javaScriptEnabled: js,
  })
  const page = await context.newPage()
  await ownClient(page)
  return page
}

const team = test.extend<{ team: Team }>({
  team: async ({ browser, clinic }, use) => {
    const pages: Page[] = []
    const logins: number[] = []
    const calendars: number[] = []
    const open = async (viewport: typeof PHONE, js = true) => {
      const page = await newPage(browser, clinic, viewport, js)
      pages.push(page)
      return page
    }
    await use({
      visitor: (viewport = PHONE) => open(viewport),
      join: async (role, opts = {}) => {
        made += 1
        const user = `wd-${String(process.pid)}-${String(made)}`
        const account = clinic.addStaff(user)
        const last = word()
        const id = `(SELECT id FROM login WHERE sign_in = ${q(user)})`
        const loginRole = role === 'admin' || role === 'assistant' ? role : 'doctor'
        const statements = [`UPDATE login SET role = '${loginRole}' WHERE sign_in = ${q(user)}`]
        if (role === 'first') {
          statements.push(`UPDATE doctor SET login_id = ${id} WHERE id = 1`)
        }
        if (role === 'optometrist') {
          statements.push(
            `INSERT INTO doctor (login_id, title, name_fa, name_en, first_fa, last_fa, first_en, last_en, active, created_at) VALUES (${id}, 'optometrist', 'نمونه ${last}', 'Sample ${last}', 'نمونه', '${last}', 'Sample', '${last}', 1, 0)`,
          )
        }
        statements.push(
          `SELECT l.id AS id, d.id AS doctor FROM login l LEFT JOIN doctor d ON d.login_id = l.id WHERE l.sign_in = ${q(user)}`,
        )
        const row = must(clinic.sql(statements.join('; '))[0], 'the new login')
        logins.push(Number(row.id))
        if (role === 'optometrist') calendars.push(Number(row.doctor))
        const lang = opts.lang ?? 'fa'
        const page = await open(opts.viewport ?? PHONE, opts.js ?? true)
        await page.goto(`${PREFIX[lang]}/sign-in/`)
        await page
          .getByLabel(lang === 'en' ? 'Patient number or email' : 'شمارهٔ پرونده یا ایمیل', {
            exact: true,
          })
          .fill(user)
        await page
          .getByLabel(lang === 'en' ? 'Password' : 'رمز', { exact: true })
          .fill(account.password)
        await page
          .getByRole('button', { name: lang === 'en' ? 'Sign in' : 'ورود', exact: true })
          .click()
        await expect(page).toHaveURL(/\/staff\//)
        return {
          page,
          user,
          loginId: Number(row.id),
          doctorId: role === 'first' ? 1 : Number(row.doctor ?? 0),
          name: {
            fa: role === 'first' ? FIRST_DOCTOR.fa : `نمونه ${last}`,
            en: role === 'first' ? FIRST_DOCTOR.en : `Sample ${last}`,
          },
        }
      },
    })
    for (const page of pages) await page.context().close()
    // Everything closed, opened or booked through these logins goes; their calendars are retired.
    const list = logins.join(',') || '0'
    const cals = calendars.join(',') || '0'
    clinic.sql(
      [
        `UPDATE booking SET closure_id = NULL WHERE name LIKE 'Wd %'`,
        `DELETE FROM closure WHERE created_by IN (${list})`,
        `DELETE FROM opening WHERE created_by IN (${list})`,
        `DELETE FROM booking WHERE name LIKE 'Wd %'`,
        `UPDATE doctor SET login_id = NULL WHERE login_id IN (${list})`,
        `UPDATE doctor SET active = 0 WHERE id IN (${cals})`,
        `DELETE FROM doctor_hours WHERE doctor_id IN (${cals})`,
      ].join('; '),
    )
  },
})

/** The weekly hours of a calendar, set in the database where the form is not what is tested. */
const hoursOf = (clinic: Clinic, doctor: number, spans: [string, string, string][], slot = 30) => {
  clinic.sql(
    spans
      .map(
        ([day, opens, closes]) =>
          `INSERT INTO doctor_hours (doctor_id, weekday, opens, closes, slot_minutes) VALUES (${String(doctor)}, '${day}', '${opens}', '${closes}', ${String(slot)})`,
      )
      .join('; '),
  )
}

// Each login is made with the Wrangler CLI (cr7-support), which is slow on a busy machine.
team.beforeEach(() => {
  team.setTimeout(240_000)
})

// ---------- What the pages are sent ----------

const csrfOf = (page: Page) => page.locator('input[name="csrf"]').first().inputValue()

/** A form sent as the browser would send it, for what only a direct request can try. */
async function send(who: Member, path: string, form: Record<string, string>) {
  await who.page.goto('/staff/closures/')
  const origin = new URL(who.page.url()).origin
  return who.page.request.post(path, {
    headers: { Origin: origin },
    form: { csrf: await csrfOf(who.page), ...form },
    maxRedirects: 0,
  })
}

/** A visit entered by phone (R34): test data for what is closed around it. */
async function book(desk: Member, date: string, time: string, doctor = 1) {
  const name = `Wd ${word()}`
  const tel = mobile()
  const answer = await send(desk, '/staff/bookings/', {
    slot: `${date}T${time}`,
    name,
    tel,
    child: 'no',
    reason: doctor === 1 ? 'orbit' : 'routine',
    doctor: String(doctor),
  })
  expect(answer.status(), `the booking of ${date} ${time}`).toBe(303)
  return { name, tel, date, time }
}

/** The times the public booking page offers on a day (routine: the optometrist's page). */
async function offered(visitor: Page, date: string, routine = false): Promise<string[]> {
  await visitor.goto(routine ? '/booking/routine/' : '/booking/')
  const values = await visitor
    .locator(`input[name="slot"][value^="${date}T"]:enabled`)
    .evaluateAll((all) => all.map((i) => (i as HTMLInputElement).value.slice(11)))
  return values.sort()
}

const QUARTERS = [16, 17, 18, 19]
  .flatMap((h) => ['00', '15', '30', '45'].map((m) => `${String(h)}:${m}`))
  .filter((t) => t < '19:30')

const stateOf = (clinic: Clinic, name: string) =>
  must(
    clinic.sql(`SELECT status, starts_at, closure_id FROM booking WHERE name = ${q(name)}`)[0],
    'the visit',
  )

// ---------- The pages of the working days ----------

const W = {
  fa: {
    close: 'بستن این روز',
    open: 'باز کردن این روز',
    office: 'همهٔ مطب',
    only: (n: string) => `فقط ${n}`,
    who: 'برای',
    from: 'از روز',
    to: 'تا روز',
    day: 'روز',
    some: 'چند ساعت',
    fromHour: 'از ساعت',
    toHour: 'تا ساعت',
    note: /^یادداشت/,
    stand: 'این نوبت‌ها انجام می‌شوند؟',
    standNone: 'بگویید این نوبت‌ها انجام می‌شوند یا نه.',
    yes: 'بله، فقط نوبت تازه گرفته نشود',
    no: 'نه، زمانشان باید تغییر کند',
    closed: 'بسته',
    openTag: 'باز',
    partly: 'چند ساعت بسته',
    extra: 'باز، خارج از برنامهٔ هفتگی',
    move: (n: number) => `${faDigits(String(n))} نوبت باید تغییر کند`,
    openDay: (d: string) => `باز کردن ${d}`,
    title: 'روزهای کاری',
    own: 'روزهای کاری من',
  },
  en: {
    close: 'Close this day',
    open: 'Open this day',
    office: 'The whole office',
    only: (n: string) => `${n} only`,
    who: 'For',
    from: 'From',
    to: 'To',
    day: 'Day',
    some: 'Some hours',
    fromHour: 'From (time)',
    toHour: 'To (time)',
    note: /^Note/,
    stand: 'Will these visits still take place?',
    standNone: 'Say whether these visits will take place.',
    yes: 'Yes, only stop new bookings',
    no: 'No, their time must change',
    closed: 'Closed',
    openTag: 'Open',
    partly: 'Closed for some hours',
    extra: 'Open, outside the weekly hours',
    move: (n: number) => `${String(n)} ${n === 1 ? 'visit' : 'visits'} must change`,
    openDay: (d: string) => `Open ${d}`,
    title: 'Working days',
    own: 'My working days',
  },
} as const

const monthOfDay = (who: 'office' | number, date: string, lang: Lang = 'fa') =>
  `${PREFIX[lang]}/staff/closures/${date}/${String(who)}/`
const formOfDay = (who: 'office' | number, date: string, op: 'close' | 'open', lang: Lang = 'fa') =>
  `${monthOfDay(who, date, lang)}${op}/`

/** A day of the month on screen, by the day's own link or text. */
const cell = (page: Page, date: string, lang: Lang = 'fa') => {
  const p = parts(date, LOCALE[lang])
  return page
    .getByRole('list', { name: new RegExp(monthName(date, lang)) })
    .getByRole('listitem')
    .filter({ hasText: new RegExp(`${p.weekday}\\s*${p.day}(?![0-9۰-۹])`) })
}

async function expectDay(page: Page, date: string, tag: string, lang: Lang = 'fa') {
  await expect(cell(page, date, lang).getByText(tag, { exact: true })).toBeVisible()
}

interface Close {
  who?: 'office' | number
  from: string
  to?: string
  hours?: [string, string]
  note?: string
  stand?: 'yes' | 'no'
  lang?: Lang
}

/** Fills the form that closes, opened on its first day; does not send it. */
async function fillClose(page: Page, c: Close) {
  const lang = c.lang ?? 'fa'
  const w = W[lang]
  await page.goto(formOfDay(c.who ?? 'office', c.from, 'close', lang))
  if (c.to !== undefined) await page.getByLabel(w.to, { exact: true }).selectOption(c.to)
  if (c.hours !== undefined) {
    await page.getByRole('radio', { name: w.some }).check()
    await page.getByLabel(w.fromHour).selectOption(c.hours[0])
    await page.getByLabel(w.toHour).selectOption(c.hours[1])
  }
  if (c.note !== undefined) await page.getByLabel(w.note).fill(c.note)
}

const press = (page: Page, name: string) =>
  page.getByRole('main').getByRole('button', { name, exact: true }).click()

async function close(page: Page, c: Close) {
  const w = W[c.lang ?? 'fa']
  await fillClose(page, c)
  if (c.stand !== undefined) {
    const answer = page.getByRole('radio', { name: c.stand === 'yes' ? w.yes : w.no })
    // The question is on the form as it opens only for the visits of its first day; for a visit
    // further into a run, sending brings it.
    if ((await answer.count()) === 0) {
      await press(page, w.close)
      await expect(page.getByText(w.standNone)).toBeVisible()
    }
    await answer.check()
  }
  await press(page, w.close)
  await expect(page).toHaveURL(/\/staff\/closures\/[0-9-]+\/(office|\d+)\/(#.*)?$/)
}

const notice = (page: Page) => page.getByRole('main').getByRole('status')

async function axe(page: Page) {
  await settled(page)
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze()
  return violations.map((v) => `${v.id}: ${v.nodes.map((n) => String(n.target)).join(', ')}`)
}

/** The lines of the history, newest first, as the admin reads them. */
async function history(admin: Member) {
  await admin.page.goto('/staff/admin/audit/')
  return admin.page.getByRole('main')
}

// ---------- BA-145 ----------

team(
  'BA-145 R33a: the office closes a day, a run for one doctor and an hour; exactly those times leave the public page; a day eight months ahead closes; yesterday and 13 months ahead do not',
  async ({ team, clinic }) => {
    const desk = await team.join('assistant', { viewport: DESKTOP })
    const boss = await team.join('admin')
    const opto = await team.join('optometrist')
    hoursOf(clinic, opto.doctorId, [['tue', '10:00', '12:00']])
    const visitor = await team.visitor()
    const { page } = desk
    const note = `wd-note-${word()}`

    for (const date of ['2027-01-06', '2027-01-11', '2027-01-13', '2027-01-18']) {
      expect(await offered(visitor, date), date).toEqual(QUARTERS)
    }

    // A whole office day, chosen on the month by the day itself.
    await page.goto(monthOfDay('office', '2027-01-06'))
    await cell(page, '2027-01-06').getByRole('link').click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(W.fa.close)
    await page.getByLabel(W.fa.note).fill(note)
    await press(page, W.fa.close)
    await expect(notice(page)).toContainText(`${dayName('2027-01-06')} برای همهٔ مطب بسته شد.`)
    await expectDay(page, '2027-01-06', W.fa.closed)

    // A run of five days for one doctor, and one hour of a Monday.
    await close(page, { who: 1, from: '2027-01-11', to: '2027-01-15', note })
    await expect(notice(page)).toContainText(FIRST_DOCTOR.fa)
    for (const date of ['2027-01-11', '2027-01-13']) await expectDay(page, date, W.fa.closed)
    await close(page, { from: '2027-01-18', hours: ['17:00', '18:00'] })
    await expectDay(page, '2027-01-18', W.fa.partly)

    for (const date of ['2027-01-06', '2027-01-11', '2027-01-13']) {
      expect(await offered(visitor, date), date).toEqual([])
    }
    expect(await offered(visitor, '2027-01-18')).toEqual(
      QUARTERS.filter((t) => t < '17:00' || t >= '18:00'),
    )
    // Of no one else: the optometrist's Tuesday inside the doctor's run keeps its times.
    expect(await offered(visitor, '2027-01-12', true)).toEqual(['10:00', '10:30', '11:00', '11:30'])

    // The staff's phone booking loses them too.
    await page.goto('/staff/bookings/new/month/2027-01-02/1/')
    const slots = page.getByRole('main').locator('input[name="slot"]')
    for (const date of ['2027-01-06', '2027-01-11', '2027-01-13']) {
      await expect(page.locator(`input[name="slot"][value^="${date}"]`), date).toHaveCount(0)
    }
    await expect(page.locator('input[name="slot"][value="2027-01-18T17:00"]')).toHaveCount(0)
    await expect(page.locator('input[name="slot"][value="2027-01-18T18:00"]')).toHaveCount(1)
    expect(await slots.count()).toBeGreaterThan(0)

    // Eight months ahead closes; yesterday and 13 months ahead have no form and are refused.
    await close(page, { from: '2027-08-11' })
    await expectDay(page, '2027-08-11', W.fa.closed)
    for (const date of ['2026-12-11', '2027-12-13', '2028-01-12']) {
      const res = await page.goto(formOfDay('office', date, 'close'))
      expect(res?.status(), date).toBe(404)
      const answer = await send(desk, '/staff/closures/', {
        date,
        to_date: date,
        span: 'day',
        doctor: '',
      })
      expect(answer.status(), date).toBe(422)
    }
    expect(
      clinic.sql(`SELECT COUNT(*) AS n FROM closure WHERE created_by = ${String(desk.loginId)}`)[0]
        ?.n,
      'one row for each closed day',
    ).toBe(8)

    // The history: who, the days, office or doctor, hours; never the note.
    const log = await history(boss)
    const lines = log.getByRole('row').filter({ hasText: 'بستن روز یا ساعت' })
    const said = (date: string) => `${parts(date, LOCALE.fa).day} ${parts(date, LOCALE.fa).month}`
    const hourLine = lines.filter({ hasText: said('2027-01-18') })
    await expect(hourLine).toContainText(faDigits('17:00'))
    await expect(hourLine).toContainText(faDigits('18:00'))
    await expect(hourLine).toContainText(W.fa.office)
    const runLine = lines.filter({ hasText: said('2027-01-15') })
    await expect(runLine).toContainText(said('2027-01-11'))
    await expect(runLine).toContainText(FIRST_DOCTOR.fa)
    await expect(runLine).toContainText('منشی')
    await expect(log).not.toContainText(note)
  },
)

team(
  'BA-145 R33a: opening a Thursday offers its times that day only and leaves the printed hours; a doctor is not opened on a day the office is closed (en)',
  async ({ team }) => {
    const admin = await team.join('admin', { lang: 'en', viewport: DESKTOP })
    const visitor = await team.visitor(DESKTOP)
    const { page } = admin
    const w = W.en
    const printed = async () => {
      await visitor.goto('/en/office/')
      return visitor.getByRole('main').innerText()
    }
    const before = await printed()
    expect(await offered(visitor, '2027-01-07')).toEqual([])

    // Closed for the office first: the opening is refused with the reason.
    await close(page, { from: '2027-01-07', lang: 'en' })
    await page.goto(formOfDay('office', '2027-01-07', 'open', 'en'))
    const openForm = async () => {
      await page.getByRole('checkbox', { name: FIRST_DOCTOR.en }).check()
      await page.getByLabel(w.fromHour).selectOption('10:00')
      await page.getByLabel(w.toHour).selectOption('12:00')
      await press(page, w.open)
    }
    await openForm()
    await expect(page.getByRole('alert')).toContainText('The office is closed on this day.')
    await expect(page.getByLabel(w.fromHour), 'what was chosen stays').toHaveValue('10:00')

    await page.goto(monthOfDay('office', '2027-01-07', 'en'))
    await press(page, w.openDay(dayName('2027-01-07', 'en')))
    await expect(notice(page)).toContainText(`${dayName('2027-01-07', 'en')} is open.`)

    await page.goto(formOfDay('office', '2027-01-07', 'open', 'en'))
    await openForm()
    await expect(notice(page)).toContainText(`${dayName('2027-01-07', 'en')} is open.`)
    await expectDay(page, '2027-01-07', w.extra, 'en')

    expect(await offered(visitor, '2027-01-07')).toEqual(
      ['10', '11'].flatMap((h) => ['00', '15', '30', '45'].map((m) => `${h}:${m}`)),
    )
    expect(await offered(visitor, '2027-01-14'), 'no other Thursday').toEqual([])
    expect(await printed(), 'the public hours do not change').toBe(before)

    // Taken back, the day is as before.
    await page.goto(monthOfDay('office', '2027-01-07', 'en'))
    await press(page, `Remove ${dayName('2027-01-07', 'en')}`)
    await expect(notice(page)).toContainText('no longer open outside the weekly hours')
    expect(await offered(visitor, '2027-01-07')).toEqual([])
  },
)

team(
  'BA-145 R33a: with five days closed as one run, reopening the second frees that day alone and takes its mark; the history names the one day',
  async ({ team, clinic }) => {
    const desk = await team.join('assistant')
    const boss = await team.join('admin')
    // With the optometrist's Sunday and Tuesday, all five days of the run are working days.
    const opto = await team.join('optometrist')
    hoursOf(clinic, opto.doctorId, [
      ['sun', '10:00', '12:00'],
      ['tue', '10:00', '12:00'],
    ])
    const { page } = desk
    const run = ['2027-05-08', '2027-05-09', '2027-05-10', '2027-05-11', '2027-05-12']
    const [first = '', second = '', third = '', fourth = ''] = run
    const two = await book(desk, second, '10:00', opto.doctorId)
    const four = await book(desk, fourth, '10:00', opto.doctorId)

    await close(page, { from: first, to: run[4] ?? '', stand: 'no' })
    for (const date of [second, fourth]) await expectDay(page, date, W.fa.closed)
    await expect(cell(page, second).getByText(W.fa.move(1))).toBeVisible()
    for (const date of run) {
      await expect(page.getByRole('button', { name: W.fa.openDay(dayName(date)) })).toBeVisible()
    }

    await press(page, W.fa.openDay(dayName(second)))
    await expect(notice(page)).toContainText(`${dayName(second)} باز شد.`)
    await expectDay(page, second, W.fa.openTag)
    await expect(cell(page, second).getByText(W.fa.move(1))).toHaveCount(0)
    await expectDay(page, fourth, W.fa.closed)
    await expect(cell(page, fourth).getByText(W.fa.move(1))).toBeVisible()
    await expect(page.getByRole('button', { name: W.fa.openDay(dayName(second)) })).toHaveCount(0)
    for (const date of [first, third, fourth]) {
      await expect(page.getByRole('button', { name: W.fa.openDay(dayName(date)) })).toBeVisible()
    }
    expect(stateOf(clinic, two.name)).toMatchObject({ status: 'booked', closure_id: null })
    expect(stateOf(clinic, four.name).closure_id).not.toBeNull()

    // The reopened day takes a booking again; the next day of the run does not.
    await page.goto(`/staff/bookings/new/month/2027-05-02/${String(opto.doctorId)}/`)
    await expect(page.locator(`input[name="slot"][value="${second}T10:30"]`)).toHaveCount(1)
    await expect(page.locator(`input[name="slot"][value^="${fourth}"]`)).toHaveCount(0)

    const log = await history(boss)
    const line = log.getByRole('row').filter({ hasText: 'باز کردن' }).first()
    const said = (date: string) => `${parts(date, LOCALE.fa).day} ${parts(date, LOCALE.fa).month}`
    await expect(line).toContainText(said(second))
    await expect(line).not.toContainText(said(fourth))
  },
)

team(
  'BA-145 R33a: a closed day and closed hours offer no time to a patient in the portal',
  async ({ team }) => {
    const desk = await team.join('assistant', { viewport: DESKTOP })
    const boss = await team.join('admin')
    // A patient made at the desk, who sets their own password and signs in.
    const last = word()
    const made = await send(boss, '/staff/patients/new/', {
      first: 'Sample',
      last,
      tel: mobile(),
      consent: 'on',
      anyway: 'yes',
      login: 'new',
    })
    expect(made.status(), 'the new record').toBe(200)
    const otp = otpIn(await made.text())
    const patient = await team.visitor()
    const password = `pw-${word()}-${word()}`
    await patient.goto('/sign-in/')
    await patient.getByLabel('شمارهٔ پرونده یا ایمیل', { exact: true }).fill(otp.signIn)
    await patient.getByLabel('رمز', { exact: true }).fill(otp.password)
    await patient.getByRole('button', { name: 'ورود', exact: true }).click()
    await expect(patient).toHaveURL(/\/password\//)
    const origin = new URL(patient.url()).origin
    const own = await patient.request.post('/password/', {
      headers: { Origin: origin },
      form: { csrf: await csrfOf(patient), new: password, again: password, agree: 'on' },
      maxRedirects: 0,
    })
    expect(own.status(), 'the first password').toBe(303)

    /** The days of January and their times on the portal's booking page. */
    const times = async () => {
      await patient.goto('/portal/book/')
      await patient.locator('input[name="reason"][value="orbit"]').check()
      await patient.locator('form.form button[type="submit"]').click()
      await expect(patient.locator('input[name="slot"]').first()).toBeAttached()
      return patient
        .locator('input[name="slot"]:enabled')
        .evaluateAll((all) => all.map((i) => (i as HTMLInputElement).value))
    }
    const before = await times()
    expect(before).toContain('2027-01-20T16:00')
    expect(before).toContain('2027-01-25T17:00')

    await close(desk.page, { from: '2027-01-20' })
    await close(desk.page, { from: '2027-01-25', hours: ['17:00', '18:00'] })
    const after = await times()
    expect(after.filter((v) => v.startsWith('2027-01-20'))).toEqual([])
    expect(after).not.toContain('2027-01-25T17:45')
    expect(after).toContain('2027-01-25T18:00')
  },
)

// ---------- BA-146 ----------

for (const view of [
  { name: 'phone 360', viewport: PHONE },
  { name: 'desktop 1280', viewport: DESKTOP },
]) {
  team(
    `BA-146 R33b: two visits are listed with their phones and nothing closes until one answer is chosen; "still take place" marks none, "cannot" marks both, ${view.name}`,
    async ({ team, clinic }) => {
      const desk = await team.join('assistant', { viewport: view.viewport })
      const { page } = desk
      const date = view.viewport === PHONE ? '2027-06-05' : '2027-06-12'
      const visits = [await book(desk, date, '16:00'), await book(desk, date, '16:15')]

      await fillClose(page, { from: date })
      const list = page.getByRole('main')
      for (const v of visits) {
        await expect(list.getByRole('listitem').filter({ hasText: v.name })).toBeVisible()
        await expect(list.getByRole('link', { name: new RegExp(v.tel.slice(-4)) })).toHaveCount(1)
      }
      await expect(page.getByRole('radio', { name: W.fa.yes })).not.toBeChecked()
      await expect(page.getByRole('radio', { name: W.fa.no })).not.toBeChecked()
      await press(page, W.fa.close)
      await expect(page.getByText(W.fa.standNone)).toBeVisible()
      await expect(page.getByRole('radio', { name: W.fa.yes })).toBeFocused()
      expect(
        clinic.sql(
          `SELECT COUNT(*) AS n FROM closure WHERE created_by = ${String(desk.loginId)}`,
        )[0]?.n,
      ).toBe(0)
      expect(await sideways(page)).toBe(0)

      // "They still take place": no mark, and nothing new is taken.
      await page.getByRole('radio', { name: W.fa.yes }).check()
      await press(page, W.fa.close)
      await expectDay(page, date, W.fa.closed)
      await expect(cell(page, date).getByText(W.fa.move(2))).toHaveCount(0)
      for (const v of visits) {
        expect(stateOf(clinic, v.name)).toMatchObject({ status: 'booked', closure_id: null })
      }
      const taken = await send(desk, '/staff/bookings/', {
        slot: `${date}T16:30`,
        name: `Wd ${word()}`,
        tel: mobile(),
        child: 'no',
        reason: 'orbit',
      })
      expect(taken.status(), 'no new booking').toBe(409)
      await page.goto(monthOfDay('office', date))
      await press(page, W.fa.openDay(dayName(date)))

      // "Cannot take place": both stay booked and are marked.
      await close(page, { from: date, stand: 'no' })
      await expect(cell(page, date).getByText(W.fa.move(2))).toBeVisible()
      for (const v of visits) {
        expect(stateOf(clinic, v.name)).toMatchObject({ status: 'booked' })
        expect(stateOf(clinic, v.name).closure_id).not.toBeNull()
      }

      // Cancelling one makes the count 1; reopening makes it 0 and cancels nothing.
      const one = visits[0]?.name ?? ''
      const id = must(clinic.sql(`SELECT id FROM booking WHERE name = ${q(one)}`)[0], 'the id').id
      const cancelled = await send(desk, `/staff/bookings/${String(id)}/cancel/`, { free: 'open' })
      expect(cancelled.status()).toBe(303)
      await page.goto(monthOfDay('office', date))
      await expect(cell(page, date).getByText(W.fa.move(1))).toBeVisible()
      await press(page, W.fa.openDay(dayName(date)))
      await expect(notice(page)).toContainText(`${dayName(date)} باز شد.`)
      await expect(cell(page, date).getByText(W.fa.move(1))).toHaveCount(0)
      expect(stateOf(clinic, visits[1]?.name ?? '')).toMatchObject({
        status: 'booked',
        closure_id: null,
      })
    },
  )
}

for (const [n, c] of [
  { first: 'office', reopen: 'office', visit: true, date: '2027-07-03' },
  { first: 'office', reopen: 'doctor', visit: true, date: '2027-07-10' },
  { first: 'doctor', reopen: 'office', visit: false, date: '2027-07-17' },
  { first: 'doctor', reopen: 'doctor', visit: false, date: '2027-07-24' },
].entries()) {
  team(
    `BA-146 DS-169: a day closed for the office and for the doctor, ${c.first} first, ${c.visit ? 'with a visit' : 'without a visit'}: reopening the ${c.reopen}'s closure warns and never says it is open`,
    async ({ team, clinic }) => {
      const lang: Lang = n % 2 === 0 ? 'fa' : 'en'
      const w = W[lang]
      const desk = await team.join('assistant', { viewport: n < 2 ? PHONE : DESKTOP })
      const { page } = desk
      const { date } = c
      const visit = c.visit ? await book(desk, date, '17:00') : null
      const closeFor = (who: 'office' | 'doctor') =>
        close(page, {
          who: who === 'office' ? 'office' : 1,
          from: date,
          lang,
          ...(c.visit ? { stand: 'no' as const } : {}),
        })
      const other = c.first === 'office' ? 'doctor' : 'office'
      await closeFor(c.first as 'office' | 'doctor')
      await closeFor(other)

      await page.goto(monthOfDay(1, date, lang))
      const rows = page.getByRole('region', { name: /./ }).getByRole('listitem')
      const row = rows.filter({
        hasText: c.reopen === 'office' ? w.office : w.only(FIRST_DOCTOR[lang]),
      })
      await row.getByRole('button', { name: w.openDay(dayName(date, lang)) }).click()

      const said = notice(page)
      if (visit !== null) {
        await expect(said).toContainText(
          lang === 'fa' ? 'هنوز بسته است و باید تغییر کند' : 'still needs a new time',
        )
        await expect(cell(page, date, lang).getByText(w.move(1))).toBeVisible()
        expect(stateOf(clinic, visit.name).closure_id).not.toBeNull()
      } else {
        await expect(said).toContainText(
          lang === 'fa' ? 'هنوز برای' : `${dayName(date, lang)} is still closed for`,
        )
      }
      await expect(said).not.toContainText(
        lang === 'fa' ? `${dayName(date)} باز شد.` : `${dayName(date, lang)} is open.`,
      )
      // Reopening the office's closure lands on the office's month; the day is the doctor's.
      await page.goto(monthOfDay(1, date, lang))
      await expectDay(page, date, w.closed, lang)
      await page.goto(`${PREFIX[lang]}/staff/bookings/new/month/${date}/1/`)
      await expect(page.locator(`input[name="slot"][value^="${date}"]`)).toHaveCount(0)

      // The other one reopened: now it is open and nothing is marked.
      await page.goto(monthOfDay(1, date, lang))
      await press(page, w.openDay(dayName(date, lang)))
      await expect(notice(page)).toContainText(
        lang === 'fa' ? `${dayName(date)} باز شد.` : `${dayName(date, lang)} is open.`,
      )
      await expectDay(page, date, w.openTag, lang)
      if (visit !== null) {
        expect(stateOf(clinic, visit.name)).toMatchObject({ status: 'booked', closure_id: null })
      }
    },
  )
}

// ---------- A day that changes while somebody types ----------

team(
  'BA-146 R33b: a visit booked while the closing form is open is in the list after sending, and the day is not closed without an answer',
  async ({ team, clinic }) => {
    const desk = await team.join('assistant')
    const other = await team.join('assistant')
    const date = '2027-04-03'
    await fillClose(desk.page, { from: date })
    await expect(desk.page.getByRole('radio', { name: W.fa.yes })).toHaveCount(0)
    const visit = await book(other, date, '18:00')
    await press(desk.page, W.fa.close)
    await expect(desk.page.getByRole('listitem').filter({ hasText: visit.name })).toBeVisible()
    await expect(desk.page.getByText(W.fa.standNone)).toBeVisible()
    expect(
      clinic.sql(`SELECT COUNT(*) AS n FROM closure WHERE created_by = ${String(desk.loginId)}`)[0]
        ?.n,
    ).toBe(0)
    expect(stateOf(clinic, visit.name).status).toBe('booked')
  },
)

const TAKEN = 'این ساعت چند لحظه پیش گرفته شد. ساعت دیگری انتخاب کنید.'

/** The time's own label: its radio is drawn under it. */
const pickTime = (page: Page, value: string) =>
  page.locator('label', { has: page.locator(`input[name="slot"][value="${value}"]`) }).click()

const lastName = (page: Page) => page.getByLabel('نام خانوادگی بیمار', { exact: true })

async function fillVisitor(page: Page, last: string) {
  await fillName(page, `Wd ${last}`)
  await page.locator('#n-tel').fill(mobile())
  await page.getByRole('group', { name: 'این نوبت برای کودک است؟' }).getByLabel('خیر').check()
  await page.locator('#n-reason').selectOption('orbit')
}

team(
  'R34 BA-145: a day closed while a phone booking for it is being typed takes no visit; what was typed stays and another time is saved',
  async ({ team, clinic }) => {
    const desk = await team.join('assistant')
    const other = await team.join('assistant')
    const { page } = desk
    const date = '2027-04-05'
    const last = word()

    // The form of one fixed time.
    await page.goto(`/staff/bookings/new/${date}/1600/`)
    await fillVisitor(page, last)
    await close(other.page, { from: date })
    await press(page, 'ثبت نوبت')
    await expect(page.getByRole('alert')).toContainText(TAKEN)
    await expect(lastName(page)).toHaveValue(last)
    await expect(page.locator(`input[name="slot"][value^="${date}"]`)).toHaveCount(0)
    expect(clinic.sql(`SELECT id FROM booking WHERE name = ${q(`Wd ${last}`)}`)).toEqual([])

    // The month's list, a time chosen before the day closes.
    const next = '2027-04-07'
    await page.goto('/staff/bookings/new/month/2027-04-05/1/')
    await fillVisitor(page, last)
    const time = page.locator(`input[name="slot"][value="${next}T16:30"]`)
    await page.locator('summary', { hasText: dayName(next) }).click()
    await pickTime(page, `${next}T16:30`)
    await close(other.page, { from: next })
    await press(page, 'ثبت نوبت')
    await expect(page.getByRole('alert')).toContainText(TAKEN)
    await expect(lastName(page)).toHaveValue(last)
    await expect(time).toHaveCount(0)
    await expect(page.locator(`input[name="slot"][value^="${next}"]`)).toHaveCount(0)
    expect(clinic.sql(`SELECT id FROM booking WHERE name = ${q(`Wd ${last}`)}`)).toEqual([])
  },
)

team(
  'R34 BA-150: a time taken while a phone booking is typed is refused, the entry is kept and the next time is booked once',
  async ({ team, clinic }) => {
    const desk = await team.join('assistant', { viewport: DESKTOP })
    const other = await team.join('assistant')
    const { page } = desk
    const date = '2027-04-10'
    const last = word()
    await page.goto('/staff/bookings/new/month/2027-04-10/1/')
    await fillVisitor(page, last)
    const day = page.locator('summary', { hasText: dayName(date) })
    await day.click()
    await pickTime(page, `${date}T16:00`)
    const theirs = await book(other, date, '16:00')
    await press(page, 'ثبت نوبت')
    await expect(page.getByRole('alert')).toContainText(TAKEN)
    await expect(lastName(page)).toHaveValue(last)
    await expect(page.locator(`input[name="slot"][value="${date}T16:00"]`)).toHaveCount(0)
    const free = page.locator(`input[name="slot"][value="${date}T16:15"]`)
    if (!(await free.isVisible())) await day.click()
    await pickTime(page, `${date}T16:15`)
    await expect(free).toBeChecked()
    await press(page, 'ثبت نوبت')
    await expect(page).toHaveURL(new RegExp(`/staff/day/${date}/`))
    expect(
      clinic
        .sql(
          `SELECT name FROM booking WHERE name IN (${q(theirs.name)}, ${q(`Wd ${last}`)}) ORDER BY starts_at`,
        )
        .map((r) => r.name),
    ).toEqual([theirs.name, `Wd ${last}`])
  },
)

// ---------- BA-150: the far dates of the phone booking ----------

/** The days of the month list on screen, as the values of its times give them. */
const listed = async (page: Page) =>
  [
    ...new Set(
      await page
        .locator('input[name="slot"]')
        .evaluateAll((all) => all.map((i) => (i as HTMLInputElement).value.slice(0, 10))),
    ),
  ].sort()

for (const [js, view] of [
  [true, PHONE],
  [false, DESKTOP],
] as const) {
  team(
    `BA-150 DS-163: the last of the 12 months is one press away by keyboard, keeps what was typed, and its last office day is booked (script ${js ? 'on' : 'off'}, ${String(view.width)})`,
    async ({ team, clinic }) => {
      const desk = await team.join('assistant', { viewport: view, js })
      const { page } = desk
      const last = word()
      const note = `wd-note-${word()}`
      await page.goto('/staff/bookings/new/month/2026-12-12/1/')
      await fillVisitor(page, last)
      await page.getByLabel('یادداشت').fill(note)

      const months = page.getByRole('group', { name: 'ماه', exact: true }).getByRole('button')
      await expect(months).toHaveCount(13)
      await months.last().focus()
      await page.keyboard.press('Enter')
      await expect(
        page.getByRole('group', { name: new RegExp(monthName('2027-12-11')) }),
      ).toBeVisible()
      await expect(months.last()).toHaveAttribute('aria-current', 'true')
      await expect(page.locator(':focus')).toContainText(monthName('2027-12-11'))
      await expect(lastName(page)).toHaveValue(last)
      await expect(page.getByLabel('یادداشت')).toHaveValue(note)

      // 12 December 2027 is the last day; no office day after the 11th is listed.
      const days = await listed(page)
      expect(days.at(-1)).toBe('2027-12-11')

      await page.locator('summary', { hasText: dayName('2027-12-11') }).focus()
      await page.keyboard.press('Enter')
      const time = page.locator('input[name="slot"][value="2027-12-11T19:15"]')
      await time.focus()
      await page.keyboard.press('Space')
      await expect(page.locator('input[name="slot"]:checked')).toHaveCount(1)
      await press(page, 'ثبت نوبت')
      await expect(page).toHaveURL(/\/staff\/day\/2027-12-11\//)
      expect(stateOf(clinic, `Wd ${last}`).status).toBe('booked')

      const beyond = await send(desk, '/staff/bookings/', {
        slot: '2027-12-13T16:00',
        name: `Wd ${word()}`,
        tel: mobile(),
        child: 'no',
        reason: 'orbit',
      })
      expect(beyond.status(), 'past 12 months').not.toBe(303)
    },
  )
}

team(
  'BA-145 BA-150: runs across the end of a Persian and of a Gregorian month close on both sides, in the month and in the phone booking',
  async ({ team }) => {
    const fa = await team.join('assistant', { viewport: DESKTOP })
    const en = await team.join('admin', { lang: 'en' })
    const { page } = fa
    // 20 March 2027 is the last day of Esfand 1405; 22 March is in Farvardin 1406.
    await page.goto('/staff/bookings/new/month/2027-03-20/1/')
    let days = await listed(page)
    expect(days.at(-1)).toBe('2027-03-20')
    await page.goto('/staff/bookings/new/month/2027-03-22/1/')
    days = await listed(page)
    expect(days[0]).toBe('2027-03-22')

    await close(page, { from: '2027-03-20', to: '2027-03-22' })
    await expectDay(page, '2027-03-20', W.fa.closed)
    await page.goto(monthOfDay('office', '2027-03-22'))
    await expectDay(page, '2027-03-22', W.fa.closed)
    await page.goto('/staff/bookings/new/month/2027-03-20/1/')
    expect(await listed(page)).not.toContain('2027-03-20')
    await page.goto('/staff/bookings/new/month/2027-03-22/1/')
    days = await listed(page)
    expect(days).not.toContain('2027-03-22')
    expect(days[0]).toBe('2027-03-24')

    // 31 March and 1 April: two Gregorian months, one Persian.
    await close(en.page, { from: '2027-03-31', to: '2027-04-01', lang: 'en' })
    await expectDay(en.page, '2027-03-31', W.en.closed, 'en')
    await en.page.goto(monthOfDay('office', '2027-04-01', 'en'))
    await expect(
      en.page.getByRole('heading', { name: monthName('2027-04-01', 'en'), exact: true }),
    ).toBeVisible()
    await en.page.goto('/en/staff/bookings/new/month/2027-03-01/1/')
    days = await listed(en.page)
    expect(days.at(-1)).toBe('2027-03-29')
    await en.page.goto('/en/staff/bookings/new/month/2027-04-01/1/')
    expect((await listed(en.page))[0]).toBe('2027-04-03')
  },
)

// ---------- BA-157: the weekly hours ----------

const DAY_FA = { sun: 'یکشنبه', tue: 'سه‌شنبه', mon: 'دوشنبه' } as const

const hoursForm = (page: Page) => ({
  day: (d: keyof typeof DAY_FA) => page.getByRole('checkbox', { name: DAY_FA[d], exact: true }),
  from: (d: keyof typeof DAY_FA) =>
    page.getByRole('group', { name: DAY_FA[d], exact: true }).getByLabel(/^از ساعت/),
  to: (d: keyof typeof DAY_FA) =>
    page.getByRole('group', { name: DAY_FA[d], exact: true }).getByLabel(/^تا ساعت/),
  length: page.getByLabel('طول هر نوبت'),
  save: () => press(page, 'ثبت'),
})

const storedHours = (clinic: Clinic, doctor: number) =>
  clinic.sql(
    `SELECT weekday, opens, closes, slot_minutes FROM doctor_hours WHERE doctor_id = ${String(doctor)} ORDER BY weekday`,
  )

for (const js of [true, false]) {
  team(
    `BA-157 R68a: each weekday has its own hours; nine times on the Sunday, seven on the Tuesday, kept after an assistant saves, refused forms keep what was typed (script ${js ? 'on' : 'off'})`,
    async ({ team, clinic }) => {
      const opto = await team.join('optometrist', { viewport: js ? PHONE : DESKTOP, js })
      const desk = await team.join('assistant', { js })
      const boss = await team.join('admin')
      const visitor = await team.visitor()
      const { page } = opto
      const url = `/staff/doctors/${String(opto.doctorId)}/hours/`
      const sunday = '2026-12-20'
      const tuesday = '2026-12-22'
      const form = hoursForm(page)

      // Reached from "my working days".
      await page.goto('/staff/closures/')
      await page.getByRole('link', { name: 'تغییر ساعت کار هفتگی' }).click()
      await expect(page).toHaveURL(new RegExp(`${url}$`))

      // Refused: no day; then an end not after its start, and a day with one time missing.
      await form.length.selectOption('20')
      await form.save()
      await expect(page.getByText('دست‌کم یک روز را انتخاب کنید.')).toBeVisible()
      await expect(form.length).toHaveValue('20')
      await form.day('sun').check()
      await form.from('sun').selectOption('13:00')
      await form.to('sun').selectOption('10:00')
      await form.day('tue').check()
      await form.from('tue').selectOption('16:30')
      await form.save()
      await expect(page.getByText('ساعت پایان باید بعد از ساعت شروع باشد.')).toBeVisible()
      await expect(page.getByText('ساعت شروع و ساعت پایان را انتخاب کنید.')).toBeVisible()
      await expect(form.from('sun')).toHaveValue('13:00')
      await expect(form.to('sun')).toHaveValue('10:00')
      await expect(form.from('tue')).toHaveValue('16:30')
      await expect(form.length).toHaveValue('20')
      expect(storedHours(clinic, opto.doctorId)).toEqual([])

      await form.from('sun').selectOption('10:00')
      await form.to('sun').selectOption('13:00')
      await form.to('tue').selectOption('19:00')
      await form.save()
      const main = page.getByRole('main')
      await expect(main).toContainText(
        `${DAY_FA.sun}، ${faDigits('10:00')} تا ${faDigits('13:00')}`,
      )
      await expect(main).toContainText(
        `${DAY_FA.tue}، ${faDigits('16:30')} تا ${faDigits('19:00')}`,
      )
      await expect(main).toContainText(`هر نوبت ${faDigits('20')} دقیقه`)
      const saved = storedHours(clinic, opto.doctorId)
      expect((await offered(visitor, sunday, true)).length).toBe(9)
      expect((await offered(visitor, tuesday, true)).length).toBe(7)

      // The assistant reaches the same form, sees the values and saves them; nothing changes.
      await desk.page.goto(url)
      const theirs = hoursForm(desk.page)
      await expect(theirs.from('tue')).toHaveValue('16:30')
      await theirs.save()
      await expect(desk.page).toHaveURL(/\/staff\/doctors\/#done$/)
      expect(storedHours(clinic, opto.doctorId)).toEqual(saved)
      await page.goto(url)
      await expect(form.day('sun')).toBeChecked()
      await expect(form.from('sun')).toHaveValue('10:00')
      await expect(form.to('tue')).toHaveValue('19:00')
      await expect(form.length).toHaveValue('20')
      await expect(
        page.getByText('نوبت‌هایی که پیش از این ثبت شده‌اند سر جای خود می‌مانند.'),
      ).toBeVisible()

      // A visit on a Sunday stays when Sunday is taken out.
      const visit = await book(desk, sunday, '10:20', opto.doctorId)
      const before = stateOf(clinic, visit.name)
      await page.goto(url)
      await form.day('sun').uncheck()
      await form.save()
      await expect(page.getByRole('main')).not.toContainText(`${DAY_FA.sun}، ${faDigits('10:00')}`)
      expect(stateOf(clinic, visit.name)).toEqual(before)
      expect(await offered(visitor, sunday, true)).toEqual([])

      // Nobody has the form for Dr Ferdousi, and the optometrist none for another calendar.
      for (const who of [opto, desk, boss]) {
        const res = await who.page.goto('/staff/doctors/1/hours/')
        expect(res?.status(), 'the hours of Dr Ferdousi').toBe(404)
      }
      const refused = await send(opto, '/staff/doctors/1/hours/', {
        ticks: 'on',
        sun: 'on',
        sun_opens: '10:00',
        sun_closes: '11:00',
        slot_minutes: '15',
      })
      expect(refused.status()).toBe(404)
      const other = await team.join('optometrist')
      const theirPage = await opto.page.goto(`/staff/doctors/${String(other.doctorId)}/hours/`)
      expect(theirPage?.status(), 'another calendar').toBe(403)
      const theirForm = await send(opto, `/staff/doctors/${String(other.doctorId)}/hours/`, {
        ticks: 'on',
        sun: 'on',
        sun_opens: '10:00',
        sun_closes: '11:00',
        slot_minutes: '15',
      })
      expect(theirForm.status()).toBe(403)
      expect(storedHours(clinic, other.doctorId)).toEqual([])

      const log = await history(boss)
      await expect(log.getByRole('row').filter({ hasText: opto.name.fa }).first()).toBeVisible()
      await expect(log).toContainText(faDigits('16:30'))
    },
  )
}

// ---------- BA-147: a doctor's own days ----------

for (const role of ['first', 'optometrist'] as const) {
  team(
    `BA-147 R68a: ${role === 'first' ? 'Dr Ferdousi' : 'the optometrist'} closes, opens and reopens their own days only, also a day an assistant closed; visits inside have no control for them`,
    async ({ team, clinic }) => {
      const me = await team.join(role)
      const desk = await team.join('assistant', { viewport: DESKTOP })
      if (role === 'optometrist') hoursOf(clinic, me.doctorId, [['sun', '10:00', '12:00']])
      const { page } = me
      const own = me.doctorId
      // A day of the calendar, one of the same month to open, and one the office closes.
      const [work, extra, theirs] =
        role === 'first'
          ? ['2027-02-22', '2027-02-25', '2027-02-27']
          : ['2027-02-21', '2027-02-25', '2027-02-28']
      const visit = await book(desk, work, role === 'first' ? '16:00' : '10:00', own)

      await page.goto('/staff/closures/')
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(W.fa.own)
      // Dr Ferdousi's weekly hours are read only; the optometrist's have the control.
      await expect(page.getByRole('link', { name: 'تغییر ساعت کار هفتگی' })).toHaveCount(
        role === 'first' ? 0 : 1,
      )

      // Close with a visit inside that cannot take place.
      await close(page, { who: own, from: work, stand: 'no' })
      await expectDay(page, work, W.fa.closed)
      await expect(cell(page, work).getByText(W.fa.move(1))).toBeVisible()
      await page.goto(`/staff/day/${work}/`)
      await expect(page.getByRole('main')).toContainText(visit.name)
      // By address, so that a link in a closed menu counts too.
      await expect(page.locator('main a[href*="/cancel/"], main a[href*="/move/"]')).toHaveCount(0)
      await desk.page.goto(`/staff/day/${work}/`)
      await expect(desk.page.locator('main a[href*="/cancel/"]')).not.toHaveCount(0)
      expect(stateOf(clinic, visit.name).status).toBe('booked')
      await desk.page.goto(monthOfDay('office', work))
      await expect(cell(desk.page, work).getByText(W.fa.move(1))).toBeVisible()

      await page.goto(monthOfDay(own, work))
      await press(page, W.fa.openDay(dayName(work)))
      await expect(notice(page)).toContainText(`${dayName(work)} باز شد.`)

      // Open specially.
      await page.goto(formOfDay(own, extra, 'open'))
      await expect(page.getByRole('checkbox')).toHaveCount(0)
      await page.getByLabel(W.fa.fromHour).selectOption('10:00')
      await page.getByLabel(W.fa.toHour).selectOption('11:00')
      await press(page, W.fa.open)
      await expectDay(page, extra, W.fa.extra)

      // What the assistant closed on this calendar, the doctor reopens.
      await close(desk.page, { who: own, from: theirs })
      await page.goto(monthOfDay(own, theirs))
      await press(page, W.fa.openDay(dayName(theirs)))
      await expect(notice(page)).toContainText(`${dayName(theirs)} باز شد.`)

      // A closure of the whole office: seen, with no control, and whom to ask.
      await close(desk.page, { from: theirs })
      await page.goto(monthOfDay(own, theirs))
      await expectDay(page, theirs, W.fa.closed)
      await expect(page.getByRole('main')).toContainText('با مدیر یا منشی صحبت کنید')
      await expect(page.getByRole('button', { name: W.fa.openDay(dayName(theirs)) })).toHaveCount(0)
      const closureId = must(
        clinic.sql(
          `SELECT id FROM closure WHERE created_by = ${String(desk.loginId)} AND doctor_id IS NULL`,
        )[0],
        'the office closure',
      ).id
      const reopen = await send(me, `/staff/closures/${String(closureId)}/reopen/`, {})
      expect(reopen.status()).toBe(403)

      // Another doctor's calendar and the office's: no form, and a direct request is refused.
      const otherCalendar = role === 'first' ? 999 : 1
      for (const who of role === 'first' ? (['office'] as const) : (['office', 1] as const)) {
        const res = await page.goto(formOfDay(who, '2027-03-01', 'close'))
        expect(res?.status(), String(who)).toBe(403)
        const answer = await send(me, '/staff/closures/', {
          date: '2027-03-01',
          to_date: '2027-03-01',
          span: 'day',
          doctor: who === 'office' ? '' : String(otherCalendar),
        })
        expect(answer.status(), String(who)).toBe(403)
      }
    },
  )
}

// ---------- BA-150 (R33a, DS-52): reflow and axe on the month and the three forms ----------

for (const lang of ['fa', 'en'] as const) {
  team(
    `BA-145 DS-52: the month and the forms to close, to open and for the weekly hours pass axe and do not scroll sideways at 320 px (${lang})`,
    async ({ team, clinic }) => {
      const desk = await team.join('admin', { lang, viewport: { width: 320, height: 700 } })
      const opto = await team.join('optometrist', { lang })
      hoursOf(clinic, opto.doctorId, [['sun', '10:00', '12:00']])
      const date = '2027-09-04'
      await book(desk, date, '16:00')
      const { page } = desk
      for (const path of [
        monthOfDay('office', date, lang),
        formOfDay('office', date, 'close', lang),
        formOfDay(1, '2027-09-05', 'open', lang),
        `${PREFIX[lang]}/staff/doctors/${String(opto.doctorId)}/hours/`,
      ]) {
        const res = await page.goto(path)
        expect(res?.status(), path).toBe(200)
        expect(await sideways(page), path).toBe(0)
        expect(await axe(page), path).toEqual([])
      }
      expect(latinDigits(await page.getByRole('main').innerText())).toContain('10:00')
    },
  )
}
