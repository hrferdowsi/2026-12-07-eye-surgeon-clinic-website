// cr-8, design flow F12, finding a patient from every staff page (cr-8-T14b): BA-54 (R62), DS-61,
// and the SIT round 2 bug cr-8-sit2-functional-1 (BA-53). Every test makes the records it looks
// for, with random names, and reads the screen.
import { expect, test, type Page } from '@playwright/test'
import {
  BASE,
  SEEDED,
  SEED_PASSWORD,
  VIEWS,
  assistant,
  clientAddress,
  faDigits,
  mobile,
  nationalCode,
  newPatient,
  q,
  sideways,
  sql,
  uiSignIn,
  handBackSearches,
} from './cr8-support.js'

test.use({ baseURL: BASE, locale: 'fa' })
test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
})

const LABEL = 'Search by name, phone or patient number'
const faWord = () => {
  const letters = 'بپتثجچخدذرزسشصضطظعغفقلمنوه'
  return Array.from({ length: 8 }, () =>
    letters.charAt(Math.floor(Math.random() * letters.length)),
  ).join('')
}

async function open(page: Page, user = SEEDED.assistant) {
  await uiSignIn(page, user, SEED_PASSWORD, '/en')
  await expect(page).toHaveURL(/\/en\/staff\/$/)
}

/** Searches from the field under the sections; with `archived`, then ticks the results page's box
 *  and searches again. */
async function search(page: Page, term: string, archived = false) {
  handBackSearches()
  await page.goto('/en/staff/day/')
  await page.getByRole('searchbox', { name: LABEL }).fill(term)
  await page.getByRole('search').getByRole('button', { name: 'Find' }).click()
  await expect(page).toHaveURL(/\/en\/staff\/find\/$/)
  if (!archived) return
  handBackSearches()
  await page.getByLabel('Include archived records').check()
  await page.getByRole('main').getByRole('button', { name: 'Find', exact: true }).click()
}

const found = (page: Page, text: string) =>
  page.getByRole('main').getByRole('listitem').filter({ hasText: text })

for (const view of VIEWS) {
  test(`BA-54, DS-61: found by phone in Persian digits and +98, number, national code and name, with name, number, birth year, phone and mark; the term is never in the address, ${view.name}`, async ({
    page,
  }) => {
    await page.setViewportSize(view.viewport)
    const desk = await assistant()
    const [head, tail] = [faWord(), faWord()]
    const last = `${head}‌${tail}`
    const nid = nationalCode()
    const tel = mobile()
    const p = await newPatient(desk, {
      first: 'علی',
      last,
      tel,
      nid,
      birth_day: '10',
      birth_month: '5',
      birth_year: '1350',
    })
    await desk.close()
    await open(page)
    const addresses: string[] = []
    page.on('request', (r) => addresses.push(decodeURIComponent(r.url())))
    const terms = [
      faDigits(tel),
      `+98${tel.slice(1)}`,
      p.number,
      nid,
      `علی ${last}`,
      `علی ${head}${tail}`,
      `عل\u064a ${last}`,
    ]
    for (const term of terms) {
      await search(page, term)
      await expect(found(page, head), term).toHaveCount(1)
      expect(new URL(page.url()).search, term).toBe('')
    }
    const row = found(page, head)
    await expect(row).toContainText(p.number)
    await expect(row).toContainText(/Born 19\d\d/)
    await expect(row).toContainText('Details checked')
    await expect(row.getByRole('link', { name: new RegExp(head) })).toBeVisible()
    // (cr-11-T78, Q17) A plain search sends no whole number and no link to one. The last four
    // digits, which the page shows from cr-11-T48 on, are not read here yet.
    await expect(page.getByRole('main').locator('a[href^="tel:"]')).toHaveCount(0)
    expect(await page.getByRole('main').innerText()).not.toContain(tel.slice(1))
    for (const value of [head, tel.slice(1), nid]) {
      expect(
        addresses.filter((a) => a.includes(value)),
        value,
      ).toEqual([])
    }
    expect(await sideways(page)).toBe(0)
  })
}

test('BA-54, DS-61: the search under the sections of the day list finds the patient without the term in the address', async ({
  page,
}) => {
  const desk = await assistant()
  const p = await newPatient(desk)
  await desk.close()
  await open(page)
  handBackSearches()
  await page.getByRole('searchbox', { name: LABEL }).fill(p.last)
  await page.getByRole('search').getByRole('button', { name: 'Find' }).click()
  await expect(found(page, p.last)).toBeVisible()
  expect(page.url()).not.toContain(p.last)
})

test('BA-54, DS-61: an archived record appears only with "Include archived records", marked archived', async ({
  page,
}) => {
  const desk = await assistant()
  const p = await newPatient(desk)
  await desk.close()
  // No page of this build archives (cr-8-T34).
  sql(`UPDATE patient SET archived_at = 1 WHERE id = ${String(p.id)}`)
  await open(page)
  await search(page, p.last)
  await expect(page.getByRole('main')).toContainText('No patient matches.')
  await expect(found(page, p.last)).toHaveCount(0)
  await search(page, p.last, true)
  await expect(found(page, p.last)).toContainText('Archived')
})

test('BA-54: a doctor searches too, with no "Create a new record"', async ({ page }) => {
  const desk = await assistant()
  const p = await newPatient(desk)
  await desk.close()
  await open(page, SEEDED.doctor)
  await search(page, p.number)
  await expect(found(page, p.last)).toBeVisible()
  await expect(page.getByRole('link', { name: 'Create a new record' })).toHaveCount(0)
})

test.describe('with scripts off', () => {
  test.use({ javaScriptEnabled: false })
  test('DS-61: the search still finds, and the term stays out of the address', async ({ page }) => {
    const desk = await assistant()
    const p = await newPatient(desk)
    await desk.close()
    await open(page)
    await search(page, p.last)
    await expect(found(page, p.last)).toBeVisible()
    expect(page.url()).not.toContain(p.last)
  })
})

test('BA-53, BA-54, cr-8-sit2-functional-1: a surname stored with ی is found typed with ئ, and creating it lists the record before saving', async ({
  page,
}) => {
  const desk = await assistant()
  const stem = faWord()
  const p = await newPatient(desk, { first: 'علی', last: `${stem}ایی` })
  await desk.close()
  await open(page)
  await search(page, `عل\u064a ${stem}ائی`)
  await expect(found(page, stem)).toHaveCount(1)

  await page.goto('/en/staff/patients/new/')
  await page.getByLabel('First name').fill('عل\u064a')
  await page.getByLabel('Last name').fill(`${stem}ائی`)
  await page.getByLabel('Mobile number', { exact: true }).fill(mobile())
  await page.getByLabel(/The patient agrees/).check()
  await page.getByRole('button', { name: 'Create the record' }).click()
  await expect(
    page.getByRole('heading', { level: 1, name: /similar details already exists/ }),
  ).toBeFocused()
  await expect(found(page, stem)).toContainText(p.number)
  expect(sql(`SELECT count(*) AS n FROM patient WHERE last_name = ${q(`${stem}ائی`)}`)[0]?.n).toBe(
    0,
  )
})
