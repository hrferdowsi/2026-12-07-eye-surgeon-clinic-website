// cr-11: the one helper of the look-up's specs (T94, then T95 and T96): it signs a new staff login
// in, types, reads the options and chooses, by keyboard, finding everything by role and name. The
// look-up's own words are the pages' (web/src/i18n/portal.ts, `combo`).
//
// Every test signs in a login of its own: the limit of 60 suggestion requests a minute is per
// login, and the server's clock is fixed, so a shared seeded login would run out for good.
import { expect, type Locator, type Page } from '@playwright/test'
import { Actor, loginIdOf, newStaff, uiSignIn, type StaffRole } from './cr8-support.js'

export type Lang = 'fa' | 'en'
export const LANGS: Lang[] = ['fa', 'en']
export const prefix = (lang: Lang) => (lang === 'fa' ? '' : '/en')

export const WORDS = {
  en: {
    find: 'Find a patient',
    pick: 'Patient (optional)',
    list: 'Matching patients',
    search: 'Search',
    clear: 'Clear search',
    change: 'Change patient',
    archived: 'Include archived records',
    number: 'Patient number',
    born: 'born',
    tel: 'phone ending in',
    unverified: 'Not checked',
    duplicate: 'Possible duplicate',
    archivedMark: 'Archived',
    create: 'Create a new record',
    carryOn: 'Continue without a record',
    failed: 'Suggestions could not be loaded. Press Search.',
    paused: 'Suggestions are paused for a minute. Press Search.',
    choose: 'Choose the patient from the list.',
  },
  fa: {
    find: 'جست‌وجوی بیمار',
    pick: 'بیمار (اختیاری)',
    list: 'بیماران پیداشده',
    search: 'جست‌وجو',
    clear: 'پاک کردن جست‌وجو',
    change: 'تغییر بیمار',
    archived: '',
    number: 'شمارهٔ پرونده',
    born: 'متولد',
    tel: 'چهار رقم آخر تلفن',
    unverified: 'بررسی نشده',
    duplicate: 'شاید تکراری',
    archivedMark: 'بایگانی‌شده',
    create: 'ساختن پروندهٔ تازه',
    carryOn: 'ادامه بدون پرونده',
    failed: 'پیشنهادها نمایش داده نشد. «جست‌وجو» را بزنید.',
    paused: 'پیشنهادها برای یک دقیقه متوقف شد. «جست‌وجو» را بزنید.',
    choose: 'بیمار را از فهرست انتخاب کنید.',
  },
} as const

/** A new staff login of this role, signed in on screen in `lang`, with a client of the same login. */
export async function deskOnScreen(page: Page, role: StaffRole = 'assistant', lang: Lang = 'en') {
  const staff = await newStaff(role)
  await uiSignIn(page, staff.email, staff.password, prefix(lang))
  await expect(page).toHaveURL(new RegExp(`${prefix(lang)}/staff/(admin/)?$`))
  return { ...staff, id: loginIdOf(staff.email) }
}

export type Desk = Awaited<ReturnType<typeof deskOnScreen>>

/** Another client of the same login, for what a test sends without the screen. */
export const actorOfDesk = (desk: Desk): Promise<Actor> => Actor.signedIn(desk.email, desk.password)

/** The look-up of a page: its field, its list and the list's options. `where` is `find` on the
 *  Patients page and `pick` in a longer form. */
export function lookup(page: Page, lang: Lang, where: 'find' | 'pick') {
  const label = WORDS[lang][where]
  const field = page.getByRole('combobox', { name: label, exact: true })
  const list = page.getByRole('listbox', { name: WORDS[lang].list, exact: true })
  return {
    field,
    list,
    options: list.getByRole('option'),
    /** The field as a page without script has it: no role of its own. */
    plain: page.getByRole('textbox', { name: label, exact: true }),
  }
}

/** Types `text` in one go and gives the server's answer to exactly that text, as the browser's
 *  network panel shows it. */
export async function typeAndAnswer(page: Page, field: Locator, text: string) {
  const answered = page.waitForResponse(
    (r) =>
      r.url().includes('/staff/suggest/patients/') &&
      new URLSearchParams(r.request().postData() ?? '').get('q') === text,
  )
  await field.fill(text)
  const answer = await answered
  return { status: answer.status(), body: await answer.text() }
}

/** The option the field names as highlighted, or null. */
export async function highlighted(page: Page, field: Locator): Promise<Locator | null> {
  const id = await field.getAttribute('aria-activedescendant')
  return id === null ? null : page.locator(`[id="${id}"]`)
}

/** Moves down to the option holding `text` and presses Enter. The list must be open. */
export async function choose(page: Page, field: Locator, list: Locator, text: string) {
  await expect(list.getByRole('option').filter({ hasText: text })).toHaveCount(1)
  const count = await list.getByRole('option').count()
  for (let i = 0; i < count; i += 1) {
    await field.press('ArrowDown')
    const now = await highlighted(page, field)
    if (now !== null && (await now.innerText()).includes(text)) {
      await field.press('Enter')
      return
    }
  }
  throw new Error(`no option with "${text}" was reached by ArrowDown`)
}

/** (cr-11-T92, DS-145) Types a patient number in the look-up named `name` and takes its record. */
export async function pickNumber(page: Page, name: string, number: string) {
  await page.getByRole('combobox', { name, exact: true }).fill(number)
  await page.getByRole('option').filter({ hasText: number, visible: true }).click()
  await expect(page.getByRole('combobox', { name, exact: true })).toBeHidden()
}

/** The phone visit's form at one fixed time, so no test meets the choice of month or day. */
export const visitPath = (lang: Lang, date: string, time: string) =>
  `${prefix(lang)}/staff/bookings/new/${date}/${time}/`

const PERSIAN = 'بپتثجچخدذرزسشصضطظعغفقلمنوه'
/** A made-up word in Persian letters. */
export const faWord = () =>
  Array.from({ length: 8 }, () => PERSIAN.charAt(Math.floor(Math.random() * PERSIAN.length))).join(
    '',
  )
