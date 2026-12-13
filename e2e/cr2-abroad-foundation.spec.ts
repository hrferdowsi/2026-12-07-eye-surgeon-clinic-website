// cr-2-3 (the Tehran time-zone note gone from the abroad page) and the Foundation items the
// browser can see: the 00 phone rule (R24) and the check-a-booking flow that shows the footer rule
// for the result page (BA-3, DS-2). Requirements: R3, R4, R24, BA-2, BA-3, MK-2, DS-12.
import { expect, test } from '@playwright/test'
import { LANGS, STREETS, bookVisit, count, ownClient, prefix, s } from './cr2-support.js'

const unique = () => `${String(Date.now()).slice(-3)} ${s(Math.floor(1000 + Math.random() * 8999))}`

for (const lang of LANGS) {
  test(`cr-2-3 MK-2: the abroad page has no explanation of Tehran time against UTC, and still has the request form (${lang})`, async ({
    page,
  }) => {
    await page.goto(`${prefix(lang)}/abroad/`)
    const text = await page.locator('main').innerText()
    const gone =
      lang === 'fa'
        ? [/سه ساعت و نیم/, /گرینویچ/, /جهانی/, /وقت محل زندگی/]
        : [
            /three and a half hours/i,
            /Greenwich/i,
            /UTC\s*\+\s*3:30 all year/i,
            /compare it with the time where you live/i,
            /time where you live/i,
          ]
    for (const re of gone) expect(text, String(re)).not.toMatch(re)
    await expect(page.locator('[data-form-region="abroad"]')).toBeAttached()
  })

  test(`cr-2-4a DS-12 BA-4: the abroad page has no location sentence and no street, and links to the office page (${lang})`, async ({
    page,
  }) => {
    await page.goto(`${prefix(lang)}/abroad/`)
    const main = page.getByRole('main')
    for (const street of STREETS[lang]) expect(count(await main.innerText(), street)).toBe(0)
    await expect(main.locator(`a[href="${prefix(lang)}/office/"]`).first()).toBeAttached()
  })
}

test('cr-2-3 MK-2 R3: hours lines on the English pages still say "Tehran time"', async ({
  page,
}) => {
  for (const url of ['/en/', '/en/office/', '/en/about/', '/en/eyelids/', '/en/abroad/']) {
    await page.goto(url)
    await expect(page.locator('body'), url).toContainText('Tehran time')
  }
})

test('cr-2 R24: a number typed with 00 for the country code is the same number as its +form and as 0912 (booking, then check)', async ({
  page,
}) => {
  // A Sultanate of Oman mobile (00968 9xxx xxxx) booked with 00, then found with +968 and, once
  // more, an Iranian mobile booked as 0912 found with 0098 912: R24 reads a leading 00 as +.
  const omani = `9${String(Date.now()).slice(-3)} ${s(Math.floor(1000 + Math.random() * 8999))}`
  const a = await bookVisit(page, 'en', { time: '17:00', phone: `00968 ${omani}` })
  await page.goto('/en/check/')
  await page.getByLabel('Reference').fill(a.reference)
  await page.getByLabel('The mobile number you booked with').fill(`+968 ${omani}`)
  await page.getByRole('button', { name: 'Show the booking' }).click()
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText(/not found/i)
  await expect(page.locator('main')).toContainText('17:00')

  const iran = unique()
  const b = await bookVisit(page, 'en', { time: '17:15', phone: `0912 ${iran}` })
  await page.goto('/en/check/')
  await page.getByLabel('Reference').fill(b.reference)
  await page.getByLabel('The mobile number you booked with').fill(`0098 912 ${iran}`)
  await page.getByRole('button', { name: 'Show the booking' }).click()
  await expect(page.locator('main')).toContainText('17:15')
})

test('cr-2 R24: a wrong number does not show a booking', async ({ page }) => {
  await ownClient(page)
  const a = await bookVisit(page, 'en', { time: '17:30', phone: `0912 ${unique()}` })
  await page.goto('/en/check/')
  await page.getByLabel('Reference').fill(a.reference)
  await page.getByLabel('The mobile number you booked with').fill('00968 9000 0000')
  await page.getByRole('button', { name: 'Show the booking' }).click()
  await expect(page.locator('main')).not.toContainText('17:30')
})

for (const lang of LANGS) {
  test(`cr-2-4a BA-3 DS-2 R27: a check-a-booking result shows the address once, in the body, and a footer with the link and no address (${lang})`, async ({
    page,
  }) => {
    const phone = `0912 ${unique()}`
    const time = lang === 'fa' ? '17:45' : '18:00'
    const { reference } = await bookVisit(page, lang, { time, phone })
    await page.goto(`${prefix(lang)}/check/`)
    await page.locator('#c-ref').fill(reference)
    await page.locator('#c-tel').fill(phone)
    await page.locator('main form button[type="submit"]').click()
    await expect(page.locator('main')).toContainText(lang === 'fa' ? 'وضعیت' : 'Status')
    await expect(page.locator('main')).toContainText(lang === 'fa' ? 'خیابان شریعتی' : 'Ziba St')
    const body = await page.locator('body').innerText()
    const footer = page.getByRole('contentinfo')
    for (const street of STREETS[lang]) {
      expect(count(body, street), `${s(street)} on the check result`).toBe(1)
      await expect(footer).not.toContainText(street)
    }
    await expect(
      footer.getByRole('link', {
        name: lang === 'fa' ? 'نشانی، نقشه و مسیر' : 'Address, map and directions',
      }),
    ).toHaveAttribute('href', `${prefix(lang)}/office/`)
  })
}
