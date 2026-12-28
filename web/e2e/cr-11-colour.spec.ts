// (cr-11-T8) What each colour is for (brand.md section 4), measured on every gallery page in the
// browser: red only where something failed or is deleted for good (DS-102, DS-103, MK-56), and
// every link, button and summary readable on the ground it stands on (DS-127, DS-146).
import { expect, test, type Page } from '@playwright/test'
import { testConfig } from '@clinic/shared/fixtures'
import { portalStates } from '../dist/fixtures/portal.js'
import { galleryStates } from '../dist/fixtures/states.js'
import { baseUrl } from './support/env.js'

const PUBLIC = galleryStates(testConfig('sample'))
const PAGES: { lang: string; path: string }[] = [
  ...(['fa', 'en'] as const).flatMap((lang) =>
    [...PUBLIC, ...portalStates()].map((s) => ({
      lang,
      path: `${lang === 'fa' ? '' : '/en'}/_gallery/${s.id}/`,
    })),
  ),
  ...(['ar', 'tg'] as const).flatMap((lang) =>
    PUBLIC.filter((s) => s.coreOnly !== true).map((s) => ({
      lang,
      path: `/${lang}/_gallery/${s.id}/`,
    })),
  ),
  ...['fa', 'en', 'ar', 'tg'].flatMap((lang) =>
    ['/', '/about/', '/office/', '/strabismus/'].map((p) => ({
      lang,
      path: `${lang === 'fa' ? '' : `/${lang}`}${p}`,
    })),
  ),
  { lang: 'fa', path: '/articles/' },
  { lang: 'en', path: '/en/articles/' },
]

/** What is drawn in one of the three reds, away from the places red belongs. */
function redOutsideErrors(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const RED = ['rgb(180, 35, 44)', 'rgb(142, 26, 34)', 'rgb(249, 227, 222)']
    // The autumn drawing keeps its leaves; the allergy line means "stop and check" too (MK-56).
    const OWN =
      '.errsum, .error, .notice--danger, .btn--danger, [aria-invalid="true"], .branch, [data-decor]'
    const out = new Set<string>()
    for (const el of document.querySelectorAll('body *')) {
      if (el.closest(OWN) !== null || !el.checkVisibility()) continue
      for (const pseudo of [null, '::before', '::after']) {
        const c = getComputedStyle(el, pseudo)
        if (pseudo !== null && c.content === 'none') continue
        const drawn = [
          c.backgroundColor,
          ...(['Top', 'Right', 'Bottom', 'Left'] as const).map((s) =>
            c[`border${s}Width`] === '0px' ? '' : c[`border${s}Color`],
          ),
          el.textContent.trim() === '' && !(el instanceof SVGElement) ? '' : c.color,
          ...(el instanceof SVGElement ? [c.fill, c.stroke] : []),
        ]
        if (drawn.some((d) => RED.includes(d)) || RED.some((r) => c.boxShadow.includes(r)))
          out.add(`${el.tagName.toLowerCase()}.${el.getAttribute('class') ?? ''}${pseudo ?? ''}`)
      }
    }
    return [...out]
  })
}

/** Every visible link, button and summary whose words have less than 4.5 to 1 (3 to 1 when
 *  large) on the solid ground behind them. Words over the
 *  photograph of the home page have no solid ground: the design's contrast.mjs measures those. */
function weakText(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const channels = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number)
    const light = (c: number[]) =>
      [0.2126, 0.7152, 0.0722].reduce((sum, k, i) => {
        const v = (c[i] ?? 0) / 255
        return sum + k * (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
      }, 0)
    const ground = (from: Element): number[] | null => {
      const over: number[][] = []
      for (let el: Element | null = from; el !== null; el = el.parentElement) {
        const c = getComputedStyle(el)
        if (el.matches('.hero, .top--over')) return null
        const [r = 0, g = 0, b = 0, a = 1] = channels(c.backgroundColor)
        if (a > 0) over.push([r, g, b, a])
        if (a === 1) break
      }
      return over.reduceRight<number[]>(
        (under, [r = 0, g = 0, b = 0, a = 1]) =>
          [r, g, b].map((v, i) => v * a + (under[i] ?? 255) * (1 - a)),
        [255, 255, 255],
      )
    }
    const out: string[] = []
    for (const el of document.querySelectorAll<HTMLElement>('a, button, summary')) {
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
      if (el.textContent.trim() === '' || el.closest('.vh, .skip') !== null) continue
      const c = getComputedStyle(el)
      const under = ground(el)
      if (under === null) continue
      const [a, b] = [light(channels(c.color)), light(under)].sort((x, y) => y - x) as [
        number,
        number,
      ]
      const size = parseFloat(c.fontSize)
      const large = size >= 24 || (size >= 18.66 && Number(c.fontWeight) >= 700)
      const ratio = (a + 0.05) / (b + 0.05)
      if (ratio < (large ? 3 : 4.5))
        out.push(`"${el.textContent.trim().slice(0, 30)}" ${ratio.toFixed(2)}`)
    }
    return out
  })
}

/** A link in the page's text is underlined and takes the link colour of its ground. */
function plainLinks(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('main a:not([class]), footer a:not([class])')]
      .filter((a) => a.checkVisibility() && a.textContent.trim() !== '')
      .flatMap((a) => {
        const c = getComputedStyle(a)
        const lined = c.textDecorationLine.includes('underline')
        const dark = a.closest('.on-dark') !== null
        const want = dark ? 'rgb(250, 244, 234)' : 'rgb(31, 77, 58)'
        return lined && c.color !== want && a.closest('.errsum') === null
          ? [`"${a.textContent.trim().slice(0, 30)}" ${c.color}`]
          : []
      }),
  )
}

const PARTS = 12
for (let part = 0; part < PARTS; part += 1)
  test(`DS-102, DS-103, DS-127, DS-146, MK-56: red only for errors, and every link and button readable, on every page (${String(part + 1)} of ${String(PARTS)})`, async ({
    page,
  }) => {
    test.setTimeout(180_000)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const problems: string[] = []
    for (const { path } of PAGES.filter((_, i) => i % PARTS === part))
      for (const width of [360, 1280]) {
        await page.setViewportSize({ width, height: 800 })
        const answer = await page.goto(`${baseUrl('sample')}${path}`)
        if (answer?.status() !== 200 && !path.includes('/_gallery/'))
          problems.push(`${path}: no page`)
        const found = [
          ...(await redOutsideErrors(page)).map((p) => `red: ${p}`),
          ...(await weakText(page)).map((p) => `contrast: ${p}`),
          ...(await plainLinks(page)).map((p) => `link: ${p}`),
        ]
        problems.push(...found.map((p) => `${path} ${String(width)}: ${p}`))
      }
    expect(problems).toEqual([])
  })

test('DS-102: the roles on the booking page and the office map, and the checks above can fail', async ({
  page,
}) => {
  await page.goto(`${baseUrl('sample')}/_gallery/booking-chosen/`)
  const style = (selector: string, name: string) =>
    page
      .locator(selector)
      .first()
      .evaluate((el, n) => getComputedStyle(el).getPropertyValue(n), name)
  expect(await style('.slot input:checked + span', 'background-color')).toBe('rgb(230, 176, 74)')
  expect(await style('.slot input:checked + span', 'border-top-color')).toBe('rgb(27, 34, 51)')
  expect(await style('.sticky-next .btn', 'background-color')).toBe('rgb(250, 244, 234)')
  expect(
    await style('main button.btn[type="submit"]:not(.sticky-next *)', 'background-color'),
  ).toBe('rgb(31, 77, 58)')
  await page.evaluate(() => {
    document.querySelector<HTMLElement>('h1')?.style.setProperty('color', '#b4232c')
    for (const a of document.querySelectorAll<HTMLElement>('main a, footer a'))
      a.style.setProperty('color', '#e6b04a')
  })
  expect(await redOutsideErrors(page)).not.toEqual([])
  expect(await weakText(page)).not.toEqual([])
  expect(await plainLinks(page)).not.toEqual([])

  await page.goto(`${baseUrl('sample')}/office/`)
  expect(await style('.map .pin', 'fill')).toBe('rgb(15, 42, 32)')
  expect(await style('.map .pin-dot', 'fill')).toBe('rgb(230, 176, 74)')
  expect(await style('.foot a[href^="tel:"]', 'color')).toBe('rgb(250, 244, 234)')
  expect(await style('.foot a[href^="tel:"]', 'text-decoration-line')).toBe('underline')
})
