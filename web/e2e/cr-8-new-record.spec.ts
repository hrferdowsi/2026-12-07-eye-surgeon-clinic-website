// (cr-8-T15a) The new record and the similar patient in a browser, from the gallery: what
// the form sends (cr-11-T48: no agreement, the phone in its parts); the
// similar page puts focus on its heading and "create anyway" is reached by keyboard after the
// list (DS-62). The page checks and 200% text run on these states in cr-8-staff-frame.spec.ts.
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'

const gallery = (lang: 'fa' | 'en', id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`

test('cr-8-T15a, bug cr-8-sit3-mobile-3, cr-11-T48: the form leaves checking to the server; it sends the names and the phone in its parts and no agreement', async ({
  page,
}) => {
  const sent: URLSearchParams[] = []
  await page.route('**/staff/patients/new/', async (route) => {
    sent.push(new URLSearchParams(route.request().postData() ?? ''))
    await route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>made</title>' })
  })
  await page.goto(gallery('en', 'record-new'))
  // No browser bubble in the phone's language: the page's own summary and messages (novalidate).
  expect(
    await page.locator('form.new-record').evaluate((f) => (f as HTMLFormElement).noValidate),
  ).toBe(true)
  await page.getByLabel('First name', { exact: true }).fill('Sample')
  await page.getByLabel('Last name', { exact: true }).fill('Adult')
  await page
    .getByRole('group', { name: 'Mobile number' })
    .getByLabel('Number', { exact: true })
    .fill('0912 000 0011')
  await expect(page.getByRole('checkbox')).toHaveCount(0)
  await Promise.all([
    page.waitForURL('**/staff/patients/new/'),
    page.getByRole('button', { name: 'Create the record' }).click(),
  ])
  expect(sent).toHaveLength(1)
  expect(Object.fromEntries(sent[0] ?? [])).toMatchObject({
    first: 'Sample',
    last: 'Adult',
    tel_country: 'IR',
    tel_cc: '98',
    tel: '0912 000 0011',
    login: 'new',
  })
  expect(sent[0]?.has('consent')).toBe(false)
  // The server's refusal, in the page's words, takes focus.
  await page.goto(gallery('en', 'record-new-errors'))
  await expect(page.locator('.errsum')).toBeFocused()
})

test('cr-8-T15a, DS-62: the similar page puts focus on its heading; "create anyway" follows the list by keyboard', async ({
  page,
}) => {
  for (const [lang, heading, anyway] of [
    ['fa', 'بیماری با مشخصات مشابه هست', 'فرد دیگری است: ساختن پروندهٔ تازه'],
    [
      'en',
      'A patient with similar details already exists',
      'It is someone else: create a new record',
    ],
  ] as const) {
    await page.goto(gallery(lang, 'record-similar'))
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeFocused()
    const opens = page.locator('.row__act a')
    await expect(opens).toHaveCount(2)
    await opens.last().focus()
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: anyway })).toBeFocused()
  }
})

for (const id of ['record-similar', 'portal-otp-desk', 'record-new-errors'])
  test(`cr-8-T15a criterion 1 (${id}): at 200% text on 360 px with a wide fallback font, the details keep the width and nothing leaves its box`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    for (const lang of ['fa', 'en'] as const) {
      await page.goto(gallery(lang, id))
      const problems = await page.evaluate(async () => {
        document.documentElement.style.fontSize = '200%'
        const wide = document.createElement('style')
        wide.textContent = '*{font-family:Verdana,"DejaVu Sans",Tahoma,sans-serif!important}'
        document.head.append(wide)
        await document.fonts.ready
        const out: string[] = []
        if (document.documentElement.scrollWidth > innerWidth + 1) out.push('sideways scroll')
        const main = document.querySelector('main')?.getBoundingClientRect().width ?? 0
        for (const m of document.querySelectorAll<HTMLElement>('.row__main'))
          if (m.getBoundingClientRect().width < main * 0.6) out.push('a row squeezed')
        for (const el of document.querySelectorAll<HTMLElement>('.otp > *, input, .tag'))
          if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0)
            out.push(`cut: ${el.className || el.tagName}`)
        return out
      })
      expect(problems, lang).toEqual([])
    }
  })
