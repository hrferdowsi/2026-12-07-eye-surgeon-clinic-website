// (cr-11-T47; DS-117, DS-118; BA-109) The messages as a messaging app in a browser, from the
// gallery: two columns from 60rem with the reply in view, two screens on a phone, the newest
// message first seen without script, everything by keyboard, no sideways scroll at 200% text.
import { expect, test, type Page } from '@playwright/test'
import { suggestStates } from '../dist/fixtures/combo.js'
import { messagesDict } from '../dist/i18n/messages.js'
import { baseUrl } from './support/env.js'
import { openLookUp, suggests } from './support/look-up.js'
import { checkPage } from './support/page-check.js'

const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const gallery = (lang: L, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`
const STATES = [
  'staff-messages',
  'staff-messages-empty',
  'message-new',
  'message-new-found',
  'message-new-refused',
  'message-new-choose',
  'staff-thread',
  'staff-thread-long',
  'staff-thread-edit-refused',
  'staff-thread-admin',
  'staff-patient-thread',
  'staff-patient-thread-refused',
]
const inWindow = (page: Page, selector: string) =>
  page.locator(selector).evaluate((el) => {
    const r = el.getBoundingClientRect()
    return r.top >= 0 && r.bottom <= innerHeight
  })

for (const lang of LANGS)
  for (const id of STATES)
    test(`cr-11-T47, standards 13h: the page checks pass on ${id} (${lang})`, async ({
      browser,
    }) => {
      // DS-118: on a phone the open conversation's own heading is the screen's; the page's heading
      // stays for screen readers.
      expect(
        await checkPage(browser, gallery(lang, id), { hiddenByDesign: '.msgs-h1, .msgs-h1 *' }),
      ).toEqual([])
    })

for (const javaScriptEnabled of [true, false])
  test(`BA-109: at 1280 by 800 px the list, the newest message and the reply are in view (script ${javaScriptEnabled ? 'on' : 'off'})`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      javaScriptEnabled,
    })
    const page = await context.newPage()
    for (const lang of LANGS)
      for (const id of ['staff-thread-long', 'staff-patient-thread']) {
        await page.goto(gallery(lang, id))
        for (const part of ['.msgs__filter', '#last', '#th-text', '.thread__reply button'])
          expect(await inWindow(page, part), `${lang}/${id} ${part}`).toBe(true)
        const list = await page.locator('.msgs__side').boundingBox()
        const open = await page.locator('.thread').boundingBox()
        // the list is at the start side
        expect((list?.x ?? 0) < (open?.x ?? 0)).toBe(lang === 'en')
        await expect(page.locator('.thread__head .back')).toBeHidden()
      }
    await context.close()
  })

test('DS-118: on a phone the list and the conversation are two screens; a row opens the newest message; the arrow leads back', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 })
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'staff-messages'))
    await expect(page.locator('.msgs__list')).toBeVisible()
    await expect(page.locator('.thread')).toBeHidden()
    const href = await page.locator('.conv').nth(2).getAttribute('href')
    expect(href).toMatch(/\/staff\/messages\/21\/#last$/)
    await page.goto(`${gallery(lang, 'staff-thread-long')}#last`)
    await expect(page.locator('.msgs__list')).toBeHidden()
    await expect(page.locator('#last')).toBeInViewport({ ratio: 1 })
    await page.goto(gallery(lang, 'staff-thread'))
    const back = page.locator('.thread__head .back')
    const box = await back.boundingBox()
    expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(44)
    await expect(back).toHaveAttribute('href', /\/staff\/messages\/$/)
  }
})

test('DS-118, R75: a message’s menu opens and its edit is reached by keyboard; Escape closes it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'staff-thread'))
    const menu = page.locator('.bubble__menu')
    const dots = menu.locator('> summary')
    await dots.focus()
    await page.keyboard.press('Enter')
    await expect(menu).toHaveAttribute('open', '')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await expect(page.locator('#th-321-text')).toBeVisible()
    await page.keyboard.press('Tab')
    await expect(page.locator('#th-321-text')).toBeFocused()
    await dots.focus()
    await page.keyboard.press('Escape')
    await expect(menu).not.toHaveAttribute('open', '')
  }
})

test('BA-109, WCAG 2.1.1: the messages scroll by keyboard, and from a row the next stop is in the conversation', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(`${gallery('en', 'staff-thread-long')}#last`)
  const body = page.locator('.thread__body')
  const top = () => body.evaluate((el) => el.scrollTop)
  // The list is drawn in reverse: it rests at 0, the newest message, and scrolls below it. The
  // browser's own jump to #last can take the focus back just after the load, so try again.
  await expect(async () => {
    await body.focus()
    await page.keyboard.press('PageUp')
    await expect.poll(top, { timeout: 500 }).toBeLessThan(0)
  }).toPass()
  await page.goto('about:blank')
  await page.goto(`${gallery('en', 'staff-thread-long')}#last`)
  await page.keyboard.press('Tab')
  await expect(page.locator('#th-text')).toBeFocused()
})

test('BA-69, R75: a sent reply keeps the place, a withdrawn message holds the focus', async ({
  page,
}) => {
  const answer = async (url: string, id: string) => {
    const html = await (await page.request.get(gallery('en', id))).text()
    await page.route(url, (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html })
        : route.continue(),
    )
  }
  await page.goto(gallery('en', 'staff-thread'))
  await answer('**/staff/messages/', 'staff-thread')
  await page.locator('#th-text').fill('x')
  await page.locator('.thread__reply button').click()
  await expect(page.locator('#th-text')).toHaveValue('')
  await expect(page.locator('.thread__reply button')).toBeFocused()
  await answer('**/staff/messages/321/withdraw/', 'staff-thread-withdrawn')
  await page.locator('.bubble__menu > summary').click()
  await page.locator('form[action$="/321/withdraw/"] button').click()
  await expect(page.locator('[data-row="m321"]')).toBeFocused()
  await expect(page.locator('[data-row="m321"] s')).toBeVisible()
})

test('DS-52, WCAG 1.4.4, 1.4.10: no sideways scroll at 320 and 360 px with 200% text, no name cut', async ({
  page,
}) => {
  const wide: string[] = []
  for (const width of [320, 360, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    for (const lang of LANGS)
      for (const id of STATES) {
        await page.goto(gallery(lang, id))
        const px = await page.evaluate(async () => {
          document.documentElement.style.fontSize = '200%'
          await document.fonts.ready
          const cut = [...document.querySelectorAll('.conv__top bdi, .thread__head h2 bdi')].some(
            (el) => el.scrollWidth > (el.parentElement?.clientWidth ?? 0) + 1,
          )
          return (
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth +
            (cut ? 1000 : 0)
          )
        })
        if (px > 0) wide.push(`${String(width)} ${lang}/${id}: ${String(px)}`)
      }
  }
  expect(wide).toEqual([])
})

test('bug cr-11-sit2-functional-3-01, BA-125: the new message’s look-up says its place, and a patient can be chosen', async ({
  page,
}) => {
  for (const lang of LANGS) {
    const vm = suggestStates(lang).results
    if (vm === undefined) throw new Error('fixture')
    const asked = await suggests(page, vm)
    await openLookUp(page, lang, 'message-new')
    const typed = lang === 'fa' ? 'نمونه' : 'nemou'
    await page.locator('#mn-patient').fill(typed)
    await expect(page.locator('.combo__pop [role="option"]')).toHaveCount(3)
    expect(Object.fromEntries(asked[0] ?? [])).toMatchObject({ q: typed, place: 'message' })
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(page.locator('[data-picked] input')).toHaveValue('11')
    await page.unrouteAll()
  }
})

test('bug cr-11-sit2-functional-3-02, MK-43: the who-sees line follows the person chosen, by keyboard', async ({
  page,
}) => {
  for (const lang of LANGS) {
    const words = messagesDict(lang)
    await openLookUp(page, lang, 'message-new')
    const to = page.locator('#mn-to')
    const generic = await page.locator('#mn-sees').textContent()
    await to.selectOption('all')
    await expect(page.locator('#mn-sees')).toHaveText(words.seesAll)
    await expect(page.locator('#mn-text')).toHaveAccessibleDescription(new RegExp(words.seesAll))
    await to.selectOption({ index: 1 })
    const line = await to.locator('option').nth(1).getAttribute('data-sees')
    expect(line).not.toBe(generic)
    await expect(page.locator('#mn-sees')).toHaveText(line ?? 'none')
    await expect(page.locator('#mn-sees .icon')).toHaveCount(1)
    await to.selectOption('')
    await expect(page.locator('#mn-sees')).toHaveText(generic ?? 'none')
  }
})
