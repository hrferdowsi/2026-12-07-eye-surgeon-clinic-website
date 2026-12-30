// cr-11-T96: the look-up for acting as a user (BA-111), for merging two records (BA-55, BA-125) and
// for a new message (BA-125, BA-126, BA-69), on the built pages of the Worker, by keyboard, with
// scripts on and off, in Persian and English. The act itself is cr11-acting.spec.ts's, what a merge
// moves is cr8-merge.spec.ts's, and the Patients page, the phone visit, check-in and linking are
// cr11-lookup.spec.ts's and cr11-lookup-tasks.spec.ts's. Every test makes the logins and records it
// looks for; the seeded admin is only signed in to.
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import {
  Actor,
  BASE,
  SEEDED,
  SEED_PASSWORD,
  VIEWS,
  assistant,
  clientAddress,
  faDigits,
  firstSignIn,
  loginIdOf,
  newPatient,
  newStaff,
  q,
  settled,
  sql,
  uiSignIn,
  word,
} from './cr8-support.js'
import { must } from './cr2-support.js'
import { LANGS, choose, deskOnScreen, prefix, type Lang } from './cr11-lookup-support.js'

test.use({ baseURL: BASE, locale: 'fa' })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

const T = {
  en: {
    who: 'The user’s name, email, patient number or sign-in number',
    users: 'Matching users',
    role: 'Role',
    search: 'Search',
    noUser: (t: string) =>
      `No user found for "${t}". Check the spelling, or search by patient number. A patient without an account is not listed here.`,
    roles: { patient: 'Patient', assistant: 'Assistant', doctor: 'Doctor' },
    first: 'First record',
    second: 'Second record',
    patients: 'Matching patients',
    change: 'Change patient',
    compare: 'Compare the two records',
    sure: 'I have checked both records and they are the same person.',
    merge: 'Merge them',
    choose: 'Choose the patient from the list.',
    noPatient: (t: string) => `No patient found for "${t}".`,
    create: 'Create a new record',
    to: 'To',
    about: 'About a patient (optional)',
    text: 'Message to a colleague',
    send: 'Send message',
  },
  fa: {
    who: 'نام، ایمیل، شمارهٔ پرونده یا شمارهٔ ورود کاربر',
    users: 'کاربران پیداشده',
    role: 'نقش',
    search: 'جست‌وجو',
    noUser: (t: string) =>
      `کاربری برای «${t}» پیدا نشد. املا را بررسی کنید یا با شمارهٔ پرونده جست‌وجو کنید. بیماری که حساب ندارد در این فهرست نیست.`,
    roles: { patient: 'بیمار', assistant: 'منشی', doctor: 'پزشک' },
    first: 'پروندهٔ اول',
    second: 'پروندهٔ دوم',
    patients: 'بیماران پیداشده',
    change: 'تغییر بیمار',
    compare: 'مقایسهٔ دو پرونده',
    sure: 'هر دو پرونده را دیده‌ام و مطمئنم یک نفرند.',
    merge: 'یکی شوند',
    choose: 'بیمار را از فهرست انتخاب کنید.',
    noPatient: (t: string) => `بیماری برای «${t}» پیدا نشد`,
    create: 'ساختن پروندهٔ تازه',
    to: 'به',
    about: 'دربارهٔ بیمار (اختیاری)',
    text: 'پیام به همکار',
    send: 'فرستادن پیام',
  },
} as const

const main = (page: Page) => page.getByRole('main')
const shown = (lang: Lang, s: string) => (lang === 'fa' ? faDigits(s) : s)
const actPath = (lang: Lang) => `${prefix(lang)}/staff/admin/act/`
const mergePath = (lang: Lang) => `${prefix(lang)}/staff/admin/merge/`
const messagePath = (lang: Lang) => `${prefix(lang)}/staff/messages/new/`
const url = (path: string) => new RegExp(`${BASE}${path}(#[a-z-]+)?$`)

const combo = (page: Page, label: string, list: string) => {
  const options = page.getByRole('listbox', { name: list, exact: true })
  return {
    field: page.getByRole('combobox', { name: label, exact: true }),
    list: options,
    options: options.getByRole('option'),
    plain: page.getByRole('textbox', { name: label, exact: true }),
  }
}
const chosenGroup = (page: Page, label: string) =>
  page.getByRole('group', { name: label, exact: true })

const axe = async (page: Page) => {
  await settled(page)
  const found = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  expect(found.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' ')}`)).toEqual(
    [],
  )
}

async function adminOnScreen(page: Page, lang: Lang) {
  await uiSignIn(page, SEEDED.admin, SEED_PASSWORD, prefix(lang))
  await expect(page).toHaveURL(url(`${prefix(lang)}/staff/admin/`))
}

/** A patient with a record and a login that has its own password, and nobody else's surname. */
async function patientUser() {
  const desk = await assistant()
  const last = word()
  const p = await newPatient(desk, { login: 'new', last })
  await desk.close()
  const own = await firstSignIn(p.number, must(p.otp, 'a one-time password').password)
  return { ...p, name: `${p.first} ${p.last}`, password: own.password, actor: own.actor }
}

const actsOn = (login: number) =>
  sql(`SELECT id FROM audit WHERE action = 'act_start' AND target_login = ${String(login)}`).length
const tag = (page: Page) => page.getByRole('button', { name: /Stop acting|پایان/ })

// ---------- Acting (BA-111) ----------

for (const lang of LANGS) {
  for (const view of VIEWS) {
    test(`BA-111 (${lang}, ${view.name}): on the acting page a patient found by name is chosen by keyboard, the whole profile opens and nothing is started`, async ({
      page,
    }) => {
      await page.setViewportSize(view.viewport)
      const user = await patientUser()
      await user.actor.close()
      const id = loginIdOf(user.number)
      await adminOnScreen(page, lang)
      await page.goto(actPath(lang))
      const { field, list, options } = combo(page, T[lang].who, T[lang].users)
      await field.fill(user.last)
      await expect(options).toHaveCount(1)
      await expect(options.first()).toContainText(T[lang].roles.patient)
      await axe(page)
      await choose(page, field, list, shown(lang, user.number))
      await expect(page).toHaveURL(url(`${actPath(lang)}${String(id)}/`))
      await expect(main(page).getByRole('heading', { level: 1 })).toContainText(user.name)
      await expect(tag(page)).toHaveCount(0)
      expect(actsOn(id)).toBe(0)
      expect(decodeURIComponent(page.url())).not.toContain(user.last)
    })
  }

  test(`BA-111, BA-123 (${lang}): assistants and doctors are found by name, email and sign-in number with their role, the role filter narrows, and a patient without an account is not listed`, async ({
    page,
  }) => {
    const family = word()
    const staff = await newStaff('assistant', {
      name_fa: `Sample ${family}`,
      name_en: `Sample ${family}`,
    })
    await staff.actor.close()
    const name = `Sample ${family}`
    const desk = await assistant()
    const noLogin = await newPatient(desk, { last: word() })
    await desk.close()
    await adminOnScreen(page, lang)
    await page.goto(actPath(lang))
    const { field, options } = combo(page, T[lang].who, T[lang].users)
    for (const term of [family, staff.email]) {
      await field.fill(term)
      await expect(options, term).toHaveCount(1)
      await expect(options.first(), term).toContainText(name)
      await expect(options.first(), term).toContainText(T[lang].roles.assistant)
    }
    await field.fill('')
    await page.getByRole('combobox', { name: T[lang].role, exact: true }).selectOption('patient')
    await field.fill(family)
    await expect(main(page).getByText(T[lang].noUser(family)).first()).toBeVisible()
    await expect(options).toHaveCount(0)
    await page.getByRole('combobox', { name: T[lang].role, exact: true }).selectOption('')
    for (const term of [noLogin.last, noLogin.number]) {
      await field.fill(term)
      await expect(main(page).getByText(T[lang].noUser(term)).first(), term).toBeVisible()
      await expect(options, term).toHaveCount(0)
    }
    await expect(page.getByRole('button', { name: T[lang].create })).toHaveCount(0)
    await expect(page.getByRole('link', { name: T[lang].create })).toHaveCount(0)
  })

  // DS-121 and the contract (303 for exactly one result) open the profile of a single match; with
  // more than one, Enter opens nobody (BA-125).
  test(`BA-111, BA-125, DS-121 (${lang}): on the acting page Enter with nothing highlighted runs the search: two matches are listed and nobody is opened; one match opens its profile and starts nothing`, async ({
    page,
  }) => {
    const user = await patientUser()
    await user.actor.close()
    const family = word()
    const two = [] as { email: string }[]
    for (let i = 0; i < 2; i += 1) {
      const staff = await newStaff('assistant', {
        name_fa: `Sample ${family}`,
        name_en: `Sample ${family}`,
      })
      await staff.actor.close()
      two.push(staff)
    }
    const id = loginIdOf(user.number)
    await adminOnScreen(page, lang)
    await page.goto(actPath(lang))
    const { field, options } = combo(page, T[lang].who, T[lang].users)
    await field.fill(family)
    await expect(options).toHaveCount(2)
    await field.press('Enter')
    await expect(
      main(page).getByRole('heading', { level: 2, name: new RegExp(family) }),
    ).toBeFocused()
    await expect(page).toHaveURL(url(actPath(lang)))
    for (const staff of two) {
      const other = loginIdOf(staff.email)
      await expect(main(page).getByRole('listitem').filter({ hasText: staff.email })).toHaveCount(1)
      expect(actsOn(other)).toBe(0)
    }

    await page.goto(actPath(lang))
    await field.fill(user.last)
    await expect(options).toHaveCount(1)
    await field.press('Enter')
    await expect(page).toHaveURL(url(`${actPath(lang)}${String(id)}/`))
    await expect(tag(page)).toHaveCount(0)
    expect(actsOn(id)).toBe(0)
  })
}

test('BA-111: only the admin has the acting page and its look-up', async () => {
  const user = await patientUser()
  const staff = [await newStaff('assistant'), await newStaff('doctor')]
  for (const actor of [...staff.map((s) => s.actor), user.actor]) {
    const page = await actor.get('/en/staff/admin/act/')
    expect([303, 403]).toContain(page.status())
    expect(await page.text()).not.toContain(T.en.who)
    const answer = await actor.post('/en/staff/suggest/users/', { q: user.last })
    expect(answer.status()).toBe(403)
    expect(await answer.text()).not.toContain(user.last)
    await actor.close()
  }
})

// ---------- Merging (BA-55, BA-125) ----------

/** Two records with a surname of their own. */
async function pair() {
  const desk = await assistant()
  const last = word()
  const a = await newPatient(desk, { last })
  const b = await newPatient(desk, { last })
  await desk.close()
  return { last, a, b }
}

const mergedInto = (id: number) =>
  sql(`SELECT merged_into FROM patient WHERE id = ${String(id)}`)[0]?.merged_into ?? null

for (const lang of LANGS) {
  for (const view of VIEWS) {
    test(`BA-55, BA-125 (${lang}, ${view.name}): both records are chosen with the look-up by keyboard, the one chosen is not offered in the other field, and nothing is merged until confirmed`, async ({
      page,
    }) => {
      await page.setViewportSize(view.viewport)
      const { last, a, b } = await pair()
      await adminOnScreen(page, lang)
      await page.goto(mergePath(lang))
      const first = combo(page, T[lang].first, T[lang].patients)
      const second = combo(page, T[lang].second, T[lang].patients)
      const firstChosen = chosenGroup(page, T[lang].first)
      const secondChosen = chosenGroup(page, T[lang].second)

      // The second field first: the first then leaves its record out, and the other way round.
      await second.field.fill(last)
      await expect(second.options).toHaveCount(2)
      await choose(page, second.field, second.list, shown(lang, a.number))
      const change = secondChosen.getByRole('button', { name: T[lang].change, exact: true })
      await expect(change).toBeFocused()
      await first.field.fill(last)
      await expect(first.options).toHaveCount(1)
      await expect(first.options.first()).toContainText(shown(lang, b.number))
      await first.field.fill('')
      await change.press('Enter')
      await expect(second.field).toBeFocused()
      await expect(second.field).toHaveValue('')

      await first.field.fill(last)
      await expect(first.options).toHaveCount(2)
      await choose(page, first.field, first.list, shown(lang, b.number))
      await expect(
        firstChosen.getByRole('button', { name: T[lang].change, exact: true }),
      ).toBeFocused()
      await expect(firstChosen).toContainText(shown(lang, b.number))
      await second.field.fill(last)
      await expect(second.options).toHaveCount(1)
      await expect(second.options.first()).toContainText(shown(lang, a.number))
      await axe(page)
      await choose(page, second.field, second.list, shown(lang, a.number))

      await page.getByRole('button', { name: T[lang].compare, exact: true }).press('Enter')
      await expect(page).toHaveURL(url(`${mergePath(lang)}compare/`))
      expect([mergedInto(a.id), mergedInto(b.id)]).toEqual([null, null])
      await page.getByRole('checkbox', { name: T[lang].sure, exact: true }).press('Space')
      await page.getByRole('button', { name: T[lang].merge, exact: true }).press('Enter')
      await expect.poll(() => mergedInto(a.id)).toBe(b.id)
      expect(mergedInto(b.id)).toBeNull()
    })
  }

  test(`BA-125, BA-126 (${lang}): on the merge page Enter chooses nobody, nobody found offers no new record, and typed and not chosen is refused beside its field`, async ({
    page,
  }) => {
    const { a, b } = await pair()
    await adminOnScreen(page, lang)
    await page.goto(mergePath(lang))
    const first = combo(page, T[lang].first, T[lang].patients)
    await first.field.fill(a.number)
    await expect(first.options).toHaveCount(1)
    await first.field.press('Enter')
    const row = page.getByRole('radio', { name: new RegExp(a.last) })
    await expect(row).toBeVisible()
    await expect(row).not.toBeChecked()
    await expect(chosenGroup(page, T[lang].first)).toBeHidden()

    await page.goto(mergePath(lang))
    await first.field.fill('zzqx')
    await expect(main(page).getByText(T[lang].noPatient('zzqx')).first()).toBeVisible()
    await expect(first.options).toHaveCount(0)
    await expect(page.getByRole('button', { name: T[lang].create })).toHaveCount(0)
    await expect(page.getByRole('link', { name: T[lang].create })).toHaveCount(0)

    await page.getByRole('button', { name: T[lang].compare, exact: true }).press('Enter')
    await expect(first.field).toHaveAttribute('aria-invalid', 'true')
    await expect(first.field).toHaveAccessibleDescription(new RegExp(T[lang].choose))
    await expect(first.field).toHaveValue('zzqx')
    expect([mergedInto(a.id), mergedInto(b.id)]).toEqual([null, null])
  })
}

test.describe('the merge with scripts off', () => {
  test.use({ javaScriptEnabled: false })

  for (const lang of LANGS) {
    test(`BA-55, BA-130 (${lang}): Search lists each field's records, the one chosen in the first is not listed for the second, and Compare shows the two`, async ({
      page,
    }) => {
      const { last, a, b } = await pair()
      await adminOnScreen(page, lang)
      await page.goto(mergePath(lang))
      const first = combo(page, T[lang].first, T[lang].patients)
      const second = combo(page, T[lang].second, T[lang].patients)
      const search = main(page).getByRole('button', { name: T[lang].search, exact: true })
      const rows = main(page).getByRole('radio', { name: new RegExp(last) })
      const radio = (number: string) =>
        main(page).getByRole('radio', { name: new RegExp(shown(lang, number)) })

      await first.plain.fill(last)
      await search.first().press('Enter')
      await expect(rows).toHaveCount(2)
      await expect(radio(a.number)).not.toBeChecked()
      await expect(radio(b.number)).not.toBeChecked()
      await radio(b.number).press('Space')
      await second.plain.fill(last)
      await search.last().press('Enter')
      await expect(chosenGroup(page, T[lang].first)).toContainText(shown(lang, b.number))
      await expect(rows).toHaveCount(1)
      await expect(radio(a.number)).toHaveCount(1)
      await radio(a.number).press('Space')
      await page.getByRole('button', { name: T[lang].compare, exact: true }).press('Enter')
      await expect(page).toHaveURL(url(`${mergePath(lang)}compare/`))
      await expect(page.getByRole('checkbox', { name: T[lang].sure, exact: true })).toBeVisible()
      await expect(main(page)).toContainText(shown(lang, a.number))
      await expect(main(page)).toContainText(shown(lang, b.number))
      expect([mergedInto(a.id), mergedInto(b.id)]).toEqual([null, null])
    })
  }
})

// ---------- A new message (BA-125, BA-126, BA-69) ----------

const messagesWith = (text: string) =>
  sql(`SELECT patient_id, addressee FROM staff_message WHERE text = ${q(text)}`)

/** Every page on which a staff message, or one about this record, could stand. */
async function sees(actor: Actor, pid: number, text: string) {
  const found: string[] = []
  for (const path of ['/en/staff/messages/', `/en/staff/patients/${String(pid)}/messages/`]) {
    const answer = await actor.get(path)
    if ((await answer.text()).includes(text)) found.push(path)
  }
  return found.length
}

for (const lang of LANGS) {
  for (const view of VIEWS) {
    test(`BA-125, BA-69 (${lang}, ${view.name}): a new message's patient is chosen by keyboard, "change" empties the field, and the message is on that record, seen by the sender, the addressee and the admin only`, async ({
      page,
    }) => {
      await page.setViewportSize(view.viewport)
      const patient = await patientUser()
      const [addressee, other] = [await newStaff('assistant'), await newStaff('assistant')]
      const sender = await deskOnScreen(page, 'assistant', lang)
      await page.goto(messagePath(lang))
      const about = combo(page, T[lang].about, T[lang].patients)
      const chosen = chosenGroup(page, T[lang].about)
      const change = page.getByRole('button', { name: T[lang].change, exact: true })

      await page
        .getByRole('combobox', { name: T[lang].to, exact: true })
        .selectOption(String(loginIdOf(addressee.email)))
      await about.field.fill(patient.last)
      await expect(about.options).toHaveCount(1)
      await axe(page)
      await choose(page, about.field, about.list, shown(lang, patient.number))
      await expect(change).toBeFocused()
      await expect(chosen).toContainText(patient.name)
      await expect(about.field).toBeHidden()
      await change.press('Enter')
      await expect(about.field).toBeFocused()
      await expect(about.field).toHaveValue('')
      await expect(chosen).toBeHidden()

      await about.field.fill(patient.number)
      await choose(page, about.field, about.list, shown(lang, patient.number))
      await expect(change).toBeFocused()
      const text = `Note ${word()}`
      await page.getByRole('textbox', { name: T[lang].text, exact: true }).fill(text)
      await page.getByRole('button', { name: T[lang].send, exact: true }).press('Enter')
      await expect.poll(() => messagesWith(text).length).toBe(1)
      expect(messagesWith(text)[0]).toEqual({
        patient_id: patient.id,
        addressee: loginIdOf(addressee.email),
      })

      const mine = await Actor.signedIn(sender.email, sender.password)
      const boss = await Actor.signedIn(SEEDED.admin, SEED_PASSWORD)
      for (const [who, actor] of [
        ['sender', mine],
        ['addressee', addressee.actor],
        ['admin', boss],
      ] as const)
        expect(await sees(actor, patient.id, text), who).toBeGreaterThan(0)
      expect(await sees(other.actor, patient.id, text), 'another assistant').toBe(0)
      for (const path of ['/en/portal/', '/en/portal/record/', '/en/portal/visits/'])
        expect(await (await patient.actor.get(path)).text(), path).not.toContain(text)
      await Promise.all(
        [mine, boss, addressee.actor, other.actor, patient.actor].map((x) => x.close()),
      )
    })
  }

  test(`BA-125, BA-126 (${lang}): on a new message Enter chooses nobody, nobody found offers no new record, and typed and not chosen is refused with the rest kept`, async ({
    page,
  }) => {
    const desk = await assistant()
    const patient = await newPatient(desk, { last: word() })
    await desk.close()
    await deskOnScreen(page, 'assistant', lang)
    await page.goto(messagePath(lang))
    const about = combo(page, T[lang].about, T[lang].patients)
    await about.field.fill(patient.last)
    await expect(about.options).toHaveCount(1)
    await about.field.press('Enter')
    const row = page.getByRole('radio', { name: new RegExp(patient.last) })
    await expect(row).toBeVisible()
    await expect(row).not.toBeChecked()

    await page.goto(messagePath(lang))
    const text = `Note ${word()}`
    await page.getByRole('combobox', { name: T[lang].to, exact: true }).selectOption('all')
    await page.getByRole('textbox', { name: T[lang].text, exact: true }).fill(text)
    await about.field.fill('zzqx')
    await expect(main(page).getByText(T[lang].noPatient('zzqx')).first()).toBeVisible()
    await expect(about.options).toHaveCount(0)
    await expect(page.getByRole('button', { name: T[lang].create })).toHaveCount(0)
    await expect(page.getByRole('link', { name: T[lang].create })).toHaveCount(0)
    await page.getByRole('button', { name: T[lang].send, exact: true }).press('Enter')
    await expect(about.field).toHaveAttribute('aria-invalid', 'true')
    await expect(about.field).toHaveAccessibleDescription(new RegExp(T[lang].choose))
    await expect(about.field).toHaveValue('zzqx')
    await expect(page.getByRole('combobox', { name: T[lang].to, exact: true })).toHaveValue('all')
    await expect(page.getByRole('textbox', { name: T[lang].text, exact: true })).toHaveValue(text)
    expect(messagesWith(text)).toEqual([])
  })
}

test('BA-125: a message sent directly about a patient who does not exist is refused and nothing is sent', async () => {
  const staff = await newStaff('assistant')
  const text = `Note ${word()}`
  const sent = { to: 'all', patient: '999999999', text }
  // The new message's page refuses the field (Q16); the older address knows no such record.
  expect((await staff.actor.post('/en/staff/messages/new/', sent)).status()).toBe(422)
  expect((await staff.actor.post('/en/staff/messages/', sent)).status()).toBe(404)
  expect(messagesWith(text)).toEqual([])
  await staff.actor.close()
})

test.describe('a new message with scripts off', () => {
  test.use({ javaScriptEnabled: false })

  for (const lang of LANGS) {
    test(`BA-125, BA-130 (${lang}): Search gives rows with none chosen, one is chosen by Space, the text is kept and the message is on that record`, async ({
      page,
    }) => {
      const desk = await assistant()
      const patient = await newPatient(desk, { last: word() })
      await desk.close()
      await deskOnScreen(page, 'assistant', lang)
      await page.goto(messagePath(lang))
      const about = combo(page, T[lang].about, T[lang].patients)
      const text = `Note ${word()}`
      await page.getByRole('combobox', { name: T[lang].to, exact: true }).selectOption('all')
      await page.getByRole('textbox', { name: T[lang].text, exact: true }).fill(text)
      await about.plain.fill(patient.last)
      await main(page).getByRole('button', { name: T[lang].search, exact: true }).press('Enter')
      const row = page.getByRole('radio', { name: new RegExp(patient.last) })
      await expect(row).not.toBeChecked()
      await expect(page.getByRole('textbox', { name: T[lang].text, exact: true })).toHaveValue(text)
      expect(messagesWith(text)).toEqual([])
      await row.press('Space')
      await page.getByRole('button', { name: T[lang].send, exact: true }).press('Enter')
      await expect.poll(() => messagesWith(text).length).toBe(1)
      expect(messagesWith(text)[0]?.patient_id).toBe(patient.id)
    })
  }
})

// ---------- DS-147: what cr-9 and cr-10 put on the built pages stays, what they removed does not ----------

const HOME = {
  fa: {
    path: '/fa/',
    card: 'نوبت خود را آنلاین بگیرید',
    office: '/office/',
    areas: 'زمینه‌های تخصصی',
    about: 'دربارهٔ دکتر',
    aboutLink: 'آموزش، سمت‌ها و بیمارستان‌ها',
    titles: 'فوق‌تخصص استرابیسم و جراح لیزیک و کاتاراکت · فلوشیپ اربیت و پلاستیک',
    approach: 'جراحی‌های دکتر فردوسی هم به کارِ چشم و پلک توجه دارد و هم به ظاهرِ آن.',
    also: null,
    hobbies: 'بیش از هر چیز دوست دارد',
    postal: 'کد پستی: ۱۹۴۸۸۴۵۶۱۵',
  },
  en: {
    path: '/en/',
    card: 'Book your visit online',
    office: '/en/office/',
    areas: 'Areas of practice',
    about: 'About the doctor',
    aboutLink: 'Training, positions and hospitals',
    titles: 'Strabismus subspecialist, LASIK and cataract surgeon · Orbit & Plastic Fellowship',
    approach: 'His operations care for both how the eyes and eyelids work and how they appear.',
    also: 'Also written: Ahmad Ali Ferdosi',
    hobbies: 'Above all, he likes to spend his time',
    postal: 'Postal code: 1948845615',
  },
  ar: {
    path: '/ar/',
    card: 'احجز موعد\u0643 عبر الإنترنت',
    office: '/ar/office/',
    areas: 'مجالات الاختصاص',
    about: 'عن الطب\u064aب',
    aboutLink: 'الدراسة والمناصب والمستشف\u064aات',
    titles:
      'اختصاص\u064a دق\u064aق ف\u064a الحَوَل وجرّاح الل\u064aز\u0643 والساد (الماء الأب\u064aض) · زمالة ف\u064a جراحة محجر الع\u064aن والجراحة الترم\u064aم\u064aة للع\u064aن',
    approach:
      'تهتم عمل\u064aات الد\u0643تور فردوس\u064a بعمل الع\u064aن\u064aن والجفون وبمظهرها معًا.',
    also: '\u064aُ\u0643تب الاسم أ\u064aضًا: Ahmad Ali Ferdosi',
    hobbies: 'أ\u0643ثر ما \u064aحبه',
    postal: 'الرمز البر\u064aد\u064a: 1948845615',
  },
  tg: {
    path: '/tg/',
    card: 'Онлайн ба қабул сабт шавед',
    office: '/tg/office/',
    areas: 'Соҳаҳои табобат',
    about: 'Дар бораи духтур',
    aboutLink: 'Таҳсил, вазифаҳо ва беморхонаҳо',
    titles:
      'Мутахассиси олии страбизм ва ҷарроҳи LASIK ва катаракта · Феллоушип дар ҷарроҳии орбита ва ҷарроҳии пластикии чашм',
    approach:
      'Ҷарроҳиҳои духтур Фирдавсӣ ҳам ба кори чашм ва пилк ва ҳам ба намуди онҳо таваҷҷуҳ доранд.',
    also: 'Ном инчунин чунин навишта мешавад: Ahmad Ali Ferdosi',
    hobbies: 'Беш аз ҳама дӯст медорад',
    postal: 'Индекси почта: 1948845615',
  },
} as const

/** As a reader gets it: without the marks that only keep a Latin word in order. */
const plain = (s: string) => s.replace(/[\u200e\u200f\u2066-\u2069]/g, '')

for (const [lang, h] of Object.entries(HOME)) {
  for (const view of VIEWS) {
    test(`DS-147 (${lang}, ${view.name}): the home page's "About the doctor", areas heading, titles line, postal code and what was removed`, async ({
      page,
    }) => {
      await page.setViewportSize(view.viewport)
      expect((await page.goto(h.path))?.status()).toBe(200)
      await expect(
        page.getByRole('heading', { level: 2, name: h.areas, exact: true }),
      ).toBeVisible()
      await expect(main(page).getByText(h.titles, { exact: true })).toBeVisible()
      if (lang === 'en') await expect(page).toHaveTitle(/specialist in Tehran, Iran$/)

      const about = page.getByRole('region', { name: h.about, exact: true })
      await expect(about.getByRole('img')).toHaveCount(1)
      await expect(about.getByRole('figure')).toHaveText('')
      await expect(about.getByRole('heading')).toHaveCount(1)
      await expect(about.getByRole('listitem')).toHaveCount(2)
      await expect(about.getByRole('link')).toHaveCount(1)
      await expect(about.getByRole('link')).toHaveText(h.aboutLink)
      await expect(about.getByRole('button')).toHaveCount(0)
      // Under the heading: the two posts, the approach sentence, "also written" and the link; no
      // name or role line. (The experience line has no configured text yet.)
      const posts = await about.getByRole('listitem').allInnerTexts()
      const lines = plain(await about.innerText())
        .split('\n')
        .map((s) => s.trim())
        .filter((s) => s !== '')
      expect(lines).toEqual(
        [h.about, ...posts.map((s) => s.trim()), h.approach, h.also, h.aboutLink].filter(
          (s) => s !== null,
        ),
      )
      await expect(main(page)).not.toContainText(h.hobbies)

      // The green card ends with its button: no sentence about how what is written is used.
      const card = page.getByRole('region', { name: h.card, exact: true })
      await expect(card.locator('a[href*="privacy"]')).toHaveCount(0)
      const end = (await card.getByRole('link').last().innerText()).trim()
      expect((await card.innerText()).trim().endsWith(end), end).toBe(true)

      await expect(page.getByRole('contentinfo')).toContainText(h.postal)
      await expect(page.locator('a[href*="linkedin"]')).toHaveCount(0)
      expect((await page.goto(h.office))?.status()).toBe(200)
      await expect(main(page)).toContainText(h.postal)
      await expect(page.locator('a[href*="linkedin"]')).toHaveCount(0)
    })
  }
}
