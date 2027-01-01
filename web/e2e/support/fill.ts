// (cr-11 cycle 2) How a test fills the parts every patient form shares.
import type { Page } from '@playwright/test'

/** `prefix`: the form's id prefix ("b", "r", "a", "u"). */
export async function fillName(
  page: Page,
  prefix: string,
  who: { first: string; last: string },
): Promise<void> {
  await page.locator(`#${prefix}-first`).fill(who.first)
  await page.locator(`#${prefix}-last`).fill(who.last)
}

/** (cr-11 cycle 2) The patient forms, filled and sent as a patient does: the preview's walks and
 *  the gallery's. */
export interface Who {
  first: string
  last: string
  tel: string
}
const part = (page: Page, region: string) => page.locator(`[data-form-region="${region}"]`)

export async function fillBooking(page: Page, who: Who): Promise<void> {
  const details = part(page, 'booking')
  await fillName(page, 'b', who)
  await page.locator('#b-tel').fill(who.tel)
  await details.locator('input[name="child"][value="no"]').check()
  await details.locator('input[name="reason"]').first().check()
  await page.locator('#b-consent').check()
}

export async function fillRequest(page: Page, who: Who): Promise<void> {
  await fillName(page, 'r', who)
  await page.locator('#r-tel').fill(who.tel)
  await part(page, 'request').locator('input[name="reason"]').first().check()
  await page.locator('#r-consent').check()
}

export async function fillAbroad(page: Page, who: Who): Promise<void> {
  await fillName(page, 'a', who)
  await page.locator('#a-country').selectOption('OM')
  await part(page, 'abroad').locator('input[name="reason"]').first().check()
  await page.locator('#a-tel').fill(who.tel)
  await page.locator('#a-consent').check()
}

/** (cr-11-T17) The phone in its three parts, as someone who fills every one of them. */
export async function fillPhone(
  page: Page,
  prefix: string,
  phone: { country: string; cc: string; tel: string },
): Promise<void> {
  await page.locator(`#${prefix}-tel_country`).selectOption(phone.country)
  await page.locator(`#${prefix}-tel_cc`).fill(phone.cc)
  await page.locator(`#${prefix}-tel`).fill(phone.tel)
}

/** Presses the send button of one form's region. */
export const send = (page: Page, region: 'booking' | 'request' | 'abroad'): Promise<void> =>
  part(page, region).locator('button[type="submit"][data-sending]').click()
