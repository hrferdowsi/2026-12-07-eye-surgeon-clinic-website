// (cr-11-T52) The page helpers of the portal's header and of the visits list, in one file.
//
// The header (cr-11-T37, DS-120): "Change password", the other language and "Sign out" are rows of
// the profile menu at the end of the bar, a native details, so it also opens without script. Its
// rows are not in the accessibility tree while it is closed: open it before looking for one, or for
// its absence.
//
// The visits list (cr-11-T39, T72; R100, DS-115): a booking is in the page twice inside one list
// item, a line from 64rem and below it a row that opens; the style sheet shows one of them. A
// locator over the list item reads both, so a test could pass or fail on the hidden one. visitRow()
// therefore answers with the drawing that is shown. The free times that follow one another are one
// fold, and all but a visit's next step is in the row's menu. These are the only lines of the suite
// that know the list's classes.
import { expect, type Locator, type Page } from '@playwright/test'

export const profileMenu = (page: Page) =>
  page
    .getByRole('banner')
    .locator('summary')
    .filter({ hasText: /Account menu:|منوی حساب:/ })

export async function openMenu(page: Page) {
  await profileMenu(page).click()
}

export async function signOutFromMenu(page: Page, name: 'Sign out' | 'خروج') {
  await openMenu(page)
  await page.getByRole('banner').getByRole('button', { name, exact: true }).click()
}

async function press(summary: Locator) {
  if (!(await summary.evaluate((s) => (s.parentElement as HTMLDetailsElement).open)))
    await summary.click()
}

/** The shown drawing of each booking, and each free or closed time. */
export const visitRows = (page: Page) =>
  page.locator('li.visit > .v, li.v--free').filter({ visible: true })

export const visitRow = (page: Page, text: string | RegExp) =>
  visitRows(page).filter({ hasText: text })

/** Opens every fold of free times, so that each time and its controls can be reached. */
export async function openTimes(page: Page) {
  for (const fold of await page.locator('summary.vfold').all()) await press(fold)
}

/** Opens a visit's row where the page draws the narrow one. */
export async function openVisit(row: Locator) {
  await expect(row).toBeVisible()
  const summary = row.locator('summary.v__sum')
  if (await summary.isVisible()) await press(summary)
}

/** Opens a visit's menu, at any width, and gives the row back: `(await openVisitMenu(r)).getBy…`. */
export async function openVisitMenu(row: Locator) {
  await openVisit(row)
  await press(row.locator('details.vmenu > summary').filter({ visible: true }))
  return row
}

// (cr-11-T60) The Messages page (BA-109, R102). The list's rows are links in list items, the open
// conversation is a region named after who it is with, and a message's edit, withdraw and earlier
// versions are in a menu inside it. All by role and name.
export const messageWords = {
  en: {
    prefix: '/en',
    all: 'All',
    patients: 'Patients',
    colleagues: 'Colleagues',
    patient: 'Patient',
    colleague: 'Colleague',
    unread: 'Unread',
    back: 'Back to the list of messages',
    menu: 'Actions for this message',
    send: 'Send',
    edit: 'Edit',
    withdraw: 'Withdraw',
    versions: 'Earlier versions',
    withdrawn: 'Withdrawn',
    filter: 'Which conversations',
  },
  fa: {
    prefix: '',
    all: 'همه',
    patients: 'بیماران',
    colleagues: 'همکاران',
    patient: 'بیمار',
    colleague: 'همکار',
    unread: 'خوانده نشده',
    back: 'بازگشت به فهرست پیام‌ها',
    menu: 'کارهای این پیام',
    send: 'فرستادن',
    edit: 'اصلاح',
    withdraw: 'پس گرفتن',
    versions: 'نسخه‌های قبلی',
    withdrawn: 'پس گرفته شد',
    filter: 'کدام گفت‌وگوها',
  },
} as const

/** The rows of the list of conversations that hold `text`. */
export const conversationRows = (page: Page, text: string | RegExp) =>
  page.getByRole('main').getByRole('listitem').getByRole('link').filter({ hasText: text })

/** The open conversation: the region its heading names. */
export const conversation = (page: Page, name: string | RegExp) =>
  page.getByRole('main').getByRole('region', { name })

/** One message of the open conversation. */
export const bubble = (region: Locator, text: string) =>
  region.getByRole('listitem').filter({ hasText: text })

// (cr-11-T60; BA-107) What holds on every portal page type, read from the page as drawn: a button
// is drawn as a button, a link has somewhere to lead, plain text looks like neither, a form that
// sends has a button that sends it, and the header holds no search.
export function layoutFaults(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const faults: string[] = []
    const shown = (el: Element) => {
      const r = el.getBoundingClientRect()
      return r.width > 1 && r.height > 1 && el.checkVisibility({ visibilityProperty: true })
    }
    const named = (el: Element) =>
      `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') ?? el.textContent).trim().replace(/\s+/g, ' ').slice(0, 50)}"`
    const clear = (colour: string) => colour === 'transparent' || colour.endsWith(', 0)')

    for (const a of document.querySelectorAll('a')) {
      if (!shown(a)) continue
      if (!a.getAttribute('href')) faults.push(`a link that leads nowhere: ${named(a)}`)
      if (a.getAttribute('role') === 'button') faults.push(`a link called a button: ${named(a)}`)
    }
    for (const el of document.querySelectorAll('[role=button]:not(button), [onclick]'))
      if (shown(el)) faults.push(`something else that acts as a button: ${named(el)}`)
    // A button that sends a form is what changes data. A field's own control (clear the field) is
    // a button that sends nothing.
    for (const b of document.querySelectorAll('button')) {
      if (!shown(b) || b.type !== 'submit') continue
      const s = getComputedStyle(b)
      const edge = ['Top', 'Bottom'].some(
        (side) =>
          parseFloat(s.getPropertyValue(`border-${side.toLowerCase()}-width`)) > 0 &&
          !clear(s.getPropertyValue(`border-${side.toLowerCase()}-color`)),
      )
      const filled = !clear(s.backgroundColor) || s.backgroundImage !== 'none'
      // A row of an open menu is drawn as the menu's item, inside the menu's own edge.
      if (!edge && !filled && b.closest('details') === null)
        faults.push(`a button not drawn as one: ${named(b)}`)
    }
    for (const el of document.querySelectorAll('body *')) {
      if (el.closest('a, button, summary, label, input, select, textarea, option, svg')) continue
      const own = [...el.childNodes].some(
        (n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== '',
      )
      if (!own || !shown(el)) continue
      const s = getComputedStyle(el)
      if (s.cursor === 'pointer') faults.push(`plain text with a pointer: ${named(el)}`)
      if (s.textDecorationLine.includes('underline'))
        faults.push(`plain text underlined: ${named(el)}`)
    }
    for (const form of document.querySelectorAll('form')) {
      if (form.method !== 'post' || !shown(form)) continue
      const sends = [...form.elements].some(
        (e) => e instanceof HTMLButtonElement && e.type === 'submit',
      )
      if (!sends)
        faults.push(`a form with no button to send it: ${form.getAttribute('action') ?? ''}`)
    }
    const banner = document.querySelector('header')
    if (banner === null) faults.push('no header')
    else {
      if (banner.querySelector('input:not([type=hidden]), select, textarea, [role=search], search'))
        faults.push('a field in the header')
      for (const c of banner.querySelectorAll('a, button, summary'))
        if (/search|find|جست‌?‌?وجو/i.test(c.getAttribute('aria-label') ?? c.textContent))
          faults.push(`a search control in the header: ${named(c)}`)
    }
    return faults
  })
}
