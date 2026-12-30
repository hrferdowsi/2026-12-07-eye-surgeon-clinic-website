// (cr-11-T9) One select and errors that move nothing (DS-98, DS-99, DS-152), and the portal on a
// touch screen (DS-124), measured in the browser on the gallery.
import { expect, test, type Page } from '@playwright/test'
import { baseUrl, galleryPaths } from './support/env.js'

const LANGS = ['fa', 'en'] as const
type Lang = (typeof LANGS)[number]
const gallery = (lang: Lang, id: string) =>
  `${baseUrl('sample')}${lang === 'fa' ? '' : '/en'}/_gallery/${id}/`
/** The pages of the portal and the office (public pages have their own tests). */
const SIGNED_IN = /\/_gallery\/(portal|record|admin|staff|own|link|change|doctors)[^/]*\/$/
const portalPages = (lang: Lang) => galleryPaths('sample', [lang]).filter((p) => SIGNED_IN.test(p))

const box = async (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => {
      const c = getComputedStyle(el)
      return {
        ground: c.backgroundColor,
        edge: c.borderTopColor,
        width: c.borderTopWidth,
        corner: c.borderTopLeftRadius,
        height: el.getBoundingClientRect().height,
        marks: c.backgroundImage.split('linear-gradient').length - 1,
        ink: c.color,
      }
    })

for (const lang of LANGS)
  test(`DS-98: a closed select looks like the text field beside it, with one chevron at its end (${lang})`, async ({
    page,
  }) => {
    for (const [id, select, input] of [
      ['booking-chosen', 'select[name="source"]', 'input[name="first"]'],
      ['record-new', 'select[name="rel"]', 'input[name="first"]'],
      ['portal-staff-visits', 'select[name="doctor"]', 'input[name="day"]'],
    ] as const) {
      await page.goto(gallery(lang, id))
      for (const more of await page.locator('details').all())
        await more.evaluate((d) => {
          d.setAttribute('open', '')
        })
      const [a, b] = [await box(page, select), await box(page, input)]
      expect(a, id).toEqual({ ...b, marks: 2 })
      expect(a.height, id).toBeGreaterThanOrEqual(44)
      expect(a.ground).toBe('rgb(255, 253, 248)')
      expect(a.corner).toBe('12px')
      // The chevron stands at the end: the left in Persian, the right in English.
      const at = await page
        .locator(select)
        .first()
        .evaluate((el) => getComputedStyle(el).backgroundPosition)
      expect(at.startsWith('right') || at.startsWith('calc(100%'), id).toBe(lang === 'en')
    }
  })

test('DS-152: a disabled select, and one with an error, keep the chevron and take their own ground', async ({
  page,
}) => {
  await page.goto(gallery('fa', 'booking-chosen'))
  const select = page.locator('select[name="source"]')
  await select.evaluate((el: HTMLSelectElement) => {
    el.disabled = true
  })
  await expect(select).toHaveCSS('background-color', 'rgb(241, 232, 216)')
  await expect(select).toHaveCSS('color', 'rgb(75, 82, 102)')
  await expect(select).toHaveCSS('border-top-color', 'rgb(119, 112, 95)')
  expect((await box(page, 'select[name="source"]')).marks).toBe(2)
  await select.evaluate((el: HTMLSelectElement) => {
    el.disabled = false
    el.setAttribute('aria-invalid', 'true')
  })
  await expect(select).toHaveCSS('background-color', 'rgb(249, 227, 222)')
  expect((await box(page, 'select[name="source"]')).marks).toBe(2)
})

test('DS-98, DS-152: by keyboard, the open list has 44 px options, marks the chosen one, and reaches its ends', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 568 })
  await page.goto(gallery('en', 'booking-chosen'))
  const select = page.locator('select[name="source"]')
  await select.scrollIntoViewIfNeeded()
  await select.focus()
  // the product's list, not the system's: Playwright's own Chromium draws it
  expect(await page.evaluate(() => CSS.supports('appearance', 'base-select'))).toBe(true)
  await page.keyboard.press('Space')
  const first = select.locator('option').first()
  await expect(first).toBeVisible()
  const list = await select.evaluate((el: HTMLSelectElement) => {
    const picker = getComputedStyle(el, '::picker(select)')
    return {
      heights: [...el.options].map((o) => o.getBoundingClientRect().height),
      weights: [...el.options].map((o) => getComputedStyle(o).fontWeight),
      chosen: el.selectedIndex,
      bar: picker.scrollbarWidth,
      ends: picker.overscrollBehaviorY,
    }
  })
  expect(Math.min(...list.heights)).toBeGreaterThanOrEqual(44)
  expect(list.weights.map((w) => w === '700')).toEqual(
    list.weights.map((_, i) => i === list.chosen),
  )
  expect(list).toMatchObject({ bar: 'thin', ends: 'contain' })
  await page.keyboard.press('End')
  await expect(select.locator('option').last()).toBeFocused()
  await page.keyboard.press('Home')
  await expect(first).toBeFocused()
  const value = await select.inputValue()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Escape')
  await expect(select).toBeFocused()
  expect(await select.inputValue()).toBe(value)
})

// (bug cr-11-T9-techlead-1) With reduced motion, so that a page that moves has moved at once.
for (const [width, height] of [
  [1280, 900],
  [390, 844],
  [360, 740],
  [360, 568],
] as const)
  test(`DS-98, DS-152: End and Home in the open list leave the page behind it where it was (${String(width)} x ${String(height)})`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width, height })
    await page.goto(gallery('en', 'booking-chosen'))
    await page.evaluate(() => document.fonts.ready)
    const select = page.locator('select[name="source"]')
    await select.focus()
    await page.keyboard.press('Space')
    await expect(select.locator('option').first()).toBeVisible()
    const place = () =>
      page.evaluate(async () => {
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
        return scrollY
      })
    const before = await place()
    expect(before).toBeGreaterThan(0)
    for (const [key, option] of [
      ['End', 'last'],
      ['Home', 'first'],
      ['End', 'last'],
    ] as const) {
      await page.keyboard.press(key)
      await expect(select.locator('option')[option]()).toBeFocused()
      expect(await place(), key).toBe(before)
      const end = select.locator('option')[option]()
      const inside = await end.evaluate((el) => {
        const r = el.getBoundingClientRect()
        return r.top >= 0 && r.bottom <= innerHeight
      })
      expect(inside, key).toBe(true)
    }
    await page.keyboard.press('Escape')
    expect(await place(), 'closed').toBe(before)
  })

/** The tops of the controls of each pair, row by row, when the first field alone has an error. */
async function uneven(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = []
    for (const d of document.querySelectorAll('details')) d.setAttribute('open', '')
    const top = (el: Element) => el.getBoundingClientRect().top
    const control = (field: Element) => field.querySelector('.input')
    for (const pair of document.querySelectorAll('.pairs')) {
      const fields = [...pair.children].filter((f) => control(f) !== null)
      if (!pair.checkVisibility()) continue
      for (let i = 0; i + 1 < fields.length; i += 2) {
        const [a, b] = [fields[i], fields[i + 1]]
        const [x, y] = [a && control(a), b && control(b)]
        if (!a || !b || !x || !y) continue
        const name = `${x.getAttribute('name') ?? ''}, ${y.getAttribute('name') ?? ''}`
        // (cr-11-T48; staff.fa.html#rec-new, #edit) A phone in three parts has a label over each part,
        // so it is drawn lower than the field beside it; an error still moves neither.
        const parts = a.matches('.tel3') || b.matches('.tel3')
        if (!parts && Math.abs(top(x) - top(y)) > 1) out.push(`${name}: as served`)
        const was = [top(x), top(y)] as const
        const error = document.createElement('p')
        error.className = 'error'
        error.textContent = 'error '.repeat(40)
        x.setAttribute('aria-invalid', 'true')
        a.append(error)
        if (!parts && Math.abs(top(x) - top(y)) > 1) out.push(`${name}: with an error`)
        if (Math.abs(top(x) - was[0]) > 1 || Math.abs(top(y) - was[1]) > 1)
          out.push(`${name}: moved by the error`)
        error.remove()
        x.removeAttribute('aria-invalid')
      }
    }
    return out
  })
}

for (const lang of LANGS)
  test(`DS-99, bug cr-11-2: in every pair of fields on every portal form an error under one moves neither (${lang})`, async ({
    page,
  }) => {
    test.setTimeout(120_000)
    await page.setViewportSize({ width: 1280, height: 900 })
    const problems: string[] = []
    let pairs = 0
    for (const id of portalPages(lang)) {
      await page.goto(`${baseUrl('sample')}${id}`)
      pairs += await page.locator('.pairs').count()
      problems.push(...(await uneven(page)).map((p) => `${id}: ${p}`))
    }
    expect(pairs).toBeGreaterThan(100)
    expect(problems).toEqual([])
    // The companion: a field stretched to its neighbour, as it was before, is seen.
    await page.goto(gallery(lang, 'admin-new-user'))
    await page.evaluate(() => {
      for (const f of document.querySelectorAll<HTMLElement>('.pairs > .field')) {
        f.style.gridTemplateRows = 'none'
        f.style.alignSelf = 'stretch'
        f.style.alignContent = 'stretch'
      }
    })
    expect(await uneven(page)).not.toEqual([])
  })

for (const lang of LANGS)
  test(`DS-124: on a touch screen at 360 px every portal button is 48 px, every control named, small text 15 px and tags 14 px (${lang})`, async ({
    browser,
  }) => {
    test.setTimeout(120_000)
    const context = await browser.newContext({
      viewport: { width: 360, height: 740 },
      hasTouch: true,
      isMobile: true,
    })
    const page = await context.newPage()
    const problems: string[] = []
    for (const id of portalPages(lang)) {
      await page.goto(`${baseUrl('sample')}${id}`)
      const found = await page.evaluate(() => {
        if (!document.body.matches('.portal')) return []
        const out: string[] = matchMedia('(pointer: coarse)').matches ? [] : ['not a touch screen']
        for (const el of document.querySelectorAll<HTMLElement>('button, .btn, a, summary')) {
          // (cr-11-T88) the unseen first submit button of a form with a look-up (openapi Q16)
          if (!el.checkVisibility() || el.matches('.vh[aria-hidden="true"][tabindex="-1"]'))
            continue
          const words = `${el.getAttribute('aria-label') ?? ''}${el.textContent}`.trim()
          if (words === '') out.push(`no name: ${el.outerHTML.slice(0, 60)}`)
          if (el.matches('button, .btn') && el.getBoundingClientRect().height < 47.9)
            out.push(`${String(el.getBoundingClientRect().height)} px: ${words.slice(0, 30)}`)
        }
        const sizes = (selector: string, want: string) => {
          for (const el of document.querySelectorAll(selector))
            if (el.checkVisibility() && getComputedStyle(el).fontSize !== want)
              out.push(`${selector} ${getComputedStyle(el).fontSize}`)
        }
        sizes('.staff .tag', '14px')
        sizes(':is(p, span, label, small).small:not(.row__time), .hint', '15px')
        return out
      })
      problems.push(...found.map((p) => `${id}: ${p}`))
    }
    await context.close()
    expect(problems).toEqual([])
  })
