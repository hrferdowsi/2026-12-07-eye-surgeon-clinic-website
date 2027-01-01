// cr-9-7: what needs both halves of the change. The merge compare sent with empty boxes (422, the
// form kept), "Add a person" with no relationship (DS-88, state P13) and the conversation's
// earlier messages (DS-92, architecture D43). Every test makes the records it reads.
import { expect, test, type Page } from '@playwright/test'
import { must } from './cr2-support.js'
import {
  BASE,
  SEEDED,
  SEED_PASSWORD,
  VIEWS,
  assistant,
  clientAddress,
  doctor,
  loginIdOf,
  newPatient,
  patientWithLogin,
  q,
  sideways,
  sql,
  uiSignIn,
  word,
} from './cr8-support.js'

test.use({ baseURL: BASE, locale: 'en' })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

const DESKTOP = must(VIEWS[1], 'the desktop view')

async function signIn(page: Page, user: string, password: string, prefix: string) {
  await uiSignIn(page, user, password, prefix)
  await expect(page).toHaveURL(/\/(staff|portal)\//)
}

// ---- merge compare ----

const MERGE = {
  en: {
    prefix: '/en',
    title: 'Merge two records',
    keep: 'First record',
    other: 'Second record',
    compare: 'Compare the two records',
    errors: [
      'First record: Choose the patient from the list.',
      'Second record: Choose the patient from the list.',
    ],
  },
  fa: {
    prefix: '',
    title: 'یکی کردن دو پرونده',
    keep: 'پروندهٔ اول',
    other: 'پروندهٔ دوم',
    compare: 'مقایسهٔ دو پرونده',
    errors: [
      'پروندهٔ اول: بیمار را از فهرست انتخاب کنید.',
      'پروندهٔ دوم: بیمار را از فهرست انتخاب کنید.',
    ],
  },
} as const

for (const view of VIEWS)
  for (const lang of ['en', 'fa'] as const)
    test(`R63, BA-55, WCAG 3.3.1: "${MERGE.en.compare}" with empty boxes keeps the form and says what to write, ${lang}, ${view.name}`, async ({
      page,
    }) => {
      const w = MERGE[lang]
      await page.setViewportSize(view.viewport)
      await signIn(page, SEEDED.admin, SEED_PASSWORD, w.prefix)
      await page.goto(`${w.prefix}/staff/admin/merge/`)
      const send = async () => {
        const answered = page.waitForResponse(
          // the look-up in the field posts too
          (r) => r.request().method() === 'POST' && r.url().includes('/staff/admin/merge/'),
        )
        await page.getByRole('button', { name: w.compare }).click()
        expect((await answered).status()).toBe(422)
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(w.title)
      }
      await send()
      for (const message of w.errors) await expect(page.getByRole('main')).toContainText(message)
      const field = (name: string) => page.getByRole('combobox', { name, exact: true })
      await expect(field(w.keep)).toBeVisible()
      await expect(field(w.other)).toBeVisible()
      // one box filled: it keeps what was typed, the other still says what is missing
      await field(w.keep).fill('2999999')
      await send()
      await expect(field(w.keep)).toHaveValue('2999999')
      await expect(page.getByRole('main')).toContainText(w.errors[1])
      expect(await sideways(page)).toBe(0)
    })

// ---- DS-88: no relationship chosen ----

const ADD = {
  en: {
    prefix: '/en',
    first: 'First name',
    last: 'Last name',
    day: 'Day',
    month: 'Month',
    year: 'Year',
    add: 'Add',
    child: 'Child',
    message: 'Choose how this person is related to you.',
  },
  fa: {
    prefix: '',
    first: 'نام',
    last: 'نام خانوادگی',
    day: 'روز',
    month: 'ماه',
    year: 'سال',
    add: 'افزودن',
    child: 'فرزند',
    message: 'نسبت این فرد با خودتان را انتخاب کنید.',
  },
} as const

const peopleCalled = (last: string) =>
  Number(sql(`SELECT count(*) AS n FROM patient WHERE last_name = ${q(last)}`)[0]?.n)

async function addWithoutRelationship(page: Page, lang: 'en' | 'fa') {
  const w = ADD[lang]
  const desk = await assistant()
  const p = await patientWithLogin(desk)
  await Promise.all([desk.close(), p.actor.close()])
  await signIn(page, p.number, p.password, w.prefix)
  await page.goto(`${w.prefix}/portal/people/new/`)
  await expect(page.getByRole('radio', { checked: true })).toHaveCount(0)
  const last = word()
  const first = page.getByRole('textbox', { name: w.first, exact: true })
  const family = page.getByRole('textbox', { name: w.last, exact: true })
  await first.fill('Sample')
  await family.fill(last)
  await page.getByRole('textbox', { name: w.day }).fill('10')
  await page.getByRole('combobox', { name: w.month }).selectOption('2')
  const year = lang === 'en' ? '2016' : '1395'
  await page.getByRole('textbox', { name: w.year }).fill(year)
  await page.getByRole('button', { name: w.add, exact: true }).click()

  await expect(page.getByRole('main')).toContainText(w.message)
  await expect(first).toHaveValue('Sample')
  await expect(family).toHaveValue(last)
  await expect(page.getByRole('textbox', { name: w.year })).toHaveValue(year)
  await expect(page.getByRole('radio', { checked: true })).toHaveCount(0)
  await expect(
    page.getByRole('group', { name: /.+/ }).filter({ has: page.getByRole('radio') }),
  ).toHaveAccessibleDescription(w.message)
  expect(peopleCalled(last), 'nothing added').toBe(0)
  expect(await sideways(page)).toBe(0)
  return { w, last }
}

for (const view of VIEWS)
  for (const lang of ['en', 'fa'] as const)
    test(`DS-88, BA-57: a person sent with no relationship gives the P13 error, nothing is added; with one chosen they are, ${lang}, ${view.name}`, async ({
      page,
    }) => {
      await page.setViewportSize(view.viewport)
      const { w, last } = await addWithoutRelationship(page, lang)
      await expect(page.getByRole('radio').first()).toBeFocused()
      await page.getByRole('radio', { name: w.child, exact: true }).check()
      await page.getByRole('button', { name: w.add, exact: true }).click()
      await expect(page.getByRole('main')).not.toContainText(w.message)
      await expect(page.getByRole('main')).toContainText(last)
      expect(peopleCalled(last)).toBe(1)
    })

test.describe('script off', () => {
  test.use({ javaScriptEnabled: false })
  test('DS-88, DS-55: without script the same error, the typed values kept, nothing added', async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP.viewport)
    await addWithoutRelationship(page, 'en')
  })
})

// ---- DS-92: earlier messages ----

const TALK = {
  en: {
    prefix: '/en',
    earlier: 'Earlier messages',
    heading: 'Conversation with the patient: earlier messages',
    back: 'Back to the latest messages',
  },
  fa: {
    prefix: '',
    earlier: 'پیام‌های قدیمی‌تر',
    heading: 'گفت‌وگو با بیمار: پیام‌های قدیمی‌تر',
    back: 'بازگشت به تازه‌ترین پیام‌ها',
  },
} as const

/** A record with `n` lines of conversation, marked `<tag>-001` (oldest) upwards. */
async function recordWithLines(n: number) {
  const desk = await assistant()
  const p = await newPatient(desk)
  await desk.close()
  const doc = await doctor()
  await doc.close()
  const author = loginIdOf(SEEDED.doctor)
  const tag = word()
  const addLines = (from: number, to: number) => {
    const rows = Array.from({ length: to - from + 1 }, (_, i) => {
      const k = from + i
      const at = Date.parse('2026-11-01T10:00:00+03:30') / 1000 + k * 3600
      return `(${String(p.id)}, ${String(author)}, ${q(`${tag}-${String(k).padStart(3, '0')}`)}, ${String(at)})`
    })
    sql(
      `INSERT INTO patient_message (patient_id, author, text, created_at) VALUES ${rows.join(', ')}`,
    )
  }
  addLines(1, n)
  return { id: p.id, tag, addLines }
}

const linesShown = async (page: Page, tag: string) =>
  [...(await page.getByRole('main').innerText()).matchAll(new RegExp(`${tag}-(\\d{3})`, 'g'))].map(
    (m) => Number(m[1]),
  )
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i)

async function walkEarlier(page: Page, lang: 'en' | 'fa') {
  const w = TALK[lang]
  const r = await recordWithLines(50)
  await signIn(page, SEEDED.doctor, SEED_PASSWORD, w.prefix)
  const path = `${w.prefix}/staff/patients/${String(r.id)}/talk/`
  await page.goto(path)
  const earlier = page.getByRole('link', { name: w.earlier })
  expect(await linesShown(page, r.tag), '50 lines: all on one page').toEqual(range(1, 50))
  await expect(earlier).toHaveCount(0)

  r.addLines(51, 55)
  await page.goto(path)
  expect(await linesShown(page, r.tag), 'the 50 newest').toEqual(range(6, 55))
  await expect(page.getByRole('textbox')).not.toHaveCount(0)
  expect(must(await earlier.boundingBox(), 'the link').height).toBeGreaterThanOrEqual(24)
  expect(await sideways(page)).toBe(0)

  await earlier.click()
  const heading = page.getByRole('heading', { name: w.heading })
  await expect(heading).toBeFocused()
  expect(await linesShown(page, r.tag), 'the older lines').toEqual(range(1, 5))
  await expect(page.getByRole('textbox')).toHaveCount(0)
  await expect(earlier).toHaveCount(0)
  const back = page.getByRole('link', { name: w.back })
  await expect(back).toHaveCount(2)
  expect(await sideways(page)).toBe(0)

  await back.last().click()
  await expect(earlier).toBeVisible()
  await expect(page.locator('h2:focus')).toHaveCount(1)
  expect(await linesShown(page, r.tag)).toEqual(range(6, 55))
  await expect(page.getByRole('textbox')).not.toHaveCount(0)
}

for (const view of VIEWS)
  for (const lang of ['en', 'fa'] as const)
    test(`DS-92: more than 50 lines show "Earlier messages"; the earlier page has no writing box and leads back, ${lang}, ${view.name}`, async ({
      page,
    }) => {
      await page.setViewportSize(view.viewport)
      await walkEarlier(page, lang)
    })

test.describe('script off, talk', () => {
  test.use({ javaScriptEnabled: false })
  test('DS-92, DS-55: earlier messages and the way back work without script', async ({ page }) => {
    await page.setViewportSize(DESKTOP.viewport)
    await walkEarlier(page, 'en')
  })
})
