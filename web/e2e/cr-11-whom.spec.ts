// cr-11-T18, cr-11-T19 in a browser: whom to see (BA-99, DS-106), the "Can't find a time" panel
// (DS-105, DS-164, MK-85), "Request a call" (R23), the optional email (R20c). What the forms send is
// read with the contract's own readers, with the script and without it.
import { bookingForm, paths, portalPaths, requestForm, type Lang } from '@clinic/shared'
import { PHONES, testConfig } from '@clinic/shared/fixtures'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { PERSON } from '../dist/fixtures/states.js'
import { dict } from '../dist/i18n/index.js'
import { baseUrl } from './support/env.js'
import { fillBooking, fillRequest } from './support/fill.js'
import { reachingPast } from './support/page-check.js'

const config = testConfig('sample')
const CORE = ['fa', 'en'] as const
const LANGS = ['fa', 'en', 'ar', 'tg'] as const
const gallery = (lang: Lang, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : `/${lang}`}/_gallery/${id}/`
const requests = (page: Page, lang: Lang) => page.locator(`main a[href^="${paths.request(lang)}"]`)

test('R20d, BA-99, DS-106: whom to see is two links reached by Tab before the times; Enter opens the other calendar', async ({
  page,
}) => {
  for (const lang of CORE) {
    const routine = portalPaths.bookingRoutine(lang)
    await page.route(`**${routine}`, async (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: await (await page.request.get(gallery(lang, 'booking-routine'))).text(),
      }),
    )
    await page.goto(gallery(lang, 'booking'))
    const links = page.locator('.who a')
    await expect(links).toHaveCount(2)
    for (const box of await links.evaluateAll((els) =>
      els.map((e) => e.getBoundingClientRect().height),
    ))
      expect(box).toBeGreaterThanOrEqual(44)
    await links.first().focus()
    await page.keyboard.press('Tab')
    await expect(links.nth(1)).toBeFocused()
    const ring = await links.nth(1).evaluate((e) => getComputedStyle(e).outlineStyle)
    expect(ring).not.toBe('none')
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(new RegExp(`${routine}$`))
    await expect(page.locator('.who a[aria-current="page"]')).toHaveAttribute('href', routine)
    await expect(page.locator('form.booking')).toHaveAttribute('action', routine)
  }
})

test('DS-106: the current card looks chosen: another border than the other card, not by colour alone', async ({
  page,
}) => {
  for (const lang of CORE) {
    await page.goto(gallery(lang, 'booking'))
    const look = await page.locator('.who a').evaluateAll((els) =>
      els.map((e) => {
        const s = getComputedStyle(e)
        const mark = getComputedStyle(e, '::before')
        return [s.borderTopColor, s.boxShadow, mark.borderTopWidth, mark.boxShadow].join('|')
      }),
    )
    expect(look[0]).not.toBe(look[1])
  }
})

test('DS-105: step 1 has exactly one link to "Request a call", step 2 and the sent page none; Arabic and Tajik none at all', async ({
  page,
}) => {
  for (const lang of CORE)
    for (const id of ['booking', 'booking-routine']) {
      await page.goto(gallery(lang, id))
      await expect(requests(page, lang)).toHaveCount(1)
      await expect(page.locator('.or a[href^="tel:"]')).toBeVisible()
      await page.locator('label.slot').first().click()
      await page.locator('[data-continue]').click()
      await expect(page.locator('#details')).toBeVisible()
      await expect(requests(page, lang).filter({ visible: true })).toHaveCount(0)
      await expect(page.locator('.who, .or').filter({ visible: true })).toHaveCount(0)
      await page.goto(gallery(lang, 'ticket'))
      await expect(requests(page, lang)).toHaveCount(0)
    }
  for (const lang of ['ar', 'tg'] as const) {
    await page.goto(gallery(lang, 'booking'))
    await expect(page.locator('a[href*="/request/"], .who')).toHaveCount(0)
    await page.locator('.or a.btn').click()
    await expect(page).toHaveURL(new RegExp(`${paths.abroad(lang)}#h-form$`))
    await expect(page.locator('#h-form')).toBeInViewport()
  }
})

test('DS-107: the time chosen by hand ends with whom the visit is with', async ({ page }) => {
  for (const lang of CORE)
    for (const [id, whom] of [
      ['booking', 'doctor'],
      ['booking-routine', 'optometrist'],
    ] as const) {
      await page.goto(gallery(lang, id))
      await page.locator('label.slot').nth(1).click()
      await page.locator('[data-continue]').click()
      const words = (dict(lang).forms as unknown as { whom: Record<string, { withThem: string }> })
        .whom[whom]?.withThem
      await expect(page.locator('[data-chosen-time]')).toHaveText(new RegExp(`${words ?? '?'}$`))
    }
})

test('R20d: "Request a call" shows the reason for Dr Ferdousi only; without :has() nothing is hidden and nothing is needed', async ({
  page,
}) => {
  for (const lang of CORE) {
    await page.goto(gallery(lang, 'request'))
    const reason = page.locator('.for-doctor')
    await expect(reason).toBeVisible()
    const doctor = page.locator('input[name="whom"][value="doctor"]')
    await doctor.focus()
    await page.keyboard.press('ArrowDown')
    await expect(page.locator('input[name="whom"][value="optometrist"]')).toBeChecked()
    await expect(reason).toBeHidden()
    await page.goto(gallery(lang, 'request-optometrist'))
    await expect(reason).toBeHidden()
  }
})

type Body = Record<string, string | string[]>
/** Opens a gallery form, fills and sends it; the body as the server gets it. */
async function posted(
  browser: Browser,
  script: boolean,
  url: string,
  fill: (page: Page) => Promise<unknown>,
  region: 'booking' | 'request',
): Promise<Body> {
  const context = await browser.newContext({ javaScriptEnabled: script })
  const page = await context.newPage()
  let raw = ''
  await page.route('**/*', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    raw = route.request().postData() ?? ''
    return route.fulfill({
      status: 303,
      headers: { location: new URL('/_gallery/request-done/', baseUrl('sample')).href },
    })
  })
  await page.goto(url)
  await fill(page)
  await page.locator(`[data-form-region="${region}"] button[type="submit"][data-sending]`).click()
  await expect.poll(() => raw).not.toBe('')
  await context.close()
  const body: Body = {}
  for (const [k, v] of new URLSearchParams(raw)) {
    const had = body[k]
    body[k] = had === undefined ? v : [...(Array.isArray(had) ? had : [had]), v]
  }
  return body
}

for (const script of [true, false])
  for (const lang of CORE) {
    const name = `(${lang}, script ${script ? 'on' : 'off'})`
    test(`request body: the booking form with an email, for each calendar, is what bookingForm takes ${name}`, async ({
      browser,
    }) => {
      for (const id of ['booking', 'booking-routine'] as const) {
        const body = await posted(
          browser,
          script,
          gallery(lang, id),
          async (page) => {
            await page.locator('label.slot').first().click()
            if (script) await page.locator('[data-continue]').click()
            const who = { ...PERSON[lang], tel: PHONES.mobile }
            if (id === 'booking') await fillBooking(page, who)
            else {
              await page.locator('#b-first').fill(who.first)
              await page.locator('#b-last').fill(who.last)
              await page.locator('#b-tel').fill(who.tel)
              await page.locator('input[name="child"][value="no"]').check()
              await page.locator('#b-consent').check()
            }
            await page.locator('.optgroup > summary').click()
            await page.locator('#b-email').fill('patient@example.com')
          },
          'booking',
        )
        expect(body.calendar).toBe(id === 'booking' ? 'main' : 'routine')
        if (id === 'booking-routine') expect(body.reason).toBe('routine')
        // On the optometrist's page the server sets the reason, whatever was sent (contract Q5).
        const read = bookingForm(config, id === 'booking' ? body : { ...body, reason: 'other' })
        expect(read.ok, JSON.stringify(read)).toBe(true)
        if (read.ok) expect(read.data).toMatchObject({ email: 'patient@example.com' })
      }
    })

    test(`request body: "Request a call" for each choice is what requestForm takes ${name}`, async ({
      browser,
    }) => {
      for (const whom of ['doctor', 'optometrist'] as const) {
        const body = await posted(
          browser,
          script,
          gallery(lang, whom === 'doctor' ? 'request' : 'request-optometrist'),
          async (page) => {
            const who = { ...PERSON[lang], tel: PHONES.mobile }
            if (whom === 'doctor') await fillRequest(page, who)
            else {
              await page.locator('#r-first').fill(who.first)
              await page.locator('#r-last').fill(who.last)
              await page.locator('#r-tel').fill(who.tel)
              await page.locator('#r-consent').check()
            }
          },
          'request',
        )
        expect(body.whom).toBe(whom)
        const read = requestForm(config, body)
        expect(read.ok, JSON.stringify(read)).toBe(true)
        if (read.ok) expect(read.data).toMatchObject({ whom })
      }
    })
  }

test('WCAG 1.4.10, 1.4.4: whom to see, the panel and "Request a call" fit at 320 to 412 px, also with 200% text; no row of choices is wider than its box', async ({
  page,
}) => {
  const wide: string[] = []
  for (const lang of LANGS)
    for (const id of [
      'booking',
      'no-free-time',
      'booking-routine-none',
      'request',
      'request-done',
    ]) {
      if ((lang === 'ar' || lang === 'tg') && !['booking', 'no-free-time'].includes(id)) continue
      await page.goto(gallery(lang, id))
      for (const [width, text] of [
        [320, '100%'],
        [320, '200%'],
        [390, '100%'],
        [393, '100%'],
        [412, '100%'],
      ] as const) {
        await page.setViewportSize({ width, height: 800 })
        await page.evaluate((t) => {
          document.documentElement.style.fontSize = t
          return document.fonts.ready
        }, text)
        const found = await page.evaluate(() => {
          const out: string[] = []
          const root = document.documentElement
          if (root.scrollWidth > root.clientWidth) out.push(`page ${String(root.scrollWidth)}`)
          for (const row of document.querySelectorAll('main .choices, main .or, main .btn-row'))
            if (row.checkVisibility() && row.scrollWidth > row.clientWidth)
              out.push(`${row.className} ${String(row.scrollWidth)} > ${String(row.clientWidth)}`)
          return out
        })
        for (const f of [...found, ...(await reachingPast(page))])
          wide.push(`${lang}/${id} ${String(width)} ${text}: ${f}`)
      }
    }
  expect(wide).toEqual([])
})

/** (cr-11-T18) The fonts a machine has while the web font is on its way. A Mac's own fonts hide
 *  what Linux and Android show, so two more machines are played by renaming the fonts in the page:
 *  one with Liberation Sans alone (Arial stands for it, their widths are the same), and one with
 *  none of the fonts we match, whose system font is a wide one. */
const MACHINES = {
  'this machine': null,
  'Linux with Liberation Sans': (name: string) =>
    name === 'Liberation Sans' ? 'Arial' : name === 'Liberation Sans Bold' ? 'Arial Bold' : 'none',
  'no font we know': () => 'none',
} satisfies Record<string, ((name: string) => string) | null>

for (const [machine, rename] of Object.entries(MACHINES))
  test(`criterion 3 (layout shift): the booking page does not move when its fonts and scripts arrive late, at 320 to 1280 px (${machine})`, async ({
    browser,
  }) => {
    const moved: string[] = []
    for (const lang of LANGS)
      for (const width of [320, 360, 412, 1280]) {
        // Renaming a font changes the inlined stylesheet, which the policy's hash would refuse.
        const context = await browser.newContext({
          viewport: { width, height: 823 },
          bypassCSP: rename !== null,
        })
        const page = await context.newPage()
        await page.route(/\.(js|woff2)$/, async (route) => {
          await new Promise((r) => setTimeout(r, 300))
          await route.continue()
        })
        if (rename !== null)
          await page.route(gallery(lang, 'booking'), async (route) => {
            const response = await route.fetch()
            const html = await response.text()
            expect(html).toContain('local("Liberation Sans")')
            await route.fulfill({
              response,
              body: html
                .replace(/local\("([^"]*)"\)/g, (_, name: string) => `local("${rename(name)}")`)
                .replaceAll('system-ui', 'Verdana,"DejaVu Sans"'),
            })
          })
        await page.addInitScript(() => {
          Reflect.set(window, '__cls', 0)
          new PerformanceObserver((list) => {
            for (const e of list.getEntries())
              Reflect.set(
                window,
                '__cls',
                Number(Reflect.get(window, '__cls')) + Number(Reflect.get(e, 'value')),
              )
          }).observe({ type: 'layout-shift', buffered: true })
        })
        await page.goto(gallery(lang, 'booking'))
        await page.evaluate(() => document.fonts.ready)
        await page.waitForTimeout(100)
        const cls = await page.evaluate(() => Number(Reflect.get(window, '__cls')))
        if (cls > 0.05) moved.push(`${lang} ${String(width)}: ${cls.toFixed(3)}`)
        await context.close()
      }
    expect(moved).toEqual([])
  })

test('cr-11-T84: at 320 px with 200% text the booking card fits: nothing past its box, the letters inside their circles', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 })
  const wide: string[] = []
  for (const lang of LANGS) {
    await page.goto(`${baseUrl('sample')}${paths.home(lang)}`)
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%'
      return document.fonts.ready
    })
    const found = await page.locator('.band').evaluate((band) => {
      const box = band.getBoundingClientRect()
      const out: string[] = []
      for (const el of band.querySelectorAll('h2, p, a, li, span, bdi')) {
        const r = el.getBoundingClientRect()
        if (r.left < box.left - 0.5 || r.right > box.right + 0.5) out.push(el.textContent)
      }
      const letters = document.createRange()
      for (const li of band.querySelectorAll('.week li')) {
        letters.selectNodeContents(li)
        if (letters.getBoundingClientRect().width > li.clientWidth)
          out.push(`circle ${li.textContent}`)
      }
      const root = document.documentElement
      if (root.scrollWidth > root.clientWidth) out.push('the page scrolls sideways')
      return out
    })
    wide.push(...found.map((f) => `${lang}: ${f}`))
  }
  expect(wide).toEqual([])
})
