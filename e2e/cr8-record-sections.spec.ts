// cr-8-T41 part 2: the record's writing sections on screen (cr-8-T35, #113; R73 to R78; DS-73,
// DS-74; BA-66 to BA-70). Every test makes its own record; the seeded logins only sign in.
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import {
  BASE,
  SEEDED,
  SEED_PASSWORD,
  VIEWS,
  assistant,
  clientAddress,
  newPatient,
  sideways,
  uiSignIn,
  word,
  settled,
} from './cr8-support.js'

test.use({ baseURL: BASE, locale: 'fa' })

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

async function record(page: Page, user: string) {
  const desk = await assistant()
  const p = await newPatient(desk)
  await desk.close()
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': clientAddress() })
  await uiSignIn(page, user, SEED_PASSWORD, '/en')
  await expect(page).toHaveURL(/\/en\/staff\//)
  return { p, section: (name: string) => page.goto(`/en/staff/patients/${String(p.id)}/${name}/`) }
}

async function sound(page: Page, where: string) {
  await settled(page)
  const found = await new AxeBuilder({ page }).withTags(WCAG).analyze()
  expect(
    found.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join()}`),
    where,
  ).toEqual([])
  expect(await sideways(page), where).toBe(0)
}

const entry = (page: Page, text: string) =>
  page.getByRole('main').getByRole('listitem').filter({ hasText: text })

for (const view of VIEWS) {
  test(`BA-66, BA-68, BA-71: a doctor writes a care note, corrects it, reads the earlier text, shows it to the patient and withdraws it, ${view.name}`, async ({
    page,
  }) => {
    await page.setViewportSize(view.viewport)
    const { section } = await record(page, SEEDED.doctor)
    await section('care')
    await expect(page.getByRole('main')).toContainText('No notes have been written')
    await page.getByRole('button', { name: 'Save note' }).click()
    await expect(page.getByRole('alert')).toContainText('Write the text.')

    const first = `First ${word()}`
    await page.getByLabel('Heading').selectOption('allergies')
    await page.getByLabel('Care team note').fill(first)
    await page.getByRole('button', { name: 'Save note' }).click()
    await expect(entry(page, first)).toBeVisible()
    await expect(page.getByRole('main')).toContainText(/allerg/i)
    await sound(page, 'care')

    const second = `Second ${word()}`
    const note = entry(page, first)
    await note.locator('summary', { hasText: 'Edit' }).click()
    await note.getByRole('textbox').fill(second)
    await note.getByRole('button', { name: 'Save the change' }).click()
    await expect(entry(page, second)).toContainText('Edited')
    await entry(page, second).getByRole('link', { name: 'Earlier versions' }).click()
    await expect(page.getByRole('main')).toContainText(first)
    await sound(page, 'versions')

    await section('care')
    await entry(page, second).getByRole('button', { name: 'Show to the patient' }).click()
    await expect(entry(page, second)).toContainText('Seen by the patient')
    await entry(page, second).getByRole('button', { name: 'Withdraw' }).click()
    await expect(entry(page, second)).toContainText('Withdrawn')
    await expect(entry(page, second).getByRole('button')).toHaveCount(0)
  })

  test(`BA-67: a private note says who sees it and offers no sharing, ${view.name}`, async ({
    page,
  }) => {
    await page.setViewportSize(view.viewport)
    const { section } = await record(page, SEEDED.doctor)
    await section('private')
    await expect(page.getByRole('main')).toContainText('only you, and the site admin')
    const text = `Private ${word()}`
    await page.getByRole('textbox', { name: 'Private note' }).fill(text)
    await page.getByRole('button', { name: 'Save private note' }).click()
    await expect(entry(page, text)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Show to the patient' })).toHaveCount(0)
    await sound(page, 'private')
  })

  test(`BA-69, BA-70: an assistant writes to a colleague and asks the patient a question, each with who sees it, ${view.name}`, async ({
    page,
  }) => {
    await page.setViewportSize(view.viewport)
    const { section } = await record(page, SEEDED.assistant)
    await section('messages')
    await expect(page.getByRole('main')).toContainText('The patient does not.')
    const colleague = `Colleague ${word()}`
    await page.getByLabel('To', { exact: true }).selectOption('all')
    await page.getByLabel('Message to a colleague').fill(colleague)
    await page.getByRole('button', { name: 'Send message' }).click()
    await section('messages')
    await expect(entry(page, colleague)).toContainText('All office staff')
    await sound(page, 'messages')

    await section('talk')
    const question = `Question ${word()}`
    await page.getByLabel('Message for the patient').fill(question)
    await page.getByLabel('This is a question: the patient needs to answer').check()
    await page.getByRole('button', { name: 'Send to the patient' }).click()
    await expect(entry(page, question)).toContainText('Question: waiting for an answer')
    await expect(page.getByRole('main')).not.toContainText(colleague)
    await sound(page, 'talk')
  })
}
