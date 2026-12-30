// (cr-11-T88; BA-127 to BA-130, DS-135 to DS-138) The look-up in a browser, on the gallery page
// that holds it, with the server's answers drawn by the real renderer.
import { expect, test, type Page, type Route } from '@playwright/test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Suggestions } from '../dist/components/combo.js'
import { suggestStates } from '../dist/fixtures/combo.js'
import { portalDict } from '../dist/i18n/portal.js'
import { baseUrl } from './support/env.js'
import { axe, type Problems } from './support/page-check.js'

type L = 'fa' | 'en'
const LANGS: L[] = ['fa', 'en']
const board = (lang: L) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/portal-combo/`
const TYPED = { fa: 'نمونه', en: 'nemou' }
const piece = (lang: L, id: string) => {
  const vm = suggestStates(lang)[id]
  if (vm === undefined) throw new Error(id)
  return renderToStaticMarkup(createElement(Suggestions, { vm }))
}
/** Answers every suggestion with `id`, and keeps what was asked. */
async function server(page: Page, lang: L, id: string, status = 200) {
  const asked: URLSearchParams[] = []
  await page.route('**/staff/suggest/**', async (route: Route) => {
    asked.push(new URLSearchParams(route.request().postData() ?? ''))
    await route.fulfill({ status, contentType: 'text/html; charset=utf-8', body: piece(lang, id) })
  })
  return asked
}
const at = (page: Page, state: string) => {
  const form = page.locator(`[data-state="${state}"]`)
  return {
    form,
    input: form.locator('.combo__box input'),
    pop: form.locator('.combo__pop'),
    options: form.getByRole('option'),
    live: form.locator('[data-live]'),
    clear: form.locator('.combo__clear'),
    find: form.locator('[data-find]'),
  }
}

for (const lang of LANGS) {
  const w = portalDict(lang).combo

  test(`BA-127, DS-136 (${lang}): Down, Down, Up, Escape, Down, Tab; the focus stays in the field`, async ({
    page,
  }) => {
    const asked = await server(page, lang, 'results')
    await page.goto(board(lang))
    const c = at(page, 'patients')
    await expect(c.input).toHaveAttribute('role', 'combobox')
    await expect(c.input).toHaveAttribute('aria-expanded', 'false')
    await expect(c.input).toHaveAccessibleName(w.patients.label)
    await expect(page.locator('#cb-p-list')).toHaveAttribute('role', 'listbox')
    for (const short of [lang === 'fa' ? 'ن' : 'n', '102']) {
      await c.input.fill(short)
      await page.waitForTimeout(400)
      await expect(c.pop).toBeHidden()
    }
    expect(asked).toHaveLength(0)
    await c.input.fill(TYPED[lang])
    await expect(c.options).toHaveCount(3)
    expect(Object.fromEntries(asked[0] ?? [])).toEqual({
      csrf: 'fixture-csrf-0000000008',
      q: TYPED[lang],
      place: 'find',
    })
    await expect(c.input).toHaveAttribute('aria-expanded', 'true')
    await expect(c.input).not.toHaveAttribute('aria-activedescendant')
    await expect(c.live).toHaveText(
      `${w.found.patients(lang === 'fa' ? '۳' : '3', false)}. ${w.keys}`,
    )
    for (const [key, n] of [
      ['ArrowDown', 1],
      ['ArrowDown', 2],
      ['ArrowUp', 1],
      ['ArrowUp', 3],
      ['ArrowDown', 1],
    ] as const) {
      await page.keyboard.press(key)
      await expect(c.input).toHaveAttribute('aria-activedescendant', `cb-p-o${String(n)}`)
      await expect(c.form.locator('[aria-selected="true"]')).toHaveAttribute(
        'id',
        `cb-p-o${String(n)}`,
      )
      await expect(c.input).toBeFocused()
    }
    // A drawn edge, not colour alone.
    expect(
      await c.options.first().evaluate((el) => {
        const s = getComputedStyle(el)
        return [s.outlineStyle, s.outlineWidth, s.outlineColor]
      }),
    ).toEqual(['solid', '2px', 'rgb(31, 77, 58)'])
    await page.keyboard.press('Escape')
    await expect(c.pop).toBeHidden()
    await expect(c.input).toHaveValue(TYPED[lang])
    await expect(c.input).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(c.options).toHaveCount(3)
    await page.keyboard.press('Tab')
    await expect(c.pop).toBeHidden()
    await expect(c.clear).toBeFocused()
    await expect(c.clear).toHaveAccessibleName(w.clear)
    await page.keyboard.press('Enter')
    await expect(c.input).toHaveValue('')
    await expect(c.input).toBeFocused()
    await expect(c.clear).toBeHidden()
    await page.keyboard.press('Tab')
    await expect(c.find).toBeFocused()
  })

  test(`BA-127 (${lang}): Enter with nothing marked sends the search by POST and chooses nobody; marked, it opens the record`, async ({
    page,
  }) => {
    await server(page, lang, 'one')
    const sent: string[] = []
    await page.route('**/staff/find/', async (route) => {
      sent.push(`${route.request().method()} ${route.request().postData() ?? ''}`)
      await route.fulfill({ status: 204 })
    })
    await page.goto(board(lang))
    const c = at(page, 'patients')
    await c.input.fill(TYPED[lang])
    await expect(c.options).toHaveCount(1)
    await page.keyboard.press('Enter')
    await expect.poll(() => sent.length).toBe(1)
    expect(sent[0]).toMatch(/^POST csrf=/)
    expect(sent[0]).not.toContain('start=')
    await page.route('**/staff/patients/11/', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<h1>record</h1>' }),
    )
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(new RegExp(`${lang === 'fa' ? '' : '/en'}/staff/patients/11/$`))
  })

  test(`BA-125, DS-137 (${lang}): in a form the person chosen is text with "change", which gives the field back`, async ({
    page,
  }) => {
    await server(page, lang, 'results')
    await page.goto(board(lang))
    const c = at(page, 'pick')
    await c.input.fill(TYPED[lang])
    await c.options.first().click()
    const change = c.form.getByRole('button', { name: w.changeName })
    await expect(change).toBeFocused()
    await expect(c.input).toBeHidden()
    const sends = () =>
      c.form.evaluate((f) =>
        [...new FormData(f as HTMLFormElement)]
          .filter(([k]) => k !== 'csrf')
          .map(([k, v]) => `${k}=${typeof v === 'string' ? v : ''}`),
      )
    expect(await sends()).toEqual(['patient_q=', 'patient=11'])
    await expect(c.form.locator('mark')).toHaveCount(0)
    await expect(c.live).toHaveText(/2000011|۲۰۰۰۰۱۱/)
    await change.press('Enter')
    await expect(c.input).toBeFocused()
    await expect(change).toBeHidden()
    expect(await sends()).toEqual(['patient_q='])
  })

  test(`Q16 (${lang}): Enter in a form's look-up asks for the search, not for the form`, async ({
    page,
  }) => {
    await server(page, lang, 'none')
    let body = ''
    await page.route('**/staff/messages/new/', async (route) => {
      body = route.request().postData() ?? ''
      await route.fulfill({ status: 204 })
    })
    await page.goto(board(lang))
    const c = at(page, 'pick')
    await c.input.fill(TYPED[lang])
    await page.keyboard.press('Enter')
    await expect.poll(() => new URLSearchParams(body).get('find')).toBe('patient')
  })

  test(`BA-126 (${lang}): nothing found: the sentence and one option, whose name goes by POST`, async ({
    page,
  }) => {
    await server(page, lang, 'create')
    let sent = ''
    await page.route('**/staff/patients/new/', async (route) => {
      sent = `${route.request().method()} ${route.request().postData() ?? ''}`
      await route.fulfill({ status: 204 })
    })
    await page.goto(board(lang))
    const c = at(page, 'patients')
    await c.input.fill(TYPED[lang])
    await expect(c.options).toHaveText([w.offer.create])
    await expect(c.input).toHaveAttribute('aria-expanded', 'true')
    await expect(c.live).toHaveText(w.none.patients(TYPED[lang]))
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect.poll(() => sent).toMatch(/^POST .*start=on/)
    expect(new URLSearchParams(sent.slice(5)).get('q')).toBe(TYPED[lang])
  })

  test(`BA-130 (${lang}): a refusal, a redirect and three seconds of silence say so; the button works`, async ({
    page,
  }) => {
    await page.goto(board(lang))
    const c = at(page, 'patients')
    for (const [text, how] of [
      ['aa', (r: Route) => r.fulfill({ status: 403, body: piece(lang, 'results') })],
      ['aab', (r: Route) => r.abort()],
      ['aabb', () => Promise.resolve()],
    ] as const) {
      await page.unrouteAll({ behavior: 'ignoreErrors' })
      await page.route('**/staff/suggest/**', how)
      await c.input.fill(text)
      await expect(c.pop.locator('.combo__msg--error')).toHaveText(w.failed, { timeout: 5_000 })
      await expect(c.input).toHaveAttribute('aria-expanded', 'false')
      await expect(c.form.locator('.combo__spin')).toBeHidden()
      await expect(c.find).toBeEnabled()
    }
  })

  test(`BA-130 (${lang}): over the limit nothing is asked for 60 seconds, then again`, async ({
    page,
  }) => {
    await page.clock.install()
    const asked = await server(page, lang, 'paused', 429)
    await page.goto(board(lang))
    const c = at(page, 'patients')
    await c.input.fill('aa')
    await page.clock.runFor(300)
    await expect(c.pop).toHaveText(new RegExp(w.paused.slice(0, 12)))
    await c.input.fill('aab')
    await page.clock.runFor(30_000)
    expect(asked).toHaveLength(1)
    await expect(c.pop).toBeVisible()
    // bug cr-11-sit3-functional-5: emptied and typed anew within the minute, it says so again
    await c.clear.click()
    await expect(c.pop).toBeHidden()
    await c.input.fill('bb')
    await page.clock.runFor(500)
    await expect(c.pop).toBeVisible()
    await expect(c.pop).toContainText(w.paused)
    await expect(c.live).toHaveText(w.paused)
    expect(asked).toHaveLength(1)
    await page.clock.runFor(31_000)
    await c.input.fill('aabb')
    await page.clock.runFor(300)
    await expect.poll(() => asked.length).toBe(2)
  })

  test(`BA-129, DS-138 (${lang}): at 320 px, at 200% text and in 300 px of height`, async ({
    page,
  }) => {
    await server(page, lang, 'more')
    for (const [width, height, text] of [
      [320, 568, '100%'],
      [360, 640, '100%'],
      [320, 568, '200%'],
      [320, 300, '100%'],
    ] as const) {
      await page.setViewportSize({ width, height })
      await page.goto(board(lang))
      await page.evaluate((t) => (document.documentElement.style.fontSize = t), text)
      const c = at(page, 'patients')
      await c.input.scrollIntoViewIfNeeded()
      await c.input.fill(TYPED[lang])
      await expect(c.options).toHaveCount(8)
      const field = await c.input.boundingBox()
      const pop = await c.pop.boundingBox()
      expect(Math.abs((pop?.width ?? 0) - (field?.width ?? 1))).toBeLessThan(1)
      expect(pop?.x ?? -1).toBeGreaterThanOrEqual(0)
      const seen = await c.options.evaluateAll((all) => {
        const list = all[0]?.parentElement?.getBoundingClientRect()
        return {
          low: Math.min(...all.map((o) => o.getBoundingClientRect().height)),
          cut: all.some((o) => o.scrollWidth > o.clientWidth),
          // How much of the second option is seen, of its own height.
          second: Math.min(
            1,
            ((list?.bottom ?? 0) - (all[1]?.getBoundingClientRect().top ?? 0)) /
              (all[1]?.getBoundingClientRect().height ?? 1),
          ),
          list: list?.height ?? 0,
        }
      })
      expect(seen.low).toBeGreaterThanOrEqual(44)
      expect(seen.cut).toBe(false)
      if (text === '100%') {
        expect(seen.second).toBeGreaterThan(height === 300 ? 0.6 : 0.95)
        expect(seen.list).toBeLessThanOrEqual(Math.max(height - 80, 0.4 * height) + 1)
      }
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      ).toBe(0)
      // The last option is reached by key and scrolled into view.
      await page.keyboard.press('ArrowUp')
      await expect(c.options.last()).toBeInViewport()
    }
  })

  test(`bug cr-11-sit2-mobile-2-2, BA-129 (${lang}): on a phone the list ends on the screen, also at 200% text and over a keyboard`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 320, height: 568 },
      hasTouch: true,
      isMobile: true,
    })
    const page = await context.newPage()
    await server(page, lang, 'more')
    for (const [height, text] of [
      [568, '100%'],
      [568, '200%'],
      [300, '100%'],
      [300, '200%'],
    ] as const) {
      await page.setViewportSize({ width: 320, height })
      await page.goto(board(lang))
      await page.evaluate((t) => (document.documentElement.style.fontSize = t), text)
      const c = at(page, 'patients')
      await c.input.tap()
      await c.input.fill(TYPED[lang])
      await expect(c.options).toHaveCount(8)
      const seen = await c.form.evaluate((f) => {
        const box = (sel: string) => f.querySelector(sel)?.getBoundingClientRect()
        const list = box('[role="listbox"]')
        return {
          field: box('.combo__box input')?.top ?? -1,
          bottom: list?.bottom ?? 9999,
          height: list?.height ?? 0,
          second: f.querySelectorAll('[role="option"]')[1]?.getBoundingClientRect(),
        }
      })
      const what = `${String(height)} ${text} ${JSON.stringify(seen)}`
      expect(seen.field, what).toBeGreaterThanOrEqual(0)
      expect(seen.bottom, what).toBeLessThanOrEqual(height)
      expect(seen.height, what).toBeGreaterThan(60)
      // as above: over a keyboard a long second suggestion may lose its last line, never its name
      const { top, height: tall } = seen.second ?? { top: 9999, height: 1 }
      if (text === '100%')
        expect((seen.bottom - top) / tall, what).toBeGreaterThan(height === 300 ? 0.6 : 0.98)
      await page.keyboard.press('ArrowUp')
      await expect(c.options.last()).toBeInViewport()
    }
    await context.close()
  })

  test(`bug cr-11-sit3-mobile-2-1, BA-129 (${lang}): over a phone's keyboard two marked records show whole under the field`, async ({
    browser,
  }) => {
    const { results } = suggestStates(lang)
    if (results?.state !== 'results' || results.kind !== 'patients') throw new Error('results')
    const items = results.items.map((p) => ({
      ...p,
      telEnd: '0011',
      verified: false,
      possibleDuplicate: true,
    }))
    const marked = renderToStaticMarkup(createElement(Suggestions, { vm: { ...results, items } }))
    const context = await browser.newContext({
      viewport: { width: 360, height: 640 },
      hasTouch: true,
      isMobile: true,
    })
    const page = await context.newPage()
    await page.route('**/staff/suggest/**', (route) =>
      route.fulfill({ contentType: 'text/html; charset=utf-8', body: marked }),
    )
    for (const [width, state] of [
      [360, 'patients'],
      [360, 'pick'],
      [320, 'patients'],
      [320, 'pick'],
    ] as const) {
      const what = `${state} ${String(width)}`
      await page.setViewportSize({ width, height: 640 })
      await page.goto(board(lang))
      await page.evaluate(() => document.fonts.ready)
      const c = at(page, state)
      const place = () =>
        c.form.evaluate((f) => {
          const of = (el: Element | null | undefined) => {
            if (!el) throw new Error('no element')
            return el.getBoundingClientRect()
          }
          const options = [...f.querySelectorAll('[role="option"]')]
          return {
            field: of(f.querySelector('.combo__box input')).top,
            count: of(f.querySelector('.combo__msg')).top,
            first: of(options[0]).top,
            second: of(options[1]).bottom,
            low: Math.min(...options.map((o) => of(o).height)),
            cut: options.some((o) => o.scrollWidth > o.clientWidth),
          }
        })
      await c.input.tap()
      await c.input.fill(TYPED[lang])
      await expect(c.options).toHaveCount(3)
      // with room, as drawn: the count over the list (DS-136)
      const roomy = await place()
      expect(roomy.count, what).toBeLessThan(roomy.first)
      // the keyboard opens, and what is typed next is answered over it
      await page.setViewportSize({ width, height: 300 })
      const answered = page.waitForResponse('**/staff/suggest/**')
      await c.input.fill(`${TYPED[lang]} `)
      await answered
      await expect.poll(async () => (await place()).second, what).toBeLessThanOrEqual(300)
      const tight = await place()
      expect(tight.field, what).toBeGreaterThanOrEqual(0)
      expect(tight.low, what).toBeGreaterThanOrEqual(44)
      expect(tight.cut, what).toBe(false)
      await expect(c.live).toContainText(w.found.patients(lang === 'fa' ? '۳' : '3', false))
    }
    await context.close()
  })

  for (const colorScheme of ['light', 'dark'] as const)
    test(`bugs cr-11-sit2-accessibility-2-1, -2-2 (${lang}, ${colorScheme}): forced colours keep every letter, and outline the marked option alone`, async ({
      page,
    }) => {
      await server(page, lang, 'results')
      await page.emulateMedia({ forcedColors: 'active', colorScheme })
      await page.goto(board(lang))
      const c = at(page, 'patients')
      await c.input.fill(TYPED[lang])
      await expect(c.options).toHaveCount(3)
      await page.keyboard.press('ArrowDown')
      const seen = await c.pop.evaluate((pop) => {
        const probe = document.createElement('i')
        pop.append(probe)
        const system = (name: string) => {
          probe.style.color = name
          return getComputedStyle(probe).color
        }
        const of = (el: Element | null | undefined) => {
          if (!el) throw new Error('no element')
          const s = getComputedStyle(el)
          return { color: s.color, edge: s.outlineColor, width: s.outlineWidth }
        }
        const [first, second] = pop.querySelectorAll('[role="option"]')
        const canvas = system('Canvas')
        return {
          canvas,
          text: system('CanvasText'),
          mark: of(second?.querySelector('mark')).color,
          name: of(second?.querySelector('.combo__who')).color,
          on: of(first),
          off: of(second),
        }
      })
      expect(seen.mark).toBe(seen.text)
      expect(seen.mark).toBe(seen.name)
      expect(seen.mark).not.toBe(seen.canvas)
      expect(seen.off.edge).toBe(seen.canvas)
      expect(seen.on.edge).not.toBe(seen.canvas)
      expect(seen.on.width).toBe('3px')
    })

  test(`BA-128 (${lang}): axe finds nothing, closed, open and with nothing found`, async ({
    page,
  }) => {
    const problems: Problems = []
    await page.goto(board(lang))
    await axe(page, 'closed', problems)
    const c = at(page, 'patients')
    for (const id of ['results', 'create', 'none']) {
      await page.unrouteAll()
      await server(page, lang, id)
      await c.input.fill('')
      await c.input.fill(TYPED[lang])
      await expect(c.pop).toBeVisible()
      await page.keyboard.press('ArrowDown')
      await axe(page, id, problems)
    }
    expect(problems).toEqual([])
  })
}

test('a late answer never replaces the list of a newer text; an answer after Tab opens nothing', async ({
  page,
}) => {
  await page.route('**/staff/suggest/**', async (route) => {
    const q = new URLSearchParams(route.request().postData() ?? '').get('q')
    if (q === 'first') await new Promise((r) => setTimeout(r, 900))
    await route
      .fulfill({ contentType: 'text/html', body: piece('en', q === 'first' ? 'one' : 'results') })
      .catch(() => undefined)
  })
  await page.goto(board('en'))
  const c = at(page, 'patients')
  await c.input.fill('first')
  await page.waitForTimeout(350)
  await c.input.fill('second')
  await expect(c.options).toHaveCount(3)
  await page.waitForTimeout(900)
  await expect(c.options).toHaveCount(3)
  await c.input.fill('first')
  await page.waitForTimeout(350)
  await page.keyboard.press('Tab')
  await page.waitForTimeout(1000)
  await expect(c.pop).toBeHidden()
})

test('the filters of the page go with the question; nothing typed is stored or in the address', async ({
  page,
}) => {
  const asked = await server(page, 'en', 'results')
  await page.goto(board('en'))
  const c = at(page, 'patients')
  await c.form.getByRole('checkbox').check({ force: true })
  await c.input.fill('nemou')
  await expect(c.options).toHaveCount(3)
  expect(asked[0]?.get('archived')).toBe('on')
  expect(page.url()).not.toContain('nemou')
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0)
})

test('DS-135, BA-130: without script the field is plain and its form is a POST', async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  let sent = ''
  await page.route('**/staff/find/', async (route) => {
    sent = `${route.request().method()} ${route.request().postData() ?? ''}`
    await route.fulfill({ status: 204 })
  })
  await page.goto(board('fa'))
  const c = at(page, 'patients')
  await expect(c.input).not.toHaveAttribute('role')
  await expect(c.pop).toBeHidden()
  await c.input.fill('نمونه')
  await c.find.click()
  await expect.poll(() => sent).toMatch(/^POST csrf=/)
  await context.close()
})
