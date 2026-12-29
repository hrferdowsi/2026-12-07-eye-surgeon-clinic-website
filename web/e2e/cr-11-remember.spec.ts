// cr-11-T121 in a browser: what the visitor asks the site to remember (R1b, R101; BA-137, BA-151,
// MK-96, DS-159, DS-173, DS-174). The server's half is tested with the Worker; here the pages ask
// it for the right thing, and work the same when it does not answer.
import type { Lang } from '@clinic/shared'
import { expect, test, type Page } from '@playwright/test'
import { dict } from '../dist/i18n/index.js'
import { baseUrl } from './support/env.js'

const base = baseUrl('sample')
const LANGS = ['fa', 'en', 'ar', 'tg'] as const
const root = (lang: Lang) => `${base}${lang === 'fa' ? '' : `/${lang}`}`

/** Answers POST /preferences/ and keeps what was asked. */
async function preferences(page: Page, status: number | 'none' = 204): Promise<string[]> {
  const asked: string[] = []
  await page.route('**/preferences/', (route) => {
    asked.push(route.request().postData() ?? '')
    return status === 'none' ? route.abort() : route.fulfill({ status })
  })
  return asked
}
const stored = (page: Page) =>
  page.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage)].sort())

for (const lang of LANGS)
  test(`DS-174: the line stands after the languages, in the page's language, only with the script (${lang})`, async ({
    browser,
  }) => {
    for (const javaScriptEnabled of [true, false]) {
      const context = await browser.newContext({
        javaScriptEnabled,
        viewport: { width: 360, height: 640 },
      })
      const page = await context.newPage()
      for (const path of ['/fa/', '/abroad/']) {
        await page.goto(
          path === '/fa/' ? `${base}${lang === 'fa' ? '/fa/' : `/${lang}/`}` : root(lang) + path,
        )
        await page.locator('.lang > summary').click()
        const line = page.locator('.lang__keep')
        await expect(line).toBeVisible({ visible: javaScriptEnabled })
        if (!javaScriptEnabled) continue
        await expect(line).toHaveText(dict(lang).langKept)
        await expect(page.locator('.lang__panel > li').last()).toHaveClass('lang__keep')
        const box = await line.boundingBox()
        expect(box?.x ?? -1).toBeGreaterThanOrEqual(0)
        expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(360)
      }
      await context.close()
    }
  })

for (const status of [204, 500, 'none'] as const)
  test(`BA-137: a language followed in the list is sent once and its page opens (answer: ${String(status)})`, async ({
    page,
  }) => {
    const asked = await preferences(page, status)
    await page.goto(`${base}/abroad/`)
    expect(asked).toEqual([])
    await page.locator('.lang > summary').click()
    await page.locator('.lang__panel a[hreflang=en]').click()
    await page.waitForURL(`${base}/en/abroad/`)
    await expect.poll(() => asked).toEqual(['lang=en'])
    expect(await stored(page)).toEqual(['langNote'])
  })

test('BA-137: the link does not wait for an answer that does not come', async ({ page }) => {
  await page.route('**/preferences/', () => undefined)
  await page.goto(`${base}/abroad/`)
  await page.locator('.lang > summary').click()
  await page.locator('.lang__panel a[hreflang=en]').click()
  await page.waitForURL(`${base}/en/abroad/`, { timeout: 5000 })
})

test('BA-137: the choice an earlier release stored is sent once and deleted; one out of date or damaged is only deleted', async ({
  browser,
}) => {
  const day = 864e5
  for (const [value, want] of [
    [JSON.stringify({ code: 'tg', until: Date.now() + day }), ['lang=tg']],
    [JSON.stringify({ code: 'tg', until: Date.now() - day }), []],
    [JSON.stringify({ code: 'xx', until: Date.now() + day }), []],
    ['{', []],
  ] as const) {
    const context = await browser.newContext()
    const page = await context.newPage()
    const asked = await preferences(page)
    await page.route('**/before', (r) => r.fulfill({ contentType: 'text/html', body: 'x' }))
    await page.goto(`${base}/before`)
    await page.evaluate((v) => {
      localStorage.setItem('lang', v)
      sessionStorage.setItem('autoLang', '1')
    }, value)
    for (const path of ['/en/office/', '/en/abroad/']) await page.goto(base + path)
    await expect.poll(() => asked).toEqual([...want])
    expect(await stored(page)).toEqual([])
    await context.close()
  }
})

test('BA-137: closing the note about the language chooses nothing', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'en-GB' })
  const page = await context.newPage()
  const asked = await preferences(page)
  await page.goto(`${base}/`)
  await page.getByRole('button', { name: 'Keep English' }).click()
  await expect(page.locator('#langnote')).toBeHidden()
  await page.goto(`${base}/en/office/`)
  expect(asked).toEqual([])
  await context.close()
})

const FORMS: [string, string, readonly Lang[]][] = [
  ['/_gallery/booking/', 'b', LANGS],
  ['/_gallery/request/', 'r', ['fa', 'en']],
  ['/abroad/', 'a', LANGS],
  ['/_gallery/portal-signup/', 'u', ['fa', 'en']],
]
for (const [path, prefix, langs] of FORMS)
  for (const lang of langs)
    test(`DS-159, MK-96: the country tick on ${path} shows for another country only, not ticked (${lang})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 360, height: 800 })
      await page.goto(root(lang) + path)
      if (prefix === 'b') {
        await page.locator('label.slot').first().click()
        await page.locator('[data-continue]').click()
      }
      const tick = page.locator(`#${prefix}-remember_country`)
      const country = page.locator(`#${prefix}-tel_country`)
      await country.selectOption('IR')
      await expect(tick).toBeHidden()
      await country.selectOption('IQ')
      await expect(tick).toBeVisible()
      await expect(tick).not.toBeChecked()
      const words = dict(lang).forms.phone.keep
      await expect(tick).toHaveAccessibleName(words[0])
      await expect(tick).toHaveAccessibleDescription(words[1])
      const label = page.locator('label').filter({ has: tick })
      expect((await label.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
      await country.selectOption('other')
      await expect(tick).toBeHidden()
      // A typed code is a country too.
      await page.locator(`#${prefix}-tel_cc`).fill('968')
      await expect(tick).toBeVisible()
      await tick.focus()
      await page.keyboard.press('Space')
      await expect(tick).toBeChecked()
      await country.selectOption('IR')
      await expect(tick).toBeHidden()
    })

for (const [path, prefix, langs, next] of [
  ['/_gallery/booking/', 'b', LANGS, 'input[name="child"][value="no"]'],
  ['/_gallery/request/', 'r', ['fa', 'en'], '#r-email'],
] as const)
  for (const lang of langs)
    test(`bug cr-11-T121-regression-1: a whole foreign number moves nothing under the press that leaves it (${path}, ${lang})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 360, height: 640 })
      await page.goto(root(lang) + path)
      if (prefix === 'b') {
        await page.locator('label.slot').first().click()
        await page.locator('[data-continue]').click()
      } else {
        // The email is in the group of what is not required.
        await page.locator('.optgroup > summary').click()
      }
      const number = page.locator(`#${prefix}-tel`)
      const tick = page.locator(`#${prefix}-remember_country`)
      await number.pressSequentially('+964 770 123 4567')
      await expect(tick).toBeVisible()
      const top = () => page.locator(next).evaluate((e) => e.getBoundingClientRect().top + scrollY)
      const before = await top()
      await number.blur()
      await expect(page.locator(`#${prefix}-tel_country`)).toHaveValue('IQ')
      expect(Math.abs((await top()) - before)).toBeLessThanOrEqual(1)
      // Back to a number of Iran while it is typed: the tick goes at once too.
      await number.fill('')
      await number.pressSequentially('0098 912 000 1234')
      await expect(tick).toBeHidden()
      const iran = await top()
      await number.blur()
      await expect(page.locator(`#${prefix}-tel_country`)).toHaveValue('IR')
      expect(Math.abs((await top()) - iran)).toBeLessThanOrEqual(1)
    })

for (const script of [true, false])
  test(`BA-137: a remembered country opens the field with its tick on (script ${script ? 'on' : 'off'})`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: script })
    const page = await context.newPage()
    await page.goto(`${root('en')}/_gallery/phone-remembered/`)
    if (script) {
      await page.locator('label.slot').first().click()
      await page.locator('[data-continue]').click()
    }
    await expect(page.locator('#b-tel_country')).toHaveValue('IQ')
    await expect(page.locator('#b-tel_cc')).toHaveValue('964')
    await expect(page.locator('#b-remember_country')).toBeVisible()
    await expect(page.locator('#b-remember_country')).toBeChecked()
    await expect(page.locator('#b-remember_country')).toHaveAccessibleDescription(
      dict('en').forms.phone.keep[2],
    )
    await context.close()
  })

for (const lang of ['fa', 'en'] as const)
  test(`BA-151, DS-173: taking the tick away empties the number and says so, focus on the tick (${lang})`, async ({
    page,
  }) => {
    const asked = await preferences(page)
    await page.goto(`${root(lang)}/_gallery/portal-signin-remembered/`)
    const user = page.locator('#s-user')
    const tick = page.locator('#s-keep')
    const say = page.locator('.remember [role=status]')
    await expect(user).not.toHaveValue('')
    await expect(tick).toBeChecked()
    await expect(say).toContainText('')
    await tick.focus()
    await page.keyboard.press('Space')
    await expect(user).toHaveValue('')
    await expect(say).toContainText(
      lang === 'fa' ? 'شماره از این دستگاه پاک شد.' : 'The number is removed from this device.',
    )
    await expect(say.locator('.icon')).toBeVisible()
    await expect(tick).toBeFocused()
    expect(asked).toEqual(['number=off'])
    // A number typed afterwards is the reader's: the tick no longer touches it.
    await user.fill('1000014')
    await tick.press('Space')
    await tick.press('Space')
    await expect(user).toHaveValue('1000014')
    expect(asked).toHaveLength(1)
  })

test('BA-151: when the server cannot be reached the page does not say that the number is gone', async ({
  page,
}) => {
  await preferences(page, 'none')
  await page.goto(`${root('en')}/_gallery/portal-signin-remembered/`)
  await page.locator('#s-keep').uncheck()
  await expect(page.locator('#s-user')).toHaveValue('')
  await expect(page.locator('.remember [role=status]')).toHaveText('')
})
