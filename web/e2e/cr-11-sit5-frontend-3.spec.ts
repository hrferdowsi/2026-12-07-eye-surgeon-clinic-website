// (cr-11, sit round 5) In a browser: "continue without a record" on the page itself
// (cr-11-sit5-functional-3-02), who sees a message sent from a record (-functional-3-03), and where
// the focus is after a send (-accessibility-1, -accessibility-2-2). The gallery's pages stand for
// the server's answers.
import { expect, test, type Page } from '@playwright/test'
import { admin2Dict } from '../dist/i18n/admin-2.js'
import { messagesDict } from '../dist/i18n/messages.js'
import { notesDict } from '../dist/i18n/notes.js'
import { portalDict } from '../dist/i18n/portal.js'
import { baseUrl } from './support/env.js'
import { LANGS, plang, posts, type L } from './support/look-up.js'
import { axe, reachingPast, type Problems } from './support/page-check.js'

const at = (lang: L, id: string) => `${baseUrl('sample')}${plang(lang)}/_gallery/${id}/`
const NOBODY = 'portal-staff-booking-nobody'

for (const lang of LANGS) {
  const combo = portalDict(lang).combo
  const notes = notesDict(lang)
  const words = messagesDict(lang)

  test(`functional-3-02, BA-126 (${lang}): without script, nobody found offers "continue without a record" and sends what was typed`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: 'block' })
    const page = await context.newPage()
    await page.setViewportSize({ width: 360, height: 640 })
    await page.goto(at(lang, NOBODY))
    const go = page.getByRole('button', { name: combo.offer.continue, exact: true })
    await expect(go).toBeVisible()
    // Under the sentence that says nobody was found, and after it by keyboard.
    const said = await page.locator('.field.combo .notice').boundingBox()
    const box = await go.boundingBox()
    expect(box?.y ?? 0).toBeGreaterThanOrEqual((said?.y ?? 0) + (said?.height ?? 9999))
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
    const typed = await page.locator('[name="patient_q"]').inputValue()
    expect(typed).not.toBe('')
    const sent = await posts(page, '**/staff/bookings/**')
    await go.focus()
    await page.keyboard.press('Enter')
    await expect.poll(() => sent.length).toBe(1)
    expect(sent[0]?.get('clear')).toBe('patient')
    expect(sent[0]?.get('patient_q')).toBe(typed)
    // Where people were found, or before a search, there is no such button.
    for (const id of ['portal-staff-booking-new', 'portal-staff-booking-found']) {
      const answer = await page.goto(at(lang, id))
      if (answer?.status() === 404) throw new Error(id)
      await expect(go).toBeHidden()
    }
    await context.close()
  })

  test(`functional-3-03, MK-43 (${lang}): on a record, the who-sees line follows the person chosen, by keyboard`, async ({
    page,
  }) => {
    await page.goto(at(lang, 'record-messages'))
    const to = page.locator('#sm-to')
    const line = page.locator('#sm-sees')
    const box = page.locator('#sm-text')
    await expect(line).toHaveText(notes.messages.sees)
    await to.focus()
    const names = await to.locator('option').allTextContents()
    await to.selectOption({ index: 1 })
    await expect(line).toHaveText(words.seesColleague(names[1] ?? 'none'))
    await expect(box).toHaveAccessibleDescription(
      new RegExp(`^${words.seesColleague(names[1] ?? 'none')}`),
    )
    await to.selectOption('all')
    await expect(line).toHaveText(words.seesAll)
    await expect(line.locator('.icon')).toHaveCount(1)
    // A message already sent is not described by whom the new one is for.
    const edit = page.locator('.entry textarea').first()
    await expect(edit).toHaveAccessibleDescription(notes.messages.sees)
    await to.selectOption('')
    await expect(line).toHaveText(notes.messages.sees)
  })

  test(`accessibility-2-2 (${lang}): "Compare the two records", by keyboard, opens at the heading; a refusal at its summary`, async ({
    page,
  }) => {
    const answer = async (id: string) => {
      const body = await (await page.request.get(at(lang, id))).text()
      await page.unrouteAll()
      await page.route('**/staff/admin/merge/**', (route) =>
        route.fulfill({ contentType: 'text/html; charset=utf-8', body }),
      )
    }
    const m = admin2Dict(lang).merge
    const press = async (id: string) => {
      await answer(id)
      await page.goto(at(lang, 'admin-merge'))
      await page.getByRole('button', { name: m.compare, exact: true }).focus()
      await Promise.all([page.waitForURL(/\/merge\/compare\//), page.keyboard.press('Enter')])
    }
    await press('admin-merge-compare')
    await expect(page.locator('h1')).toHaveText(m.title)
    await expect(page.locator('h1')).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(page.locator('main form :focus')).toHaveCount(1)
    await press('admin-merge-refused')
    await expect(page.locator('.errsum')).toBeFocused()
    await press('admin-merge')
    await expect(page.locator('h1')).not.toBeFocused()
  })

  test(`accessibility-1 (${lang}): a message, a decision and a merge, sent by keyboard, open at the answer`, async ({
    page,
  }) => {
    // What the server does: 303 to the page, which says "sent" once; the browser keeps the #done.
    const done = at(lang, 'record-links-linked')
    const redirected = async (path: string, page: Page) => {
      await page.route(path, (route) =>
        route.request().method() === 'POST'
          ? route.fulfill({ status: 303, headers: { location: done } })
          : route.fallback(),
      )
    }
    await redirected('**/staff/**', page)
    const send = async (id: string, name: string) => {
      await page.goto(at(lang, id))
      await page.locator('main').getByRole('button', { name, exact: true }).first().focus()
      await Promise.all([page.waitForURL(/linked\/#done$/), page.keyboard.press('Enter')])
      await expect(page.locator('#done')).toBeFocused()
      await expect(page.locator('#done')).toBeInViewport()
    }
    const w = admin2Dict(lang)
    await send('record-messages', notes.messages.send)
    await send('admin-requests', w.requests.done)
    await send('admin-requests', w.requests.declined)
    await send('change-requests', w.change.approve)
    await send('admin-merge-compare', w.merge.confirm)
  })

  test(`functional-3-02, -03, accessibility-2-2 (${lang}): the changed pages fit at 320 px and 200% text; axe`, async ({
    page,
  }) => {
    const problems: Problems = []
    await page.emulateMedia({ reducedMotion: 'reduce' })
    for (const id of [NOBODY, 'record-messages', 'admin-merge-compare'])
      for (const size of ['100%', '200%']) {
        await page.setViewportSize({ width: 320, height: 700 })
        await page.goto(at(lang, id))
        await page.evaluate((x) => {
          document.documentElement.style.fontSize = x
        }, size)
        expect(await reachingPast(page), `${id} ${size}`).toEqual([])
        if (size === '100%') await axe(page, `${lang} ${id}`, problems)
      }
    expect(problems).toEqual([])
  })
}
