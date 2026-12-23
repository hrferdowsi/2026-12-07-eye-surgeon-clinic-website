// (cr-8-T15a) The new record and the similar patient in a browser, from the gallery: the record
// is not sent while the agreement is unticked, and is sent once it is ticked (criterion 3); the
// similar page puts focus on its heading and "create anyway" is reached by keyboard after the
// list (DS-62). The page checks and 200% text run on these states in cr-8-staff-frame.spec.ts.
import { expect, test } from '@playwright/test'
import { baseUrl } from './support/env.js'

const gallery = (lang: 'fa' | 'en', id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`

test('cr-8-T15a criterion 3: without the agreement ticked the record is not sent; ticked, it is', async ({
  page,
}) => {
  const sent: string[] = []
  await page.route('**/staff/patients/new/', async (route) => {
    sent.push(route.request().postData() ?? '')
    await route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>made</title>' })
  })
  await page.goto(gallery('en', 'record-new'))
  await page.getByLabel('First name').fill('Sample')
  await page.getByLabel('Last name').fill('Adult')
  await page.getByLabel('Mobile number').fill('0912 000 0011')
  const tick = page.getByRole('checkbox', {
    name: 'The patient agrees to the office keeping these details in their record.',
  })
  await expect(tick).not.toBeChecked()
  await page.getByRole('button', { name: 'Create the record' }).click()
  expect(await tick.evaluate((el) => (el as HTMLInputElement).validity.valueMissing)).toBe(true)
  expect(sent).toEqual([])
  await tick.focus()
  await page.keyboard.press('Space')
  await expect(tick).toBeChecked()
  await Promise.all([
    page.waitForURL('**/staff/patients/new/'),
    page.getByRole('button', { name: 'Create the record' }).click(),
  ])
  expect(sent.length).toBe(1)
  expect(sent[0]).toContain('consent=on')
  expect(sent[0]).toContain('login=new')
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
