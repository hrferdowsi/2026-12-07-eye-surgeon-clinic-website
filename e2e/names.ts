// (cr-11-T16) A name is typed in two fields: the first word, then the rest; one word fills both.
import type { Locator, Page } from '@playwright/test'

export async function fillName(form: Page | Locator, name: string): Promise<void> {
  const [first = name, ...rest] = name.split(' ')
  await form.locator('input[name="first"]').fill(first)
  await form.locator('input[name="last"]').fill(rest.join(' ') || name)
}
