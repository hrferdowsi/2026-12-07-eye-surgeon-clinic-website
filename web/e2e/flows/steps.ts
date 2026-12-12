// What a patient does on the real pages, step by step (W10).
import type { Lang } from '@clinic/shared'
import { fromSlotValue, paths } from '@clinic/shared'
import { NAMES } from '@clinic/shared/fixtures'
import type { Page } from '@playwright/test'

// Numbers the seed scenarios do not use (they hold PHONES.mobile2, mobile3 and foreign2), so the
// per-number limit (R26) never meets a seeded booking.
export const PEOPLE = {
  fa: { name: NAMES.fa, tel: '0912 000 0011' },
  en: { name: NAMES.en, tel: '0912 000 0021' },
  other: { name: NAMES.fa2, tel: '0912 000 0022' },
} as const

/** Chooses the `n`th free time shown and returns its value ("YYYY-MM-DDTHH:mm"). */
export async function chooseTime(page: Page, n = 0): Promise<string> {
  const slot = page.locator('[data-form-region="booking"] label.slot:visible').nth(n)
  await slot.click()
  const value = (await slot.locator('input').getAttribute('value')) ?? ''
  const next = page.locator('[data-continue]')
  if (await next.isVisible()) await next.click()
  return value
}

export async function fillBooking(page: Page, who: { name: string; tel: string }): Promise<void> {
  const details = page.locator('#details')
  await page.locator('#b-name').fill(who.name)
  await page.locator('#b-tel').fill(who.tel)
  await details.locator('input[name="child"][value="no"]').check()
  await details.locator('input[name="reason"]').first().check()
  await page.locator('#b-consent').check()
}

export const sendBooking = (page: Page) =>
  page.locator('[data-form-region="booking"] button[type="submit"]').click()

export async function fillRequest(page: Page, who: { name: string; tel: string }): Promise<void> {
  const region = page.locator('[data-form-region="request"]')
  await page.locator('#r-name').fill(who.name)
  await page.locator('#r-tel').fill(who.tel)
  await region.locator('input[name="reason"]').first().check()
  await page.locator('#r-consent').check()
}

export const sendRequest = (page: Page) =>
  page.locator('[data-form-region="request"] button[type="submit"]').click()

export async function fillAbroad(page: Page, name: string, tel: string): Promise<void> {
  const region = page.locator('[data-form-region="abroad"]')
  await page.locator('#a-name').fill(name)
  await page.locator('#a-country').selectOption('OM')
  await region.locator('input[name="reason"]').first().check()
  await page.locator('#a-tel').fill(tel)
  await page.locator('#a-consent').check()
}

export const sendAbroad = (page: Page) =>
  page.locator('[data-form-region="abroad"] button[type="submit"]').click()

export const bookingUrl = (base: string, lang: Lang) => `${base}${paths.booking(lang)}`
export const instantOfSlot = (value: string): string => fromSlotValue(value) ?? ''

/** The reference on a ticket or a request confirmation, digits only (Latin). */
export async function referenceOn(page: Page): Promise<string> {
  const shown = (await page.locator('.ref').first().innerText()).replace(/\s/g, '')
  return shown.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
}

/** DS-2, DS-22 (cr-2-4a): on a page showing a ticket the address is given once, in the ticket
 *  between the date and the phone, and the footer has the office link and no address. */
export async function addressOnceInTicket(page: Page, lang: Lang): Promise<string[]> {
  return page.evaluate(
    ({ link }) => {
      const problems: string[] = []
      const address = document.querySelector('.ticket dd')?.textContent ?? ''
      if (address === '') return ['no address in the ticket']
      const seen = document.body.innerText.split(address).length - 1
      if (seen !== 1) problems.push(`the address is shown ${String(seen)} times`)
      const foot = document.querySelector('footer.foot')
      if (foot?.textContent.includes(address) !== false)
        problems.push('the footer gives the address')
      if (foot?.querySelector(`a[href="${link}"]`) == null)
        problems.push('no office link in the footer')
      const when = document.querySelector('.ticket__when')
      const dl = document.querySelector('.ticket dl')
      const first = dl?.querySelector('div')
      if (when === null || dl === null || when.nextElementSibling !== dl)
        problems.push('the address does not follow the date')
      if (first?.querySelector('a[href^="tel:"]') != null) problems.push('the phone comes first')
      return problems
    },
    { link: paths.office(lang) },
  )
}
