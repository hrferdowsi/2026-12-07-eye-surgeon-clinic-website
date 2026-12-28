// What a patient does on the real pages, step by step (W10).
import type { Lang } from '@clinic/shared'
import { paths } from '@clinic/shared'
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

export const bookingUrl = (base: string, lang: Lang) => `${base}${paths.booking(lang)}`
