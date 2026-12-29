// (cr-9-T4, cr-9-7) The cr-8 suggestions left for "Later", web half, and DS-88 to DS-92 in a
// browser, from the gallery: what the script, focus, layout and the network decide. Each test
// fails on the old code. The portal routes are not on the static server, so POSTs and the pages
// they lead to are answered with page.route.
import { expect, test, type Page } from '@playwright/test'
import { baseUrl } from './support/env.js'

const LANGS = ['fa', 'en'] as const
type L = (typeof LANGS)[number]
const gallery = (lang: L, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`
const pre = (lang: L) => (lang === 'fa' ? '' : '/en')

/** Answers GETs (or POSTs) to `pattern` with the gallery state `id`. */
async function serve(page: Page, pattern: string, lang: L, id: string, method = 'GET') {
  const body = await (await page.request.get(gallery(lang, id))).text()
  await page.route(pattern, (route) =>
    route.request().method() === method
      ? route.fulfill({
          status: method === 'POST' ? 422 : 200,
          contentType: 'text/html; charset=utf-8',
          body,
        })
      : route.continue(),
  )
}
const focusedId = (page: Page) => page.evaluate(() => document.activeElement?.id ?? '')
const settle = (page: Page) =>
  page.evaluate(async () => {
    await document.fonts.ready
    document.getAnimations().forEach((a) => {
      a.finish()
    })
  })

test('bug cr-8-regression-p2-8 (DS-70, MK-41): Wednesday 29 September takes two lines at most at 360 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 })
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'booking-next-long'))
    await settle(page)
    if (lang === 'en')
      await expect(page.locator('.next-free b')).toContainText('Wednesday 29 September')
    // (cr-11-T18, DS-106) Whom to see stands above the panel now, so the button is no longer in the
    // first screen; what these bugs were about stays: the longest date takes two lines, not three.
    const lines = await page.locator('.next-free b').evaluate((el) => {
      const height = parseFloat(getComputedStyle(el).lineHeight)
      return Math.round(el.getBoundingClientRect().height / height)
    })
    expect(lines, lang).toBeLessThanOrEqual(2)
  }
})

test('bug cr-8-accessibility-p3-1: after a staff booking the day list announces it and focus is on its h1', async ({
  page,
}) => {
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'portal-staff-day-booked'))
    await expect(page.locator('main h1')).toBeFocused()
    await expect(page.locator('main [role=status]')).not.toBeEmpty()
    // a plain day list keeps focus where the reader is
    await page.goto(gallery(lang, 'portal-staff-day'))
    await expect(page.locator('main h1')).not.toBeFocused()
  }
})

test('DS-88 (state P13): a person sent with no relationship comes back with focus on the first choice', async ({
  page,
}) => {
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'portal-patient-add-no-rel'))
    await expect(page.locator('#a-rel')).toBeFocused()
    await expect(page.locator('#a-rel-e')).toBeVisible()
    await expect(page.locator('input[name=rel]:checked')).toHaveCount(0)
  }
})

test.describe('P11 offline', () => {
  for (const [id, box] of [
    ['portal-patient-record', '#r-text'],
    ['portal-patient-add', '#a-first'],
    ['portal-patient-change', 'input[name=city]'],
  ] as const)
    test(`bug cr-8-audience-2-p1-4: ${id} sent offline shows the drawn notice on the same page, the text kept`, async ({
      page,
      context,
    }) => {
      for (const lang of LANGS) {
        await page.goto(gallery(lang, id))
        const url = page.url()
        const input = page.locator(box).first()
        await input.fill('KEPT-TEXT')
        await context.setOffline(true)
        const form = input.locator('xpath=ancestor::form')
        await form.locator('button[type=submit]').first().click()
        const n = form.locator('[data-js-notice]')
        await expect(n).toBeVisible()
        await expect(n).toContainText(
          lang === 'fa' ? 'آنچه نوشته‌اید می‌ماند' : 'What you wrote stays here',
        )
        await expect(n).toBeFocused()
        expect(page.url()).toBe(url)
        await expect(input).toHaveValue('KEPT-TEXT')
        await context.setOffline(false)
      }
    })
})

test('bug cr-8-audience-2-p1-6 (DS-66): the portal time step shows one week, with earlier and later weeks', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 })
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'portal-patient-book-time'))
    const weeks = page.locator('form[data-weeks] [data-pweek]')
    expect(await weeks.count()).toBeGreaterThan(1)
    await expect(page.locator('form[data-weeks] [data-pweek]:visible')).toHaveCount(1)
    await expect(weeks.first()).toBeVisible()
    // the submit button is within reach: about two screens, not 9,000 px
    const top = await page
      .locator('form[data-weeks] button[type=submit]')
      .evaluate((el) => el.getBoundingClientRect().top + scrollY)
    expect(top).toBeLessThan(2400)
    await weeks.first().locator('a[data-pager=next]').click()
    await expect(weeks.nth(1)).toBeVisible()
    await expect(weeks.first()).toBeHidden()
    await expect(weeks.nth(1).locator('h3')).toBeFocused()
    await weeks.nth(1).locator('a[data-pager=prev]').click()
    await expect(weeks.first()).toBeVisible()
    await expect(weeks.first().locator('h3')).toBeFocused()
  }
})

test.describe('script off', () => {
  test.use({ javaScriptEnabled: false })
  test('bug cr-8-audience-2-p1-6: without script every week stays usable', async ({ page }) => {
    for (const lang of LANGS) {
      await page.goto(gallery(lang, 'portal-patient-book-time'))
      const weeks = page.locator('form[data-weeks] [data-pweek]')
      const n = await weeks.count()
      expect(n).toBeGreaterThan(1)
      await expect(page.locator('form[data-weeks] [data-pweek]:visible')).toHaveCount(n)
    }
  })
  test('DS-64: without script "Archive the record" opens its question in place', async ({
    page,
  }) => {
    for (const lang of LANGS) {
      await page.goto(gallery(lang, 'record-details-admin'))
      const ask = page.locator('#ad-archive')
      await ask.locator('summary').click()
      await expect(ask.locator('textarea[name=reason]')).toBeVisible()
      await expect(ask.locator('input[name=sure]')).toBeVisible()
      await expect(ask.locator('[data-ask-close]')).toBeHidden()
    }
  })
  test('DS-92: without script the earlier page and the way back both land on the conversation heading', async ({
    page,
  }) => {
    for (const lang of LANGS) {
      await serve(page, '**/staff/patients/*/talk/before/400/', lang, 'record-talk-older')
      await serve(page, '**/staff/patients/*/talk/', lang, 'record-talk')
      await page.goto(gallery(lang, 'record-talk-more'))
      await page.locator('.talkpage a').first().click()
      await expect(page).toHaveURL(/\/talk\/before\/400\/#tk-h$/)
      await expect(page.locator('#tk-h')).toBeFocused()
      await expect(page.locator('form.write')).toHaveCount(0)
      await page.locator('a.btn', { hasText: lang === 'fa' ? 'بازگشت' : 'Back' }).click()
      await expect(page).toHaveURL(/\/talk\/#tk-h$/)
      await expect(page.locator('#tk-h')).toBeFocused()
      await page.unrouteAll()
    }
  })
})

test('DS-92: with script the earlier page puts focus on its heading; every link is at least 24 by 24 px', async ({
  page,
}) => {
  for (const lang of LANGS) {
    await serve(page, '**/staff/patients/*/talk/before/400/', lang, 'record-talk-older')
    await page.goto(gallery(lang, 'record-talk-more'))
    for (const a of await page.locator('.talkpage a').all()) {
      const box = await a.boundingBox()
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(24)
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(24)
    }
    await page.locator('.talkpage a').first().click()
    await expect(page.locator('#tk-h')).toBeFocused()
    await expect(page.locator('#tk-h')).toHaveText(
      lang === 'fa'
        ? 'گفت‌وگو با بیمار: پیام‌های قدیمی‌تر'
        : 'Conversation with the patient: earlier messages',
    )
    for (const a of await page.locator('.talkpage a').all()) {
      const box = await a.boundingBox()
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(24)
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(24)
    }
    await page.unrouteAll()
  }
})

test('bug cr-8-audience-1-p1-2: "Record payment" lands on that visit’s payment form, open, focus on it', async ({
  page,
}) => {
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'portal-staff-visits'))
    const href = await page.locator('a[href*="/visits/#pay-"]').first().getAttribute('href')
    expect(href).toMatch(/\/visits\/#pay-\d+$/)
    await page.goto(gallery(lang, 'record-visits'))
    const id = await page.locator('summary[id^="pay-"]').first().getAttribute('id')
    // a new document, as from the day list (a hash change alone would not load the page)
    await page.goto('about:blank')
    await page.goto(`${gallery(lang, 'record-visits')}#${id ?? ''}`)
    await expect(page.locator(`details:has(> #${id ?? ''})`)).toHaveAttribute('open', '')
    await expect(page.locator(`#${id ?? ''}`)).toBeFocused()
  }
})

/** Words in the table cells broken over two lines: each word measured alone with a Range. */
const brokenWords = (page: Page) =>
  page.evaluate(() => {
    const out: string[] = []
    for (const bdi of document.querySelectorAll('.tbl td bdi:not(.phone)')) {
      const walker = document.createTreeWalker(bdi, NodeFilter.SHOW_TEXT)
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const text = n.textContent ?? ''
        for (const m of text.matchAll(/\S+/g)) {
          const r = document.createRange()
          r.setStart(n, m.index)
          r.setEnd(n, m.index + m[0].length)
          const lines = new Set([...r.getClientRects()].map((x) => Math.round(x.top)))
          if (lines.size > 1) out.push(m[0])
        }
      }
    }
    return out
  })

test('bug cr-8-mobile-p3-1 (DS-78, DS-64, DS-51): no word or number broken in the change and merge tables at 320 and 360 px', async ({
  page,
}) => {
  for (const width of [320, 360]) {
    await page.setViewportSize({ width, height: 740 })
    for (const lang of LANGS)
      for (const id of ['change-requests-long', 'admin-merge-compare']) {
        await page.goto(gallery(lang, id))
        await settle(page)
        expect(await brokenWords(page), `${lang} ${id} ${String(width)}`).toEqual([])
        // a table wider than the window scrolls in its region, never the page
        const pageWide = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        )
        expect(pageWide).toBeLessThanOrEqual(0)
      }
  }
  // the check itself: with the old rule the words break and it says so (the policy refuses a
  // style element, so the rule is set on each cell from script)
  await page.setViewportSize({ width: 320, height: 740 })
  await page.goto(gallery('fa', 'change-requests-long'))
  await page.evaluate(() => {
    for (const b of document.querySelectorAll<HTMLElement>('.tbl td bdi:not(.phone)')) {
      b.style.overflowWrap = 'anywhere'
      b.textContent = `${b.textContent} WWWWWWWWWWWWWWWWWWWWWWWWWWWWWW`
    }
  })
  expect((await brokenWords(page)).length).toBeGreaterThan(0)
})

test('bug cr-8-mobile-p2-4 (staff.fa.html#my-reqs): space between "New request" and the first request', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 })
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'own-requests'))
    const gap = await page.evaluate(() => {
      const button = document.querySelector('details.raise > summary')
      const card = document.querySelector('ol.entries > li')
      if (!button || !card) return -1
      return card.getBoundingClientRect().top - button.getBoundingClientRect().bottom
    })
    expect(gap).toBeGreaterThanOrEqual(12)
  }
})

test('bugs cr-8-accessibility-p1-3, cr-8-sit11-accessibility-2: a refused merge choice focuses its summary, numbers kept', async ({
  page,
}) => {
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'admin-merge-choose-refused'))
    await expect(page.locator('.errsum')).toBeFocused()
    await expect(page.locator('#mg-other')).toHaveValue('9999999')
    await page.locator('.errsum a[href="#mg-other"]').click()
    await expect(page.locator('#mg-other')).toBeFocused()
  }
})

test('bug cr-8-accessibility-p1-5: a refused reply stays in the thread, the text kept, the summary focused', async ({
  page,
}) => {
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'staff-thread'))
    await serve(page, '**/staff/messages/', lang, 'staff-thread-refused-typed', 'POST')
    await page.locator('#th-text').fill('x')
    await page.locator('form.thread__reply button[type=submit]').click()
    await expect(page.locator('form.thread__reply .errsum')).toBeFocused()
    await expect(page.locator('#th-text')).toHaveValue(/^REPLY-KEPT/)
    await expect(page.locator('input[name=to]')).toHaveCount(0)
    await page.unrouteAll()
  }
})

test('DS-64 (bug cr-8-sit11-mobile-5): archive asks once more in a modal dialog; "Keep it" returns to the button', async ({
  page,
}) => {
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'record-details-admin'))
    const button = page.locator('#ad-archive > summary')
    await button.click()
    const dialog = page.locator('dialog[role=alertdialog]')
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText(
      lang === 'fa' ? 'هیچ چیز آن پاک نمی‌شود' : 'Nothing in it is erased',
    )
    await expect(dialog.locator('textarea[name=reason]')).toBeFocused()
    await dialog.locator('[data-ask-close]').click()
    await expect(dialog).toHaveCount(0)
    await expect(button).toBeFocused()
    // Escape closes it too
    await page.locator('#ad-delete > summary').click()
    await expect(page.locator('dialog[role=alertdialog]')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('dialog[role=alertdialog]')).toHaveCount(0)
    await expect(page.locator('#ad-delete > summary')).toBeFocused()
  }
})

test('bug cr-8-sit11-functional-2: a refused request opens its action’s dialog at once, the summary leading to the message', async ({
  page,
}) => {
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'record-details-admin-request-refused'))
    const dialog = page.locator('dialog[role=alertdialog]')
    await expect(dialog).toBeVisible()
    await expect(dialog.locator('.errsum')).toBeFocused()
    await dialog.locator('.errsum a').click()
    await expect(page.locator('#ad-archive-request')).toBeFocused()
  }
})

test('bug cr-8-accessibility-p2-1: a saved note comes back to its notice, with focus on it', async ({
  page,
}) => {
  for (const lang of LANGS) {
    const saved = gallery(lang, 'portal-chrome-patient-notice')
    await page.route('**/staff/patients/*/care/', (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({ status: 303, headers: { location: saved } })
        : route.continue(),
    )
    await page.goto(gallery(lang, 'record-care'))
    await page.locator('form[action$="/care/#done"] textarea').fill('note')
    await page.locator('form[action$="/care/#done"] button[type=submit]').click()
    await expect(page).toHaveURL(/#done$/)
    await expect(page.locator('#done')).toBeFocused()
    await expect(page.locator('#done')).toHaveAttribute('role', 'status')
    expect(await focusedId(page)).toBe('done')
    await page.unrouteAll()
  }
})

test('DS-89: the record tab carries the waiting count on every patient page', async ({ page }) => {
  for (const lang of LANGS)
    for (const id of ['portal-patient-home', 'portal-patient-record']) {
      await page.goto(gallery(lang, id))
      await expect(
        page.locator(`nav.tabs a[href="${pre(lang)}/portal/record/"] .count`),
      ).toBeVisible()
    }
})

/** (cr-9-T8) Looks at a week's times by keyboard without choosing one, goes back to "Later
 *  week", presses it and tabs on: the shown week's times are in the Tab order (WCAG 2.1.1). */
async function pagerByKeyboard(page: Page, week: string, heading: string) {
  await page.locator(`${week}:not([hidden]) a[data-pager=next]`).focus()
  let guard = 0
  while (
    !(await page.evaluate(() => (document.activeElement as HTMLInputElement).name === 'slot'))
  ) {
    await page.keyboard.press('Tab')
    if (++guard > 10) throw new Error('no time reached from the pager')
  }
  expect(await page.locator('input[name=slot]:checked').count()).toBe(0)
  while ((await page.evaluate(() => document.activeElement?.getAttribute('data-pager'))) !== 'next')
    await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Enter')
  await expect(page.locator(`${week}:not([hidden]) ${heading}`)).toBeFocused()
  const where: string[] = []
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Tab')
    where.push(
      await page.evaluate(() => {
        const a = document.activeElement as HTMLInputElement
        return a.name === 'slot' ? `slot ${a.closest('[hidden]') ? 'hidden' : 'shown'}` : a.tagName
      }),
    )
  }
  expect(where, where.join(', ')).toContain('slot shown')
  expect(where).not.toContain('slot hidden')
}

test('bug cr-9-accessibility-1 (WCAG 2.1.1, DS-66): after a time of week 1 had focus, Tab reaches the next week’s times', async ({
  page,
}) => {
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'portal-patient-book-time'))
    await pagerByKeyboard(page, 'form[data-weeks] [data-pweek]', 'h3')
    // a time chosen in another week is still sent
    await page
      .locator('form[data-weeks] [data-pweek]:not([hidden]) input[name=slot]')
      .first()
      .check()
    await page.locator('form[data-weeks] [data-pweek]:not([hidden]) a[data-pager=prev]').click()
    const sent = await page
      .locator('form[data-weeks]')
      .evaluate((f) => new FormData(f as HTMLFormElement).getAll('slot').length)
    expect(sent).toBe(1)
  }
})

test('bug cr-9-accessibility-2 (WCAG 2.1.1): the public booking week pager, the same keyboard path', async ({
  page,
}) => {
  for (const lang of LANGS) {
    await page.goto(gallery(lang, 'booking'))
    await settle(page)
    await pagerByKeyboard(page, 'form[data-form-region=booking] [data-week]', 'h2')
  }
})
